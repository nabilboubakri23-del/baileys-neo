// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import NodeCache from '#vendor/node-cache';
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { DEFAULT_CACHE_TTLS, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { DisconnectReason, WAMessageStatus } from '../Types/index.js';
import { messageAssociationTypes } from '../Types/MessageAssociation.js';
import { aggregateMessageKeysNotFromMe, assertMediaContent, assertMeId, bindWaitForEvent, decryptMediaRetryData, downloadContentFromMessage, downloadMediaMessage, encodeNewsletterMessage, encodeSignedDeviceIdentity, encodeWAMessage, encryptMediaRetryRequest, extractDeviceJids, generateMessageIDV2, generateParticipantHashV2, generateWAMessage, generateWAMessageFromContent, getContentType, getStatusCodeForMediaRetry, getUrlFromDirectPath, getWAUploadToServer, MessageRetryManager, normalizeMessageAliases, normalizeMessageContent, parseAndInjectE2ESessions, promiseTimeout, runDetached, unixTimestampSeconds } from '../Utils/index.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { getKeepInChatEditAttribute } from '../Utils/keep-in-chat.js';
import { getInteractiveBizType } from '../Utils/interactive-biz.js';
import { applyMessageFlags } from '../Utils/message-flags.js';
import { getMessageLabelNodes } from '../Utils/message-labels.js';
import { makeKeyedMutex, makeMutex } from '../Utils/make-mutex.js';
import { captureUnifiedResponse, generateCodeBlockContent, generateCodeBlockContentV2, generateLatexContent, generateLatexImageContent, generateLatexInlineImageContent, generateLinkContent, generateLinkContentV2, generateListContent, generateRichMessageContent, generateTableContent, generateTableContentV2, generateUnifiedResponseContent } from '../Utils/rich-messages.js';
import { isSameNewsletterUpload, newsletterMediaHandles } from '../Utils/newsletter-media.js';
import { getMessageReportingToken, shouldIncludeReportingToken } from '../Utils/reporting-utils.js';
import { detectMessageTypes, getMessageTypeEntry } from '../Utils/message-types.js';
import { commitTcTokenWithIndex, isTcTokenExpired, resolveIssuanceJid, resolveTcTokenJid, shouldSendNewTcToken, storeTcTokensFromIqResult } from '../Utils/tc-token-utils.js';
import { areJidsSameUser, assertNodeErrorFree, getAdditionalNode, getBinaryNodeChild, isHostedLidUser, isHostedPnUser, isJidBot, isJidBroadcast, isJidGroup, isJidMetaAI, isJidNewsletter, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, PSA_WID, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { MessageBuilders } from './message-builders.js';
import { createMessageCompat } from '../Utils/message-compat.js';
import { makeNewsletterSocket } from './newsletter.js';
// ---- Baileys-Neo: business node type for buttons / lists / native flow messages ----
// Baileys-Neo (NABIL): biz node type moved to Utils/interactive-biz.js (now covers carousels)
const getButtonType = getInteractiveBizType;
/** Baileys-Neo: ai / secureMetaServiceLabel nodes (see Utils/message-labels.js). */
const getLabelNodes = (jid, content, message) => getMessageLabelNodes(jid, content, message, { hasBizNode: !!getButtonType(message) });
// Maintained by NABIL (NEO): rich helpers previously returned `{ message, messageId }`.
// Keep the deprecated id enumerable in 3.x so object spread and JSON retain it; prefer key.id.
const withMessageId = (msg) => {
    Object.defineProperty(msg, 'messageId', { get: () => msg.key.id, enumerable: true, configurable: true });
    // Protobuf's inherited toJSON serializes schema fields only, so retain the alias explicitly.
    if (typeof msg.toJSON === 'function') {
        const toJSON = msg.toJSON.bind(msg);
        Object.defineProperty(msg, 'toJSON', {
            value: () => ({ ...toJSON(), messageId: msg.key.id }),
            configurable: true
        });
    }
    return msg;
};
const { AssociationType } = proto.MessageAssociation;
const NEWSLETTER_MEDIA_TYPES = new Set([
    'audio',
    'document',
    'gif',
    'image',
    'ptt',
    'ptv',
    'sticker',
    'url',
    'vcard',
    'video'
]);
// The channel delivery schema defines the HD values. WA Web currently publishes this attribute for media polls.
const newsletterAssociationTypes = {
    [AssociationType.MEDIA_POLL]: 'media_poll',
    [AssociationType.HD_IMAGE_DUAL_UPLOAD]: 'hd_image_dual_upload',
    [AssociationType.HD_VIDEO_DUAL_UPLOAD]: 'hd_video_dual_upload',
    [AssociationType.HEVC_VIDEO_DUAL_UPLOAD]: 'hevc_video_dual_upload'
};
const getNewsletterMediaPayload = (message) => {
    const key = getContentType(message);
    const payload = key && message[key];
    return payload && typeof payload === 'object' ? payload : undefined;
};
const associateMessage = (message, associationType, parentKey, isNewsletterMutation, jid) => {
    const edit = message.message?.protocolMessage;
    // Legacy album associations are written on the outer message, including for edits.
    const attachToEdit = associationType !== AssociationType.MEDIA_ALBUM &&
        (isNewsletterMutation || (associationType === AssociationType.MEDIA_POLL && !!edit?.editedMessage));
    const child = attachToEdit ? edit?.editedMessage : message.message;
    if (!child)
        return;
    const { messageContextInfo, ...payload } = child;
    const childContext = {
        ...messageContextInfo,
        messageAssociation: { associationType, parentMessageKey: parentKey }
    };
    if (associationType === AssociationType.MEDIA_POLL) {
        const wrapped = { pollCreationOptionImageMessage: { message: payload }, messageContextInfo: childContext };
        if (attachToEdit && edit) {
            edit.editedMessage = wrapped;
        }
        else {
            message.message = wrapped;
        }
    }
    else if (associationType === AssociationType.HD_IMAGE_DUAL_UPLOAD && !isJidNewsletter(jid)) {
        // WA Web wraps HD images so clients that do not recognize the association skip the child.
        message.message = { associatedChildMessage: { message: payload }, messageContextInfo: childContext };
    }
    else {
        child.messageContextInfo = childContext;
    }
};
export const newsletterAckKey = (jid, id) => JSON.stringify([jid, id]);
export const messageAckKey = (jid, id) => newsletterAckKey(isJidNewsletter(jid) ? jid : jidNormalizedUser(jid), id);
export const makeMessagesSocket = (config, pendingMessageAcks = new Map(), newsletterServerIds) => {
    const { logger, linkPreviewImageThumbnailWidth, generateHighQualityLinkPreview, options: httpRequestOptions, patchMessageBeforeSending, cachedGroupMetadata, enableRecentMessageCache, maxMsgRetryCount } = config;
    const sock = makeNewsletterSocket(config);
    const { ev, authState, messageMutex, signalRepository, upsertMessage, query, fetchPrivacySettings, sendNode, groupMetadata, groupToggleEphemeral, registerSocketEndHandler, registerConnectionEndHandler, refreshMediaConn, getMediaHost } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    /**
     * Set of tctoken storage JIDs with a fire-and-forget `issuePrivacyTokens` IQ in flight.
     * Prevents duplicate IQs from rapid back-to-back sends before `senderTimestamp` persists.
     * Entries are always removed in `.finally()`, so the set is bounded by concurrency.
     */
    const inFlightTcTokenIssuance = new Set();
    const userDevicesCache = config.userDevicesCache ||
        new NodeCache({
            stdTTL: DEFAULT_CACHE_TTLS.USER_DEVICES, // 5 minutes
            useClones: false
        });
    /** Serializes writes to userDevicesCache across USync refresh and device-notification handling. */
    const devicesMutex = makeMutex();
    // Initialize message retry manager if enabled
    const messageRetryManager = enableRecentMessageCache ? new MessageRetryManager(logger, maxMsgRetryCount) : null;
    // Prevent race conditions in Signal session encryption by user
    const encryptionMutex = makeKeyedMutex();
    // `mediaConn` / `mediaHost` / `refreshMediaConn` moved to the base
    // socket in Stage 11 so chats.ts (which is BELOW this layer in the
    // socket layering) can also route its app-state / history-sync
    // downloads through the correct CDN shard. We just pull the helpers
    // out of `sock`.
    /**
     * Sends one receipt for `messageIds` in `jid` (and `participant` in a group).
     * `type`: undefined for delivery, 'read', 'read-self', 'played', 'sender', 'inactive', 'hist_sync' and the rest.
     */
    const sendReceipt = async (jid, participant, messageIds, type) => {
        if (!messageIds || messageIds.length === 0) {
            throw new Rift('INVALID_ARGUMENT', 'missing ids in receipt', { operation: 'sendReceipt' });
        }
        if (!jid) {
            throw new Rift('INVALID_ARGUMENT', 'sendReceipt needs the chat jid', { operation: 'sendReceipt', field: 'jid' });
        }
        const node = {
            tag: 'receipt',
            attrs: {
                id: messageIds[0]
            }
        };
        const isReadReceipt = type === 'read' || type === 'read-self';
        if (isReadReceipt) {
            node.attrs.t = unixTimestampSeconds().toString();
        }
        if (type === 'sender' && (isPnUser(jid) || isLidUser(jid))) {
            node.attrs.recipient = jid;
            node.attrs.to = participant;
        }
        else {
            node.attrs.to = jid;
            if (participant) {
                node.attrs.participant = participant;
            }
        }
        if (type) {
            node.attrs.type = type;
        }
        const remainingMessageIds = messageIds.slice(1);
        if (remainingMessageIds.length) {
            node.content = [
                {
                    tag: 'list',
                    attrs: {},
                    content: remainingMessageIds.map(id => ({
                        tag: 'item',
                        attrs: { id }
                    }))
                }
            ];
        }
        logger.debug({ attrs: node.attrs, messageIds }, 'sending receipt for messages');
        await sendNode(node);
    };
    /** Sends receipts for messages from several chats and participants, one stanza per chat and sender. Own messages are skipped. */
    const sendReceipts = async (keys, type) => {
        const recps = aggregateMessageKeysNotFromMe(keys);
        for (const { jid, participant, messageIds } of recps) {
            await sendReceipt(jid, participant, messageIds, type);
        }
    };
    /** Marks messages as read. Sends 'read', or 'read-self' when the account hides read receipts. */
    const readMessages = async (keys) => {
        const privacySettings = await fetchPrivacySettings();
        // based on privacy settings, we have to change the read type
        const readType = privacySettings.readreceipts === 'all' ? 'read' : 'read-self';
        await sendReceipts(keys, readType);
    };
    /** Fetch all the devices we've to send a message to */
    const getUSyncDevices = async (jids, useCache, ignoreZeroDevices) => {
        const deviceResults = [];
        if (!useCache) {
            logger.debug('not using cache for devices');
        }
        const toFetch = [];
        const jidsWithUser = jids
            .map(jid => {
            const decoded = jidDecode(jid);
            const user = decoded?.user;
            const device = decoded?.device;
            const isExplicitDevice = typeof device === 'number' && device >= 0;
            if (isExplicitDevice && user) {
                deviceResults.push({
                    user,
                    device,
                    jid
                });
                return null;
            }
            jid = jidNormalizedUser(jid);
            return { jid, user };
        })
            .filter(jid => jid !== null);
        let mgetDevices;
        if (useCache && userDevicesCache.mget) {
            const usersToFetch = jidsWithUser.map(j => j?.user).filter(Boolean);
            mgetDevices = await userDevicesCache.mget(usersToFetch);
        }
        for (const { jid, user } of jidsWithUser) {
            if (useCache) {
                const devices = mgetDevices?.[user] ||
                    (userDevicesCache.mget ? undefined : (await userDevicesCache.get(user)));
                if (devices) {
                    const devicesWithJid = devices.map(d => ({
                        ...d,
                        jid: jidEncode(d.user, d.server, d.device)
                    }));
                    deviceResults.push(...devicesWithJid);
                    logger.trace({ user }, 'using cache for devices');
                }
                else {
                    toFetch.push(jid);
                }
            }
            else {
                toFetch.push(jid);
            }
        }
        if (!toFetch.length) {
            return deviceResults;
        }
        const requestedLidUsers = new Set();
        for (const jid of toFetch) {
            if (isLidUser(jid) || isHostedLidUser(jid)) {
                const user = jidDecode(jid)?.user;
                if (user)
                    requestedLidUsers.add(user);
            }
        }
        const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
        for (const jid of toFetch) {
            query.withUser(new USyncUser().withId(jid)); // todo: investigate - the idea here is that <user> should have an inline lid field with the lid being the pn equivalent
        }
        const result = await sock.executeUSyncQuery(query);
        if (result) {
            // Baileys-Neo (NABIL): the LID protocol answers with each user's LID; store the pairs
            const lidResults = result.list.filter(a => !!a.lid);
            if (lidResults.length > 0) {
                logger.trace('Storing LID maps from device call');
                const pairs = lidResults.map(a => ({ lid: a.lid, pn: a.id }));
                // Baileys-Neo (NABIL), upstream #3067: the reply can carry a pair either way round, so
                // key each one by its PN side, and read what is already mapped (locally, no USync)
                // before storing, to tell a mapping this reply adds or changes from one already known
                const byPn = pairs.map(({ lid, pn }) => isLidUser(lid) || isHostedLidUser(lid) ? { lid, pn } : { lid: pn, pn: lid });
                const knownLidUserByPnUser = new Map();
                const existing = await signalRepository.lidMapping.getLIDsForPNs(byPn.map(p => p.pn), { useUSync: false });
                for (const { pn, lid } of existing || []) {
                    const pnUser = jidDecode(pn)?.user;
                    const lidUser = jidDecode(lid)?.user;
                    if (pnUser && lidUser)
                        knownLidUserByPnUser.set(pnUser, lidUser);
                }
                await signalRepository.lidMapping.storeLIDPNMappings(pairs);
                const newLids = [];
                const knownLids = [];
                for (const [i, { lid, pn }] of byPn.entries()) {
                    const pnUser = jidDecode(pn)?.user;
                    const lidUser = jidDecode(lid)?.user;
                    if (pnUser && lidUser && knownLidUserByPnUser.get(pnUser) === lidUser) {
                        knownLids.push(pairs[i].lid);
                    }
                    else {
                        newLids.push(pairs[i].lid);
                    }
                }
                // Only newly mapped LIDs get a forced session refresh. This runs on every device-cache
                // miss, and forcing known LIDs replaced the open session with each contact's primary
                // device on almost every send (upstream issue #2901).
                if (newLids.length) {
                    try {
                        await assertSessions(newLids, true);
                    }
                    catch (err) {
                        logger.warn({ err, count: newLids.length }, 'failed to assert sessions for newly mapped LIDs');
                    }
                }
                if (knownLids.length) {
                    try {
                        await assertSessions(knownLids);
                    }
                    catch (err) {
                        logger.warn({ err, count: knownLids.length }, 'failed to assert sessions for known LIDs');
                    }
                }
            }
            const extracted = extractDeviceJids(result?.list, authState.creds.me.id, authState.creds.me.lid, ignoreZeroDevices);
            const deviceMap = {};
            for (const item of extracted) {
                deviceMap[item.user] = deviceMap[item.user] || [];
                deviceMap[item.user]?.push(item);
            }
            // Process each user's devices as a group for bulk LID migration
            for (const [user, userDevices] of Object.entries(deviceMap)) {
                const isLidUser = requestedLidUsers.has(user);
                // Process all devices for this user
                for (const item of userDevices) {
                    const finalJid = isLidUser
                        ? jidEncode(user, item.server, item.device)
                        : jidEncode(item.user, item.server, item.device);
                    deviceResults.push({
                        ...item,
                        jid: finalJid
                    });
                    logger.debug({
                        user: item.user,
                        device: item.device,
                        finalJid,
                        usedLid: isLidUser
                    }, 'Processed device with LID priority');
                }
            }
            await devicesMutex.mutex(async () => {
                if (userDevicesCache.mset) {
                    // if the cache supports mset, we can set all devices in one go
                    await userDevicesCache.mset(Object.entries(deviceMap).map(([key, value]) => ({ key, value })));
                }
                else {
                    for (const key in deviceMap) {
                        if (deviceMap[key])
                            await userDevicesCache.set(key, deviceMap[key]);
                    }
                }
            });
            const userDeviceUpdates = {};
            for (const [userId, devices] of Object.entries(deviceMap)) {
                if (devices && devices.length > 0) {
                    userDeviceUpdates[userId] = devices.map(d => d.device?.toString() || '0');
                }
            }
            if (Object.keys(userDeviceUpdates).length > 0) {
                try {
                    await authState.keys.set({ 'device-list': userDeviceUpdates });
                    logger.debug({ userCount: Object.keys(userDeviceUpdates).length }, 'stored user device lists for bulk migration');
                }
                catch (error) {
                    logger.warn({ error }, 'failed to store user device lists');
                }
            }
        }
        return deviceResults;
    };
    /**
     * Update Member Label
     */
    /** Sets your member label in a group (at most 30 characters; an empty label removes it). */
    const updateMemberLabel = async (jid, memberLabel) => {
        if (!isJidGroup(jid)) {
            throw new Rift('INVALID_JID', `updateMemberLabel: jid must be a group jid, got ${String(jid)}`, { operation: 'updateMemberLabel', field: 'jid' });
        }
        if (typeof memberLabel !== 'string') {
            throw new Rift('INVALID_ARGUMENT', 'updateMemberLabel: the label must be a string (empty to remove it)', { operation: 'updateMemberLabel' });
        }
        return relayMessage(jid, {
            protocolMessage: {
                type: proto.Message.ProtocolMessage.Type.GROUP_MEMBER_LABEL_CHANGE,
                memberLabel: {
                    label: memberLabel?.slice(0, 30),
                    labelTimestamp: unixTimestampSeconds()
                }
            }
        }, {
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: {
                        tag_reason: 'user_update',
                        appdata: 'member_tag'
                    },
                    content: undefined
                }
            ]
        });
    };
    const assertSessions = async (jids, force) => {
        let didFetchNewSession = false;
        const uniqueJids = [...new Set(jids)];
        const jidsRequiringFetch = [];
        logger.debug({ jids }, 'assertSessions call with jids');
        for (const jid of uniqueJids) {
            if (!force) {
                const sessionValidation = await signalRepository.validateSession(jid);
                if (sessionValidation.exists) {
                    continue;
                }
            }
            jidsRequiringFetch.push(jid);
        }
        if (jidsRequiringFetch.length) {
            // LID if mapped, otherwise original
            const wireJids = [
                ...jidsRequiringFetch.filter(jid => !!isLidUser(jid) || !!isHostedLidUser(jid)),
                ...((await signalRepository.lidMapping.getLIDsForPNs(jidsRequiringFetch.filter(jid => !!isPnUser(jid) || !!isHostedPnUser(jid)))) || []).map(a => a.lid)
            ];
            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            const result = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'encrypt',
                    type: 'get',
                    to: S_WHATSAPP_NET
                },
                content: [
                    {
                        tag: 'key',
                        attrs: {},
                        content: wireJids.map(jid => {
                            const attrs = { jid };
                            if (force)
                                attrs.reason = 'identity';
                            return { tag: 'user', attrs };
                        })
                    }
                ]
            });
            await parseAndInjectE2ESessions(result, signalRepository);
            didFetchNewSession = true;
        }
        return didFetchNewSession;
    };
    /**
     * Baileys-Neo (NABIL), upstream #3089: fetches the missing sessions before a fan-out without
     * failing the send when WhatsApp refuses the keys of some devices (a removed companion still in
     * the device cache gets an <error> in its <user>). As in WhatsApp Web, devices left without a
     * session fail to encrypt and drop out of the fan-out. Returns the fetch error, so a send that
     * then reaches no device fails with it.
     */
    const assertSessionsForSend = async (jids) => {
        try {
            await assertSessions(jids);
            return undefined;
        }
        catch (err) {
            logger.warn({ err, count: jids.length }, 'could not fetch every session, sending to the devices that have one');
            return err;
        }
    };
    const sendPeerDataOperationMessage = async (pdoMessage) => {
        //TODO: for later, abstract the logic to send a Peer Message instead of just PDO - useful for App State Key Resync with phone
        if (!authState.creds.me?.id) {
            throw new Rift('NOT_AUTHENTICATED', 'Not authenticated', { operation: 'sendPeerDataOperationMessage' });
        }
        const protocolMessage = {
            protocolMessage: {
                peerDataOperationRequestMessage: pdoMessage,
                type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE
            }
        };
        const meJid = jidNormalizedUser(authState.creds.me.id);
        const msgId = await relayMessage(meJid, protocolMessage, {
            additionalAttributes: {
                category: 'peer',
                push_priority: 'high_force'
            },
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: { appdata: 'default' }
                }
            ]
        });
        return msgId;
    };
    /**
     * Baileys-Neo (NABIL), upstream #3025: whether `deviceJid` is one of the account's own devices.
     * areJidsSameUser compares only the user part, and a phone number can share its digits with the
     * account's LID, so a LID device is compared with the LID and a PN device with the PN.
     */
    const isOwnDevice = (deviceJid) => {
        const meLid = authState.creds.me?.lid;
        return isLidUser(deviceJid) || isHostedLidUser(deviceJid)
            ? !!meLid && areJidsSameUser(deviceJid, meLid)
            : areJidsSameUser(deviceJid, authState.creds.me.id);
    };
    const createParticipantNodes = async (recipientJids, message, extraAttrs, dsmMessage) => {
        if (!recipientJids.length) {
            return { nodes: [], shouldIncludeDeviceIdentity: false };
        }
        const patched = await patchMessageBeforeSending(message, recipientJids);
        const patchedMessages = Array.isArray(patched)
            ? patched
            : recipientJids.map(jid => ({ recipientJid: jid, message: patched }));
        let shouldIncludeDeviceIdentity = false;
        const meId = authState.creds.me.id;
        const meLid = authState.creds.me?.lid;
        // Per-recipient failures are accumulated rather than masked: the
        // final result tells the caller exactly which recipients didn't
        // get the message and why, so they can decide between
        // "best-effort, log and move on" (the existing behavior) and
        // "fail the whole send" (a stricter caller-side policy).
        const failures = [];
        const encryptionPromises = patchedMessages.map(async ({ recipientJid: jid, message: patchedMessage }) => {
            try {
                if (!jid)
                    return null;
                let msgToEncrypt = patchedMessage;
                if (dsmMessage) {
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isOwnDevice(jid) && !isExactSenderDevice) {
                        msgToEncrypt = dsmMessage;
                        logger.debug({ jid }, 'Using DSM for own device');
                    }
                }
                const bytes = encodeWAMessage(msgToEncrypt);
                const mutexKey = jid;
                const node = await encryptionMutex.mutex(mutexKey, async () => {
                    const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: bytes });
                    if (type === 'pkmsg') {
                        shouldIncludeDeviceIdentity = true;
                    }
                    return {
                        tag: 'to',
                        attrs: { jid },
                        content: [
                            {
                                tag: 'enc',
                                attrs: { v: '2', type, ...(extraAttrs || {}) },
                                content: ciphertext
                            }
                        ]
                    };
                });
                return node;
            }
            catch (err) {
                failures.push({ jid, cause: err });
                logger.error({ jid, err }, 'Failed to encrypt for recipient');
                return null;
            }
        });
        const nodes = (await Promise.all(encryptionPromises)).filter(node => node !== null);
        if (recipientJids.length > 0 && nodes.length === 0) {
            // All recipients failed — attach the per-recipient causes via
            // `data` so the caller's log shows which underlying errors
            // (key-store failure, session corruption, etc.) caused the
            // total failure instead of just the generic "All encryptions
            // failed" string. `data.firstCause` is the most likely
            // repeated root cause for quick diagnosis.
            throw new Rift('ENCRYPTION_FAILED', 'All encryptions failed', {
                data: {
                    failed: failures.map(f => ({ jid: f.jid, error: String(f.cause) })),
                    firstCause: failures[0]?.cause ? String(failures[0].cause) : undefined
                }, operation: 'relayMessage'
            });
        }
        if (failures.length > 0) {
            // Partial failure: some recipients didn't get the message.
            // Log structured so operators can grep / alert on this without
            // trawling individual "Failed to encrypt for recipient" lines.
            logger.warn({
                succeededCount: nodes.length,
                failedCount: failures.length,
                failed: failures.map(f => ({ jid: f.jid, error: String(f.cause) }))
            }, 'createParticipantNodes: partial encryption failure');
        }
        return { nodes, shouldIncludeDeviceIdentity, failures };
    };
    const relayMessageInternal = async (jid, message, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, statusJidList, newsletterSubscriberOnly, newsletterMutation, newsletterMessage }) => {
        const meId = assertMeId(authState.creds);
        const meLid = authState.creds.me?.lid;
        const isRetryResend = Boolean(participant?.jid);
        let shouldIncludeDeviceIdentity = isRetryResend;
        const statusJid = 'status@broadcast';
        const { user, server } = jidDecode(jid);
        const isGroup = server === 'g.us';
        const isStatus = jid === statusJid;
        const isLid = server === 'lid';
        const isNewsletter = server === 'newsletter';
        const isGroupOrStatus = isGroup || isStatus;
        const finalJid = jid;
        msgId = msgId || generateMessageIDV2(meId);
        useUserDevicesCache = useUserDevicesCache !== false;
        useCachedGroupMetadata = useCachedGroupMetadata !== false && !isStatus;
        const participants = [];
        const destinationJid = !isStatus ? finalJid : statusJid;
        const binaryNodeContent = [];
        const devices = [];
        let reportingMessage;
        const meMsg = {
            deviceSentMessage: {
                destinationJid,
                message
            },
            messageContextInfo: message.messageContextInfo
        };
        const extraAttrs = {};
        // Baileys-Neo (NABIL), upstream WhiskeySockets/Baileys#3082: a retry is encrypted once, in the
        // retry block below, as WhatsApp Web builds a single <enc>. Adding the requester to the fan-out
        // as well encrypted it twice, and the server rejected the stanza with 479.
        if (participant && !isGroup && !isStatus) {
            additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
        }
        // H0 fix: NO outer `keys.transaction` here. Wrapping relayMessage in an
        // outer legacy transaction makes every inner `transactWith` (e.g. the
        // per-session lock in `encryptMessage`) NESTED. Nested transactWiths
        // release their per-record lock when `work()` returns but defer the
        // durable commit to the outermost transaction. While the outer is still
        // running between encrypt-release and outer-commit, a concurrent inbound
        // decrypt for the same wireJid can acquire `session:wireJid`, load the
        // pre-commit state from durable storage, advance its receiving chain,
        // and commit — clobbering the sending-chain advance the encrypt was
        // going to commit later. The bench trace shows this directly: same
        // `wireJid`, encrypt stages `BacNgC: N+1`, concurrent decrypt's commit
        // lands with `BacNgC: N` (the pre-encrypt value), and the next encrypt
        // re-emits counter N → peer reports "old counter N+1 / N".
        //
        // The inner `transactWith({ records: [{ type: 'session', id: wireJid }] })`
        // in `signalRepository.encryptMessage` is the correct serialization
        // scope: it commits atomically per encrypt and naturally serializes
        // against inbound decrypts on the same wireJid.
        await (async () => {
            const associationType = message.messageContextInfo?.messageAssociation?.associationType;
            const trackParentAck = !isRetryResend && !additionalAttributes?.edit && !newsletterMutation;
            if (isNewsletter) {
                const originalPayload = getNewsletterMediaPayload(normalizeMessageContent(message) ?? message);
                const patched = newsletterMutation === 'revoke'
                    ? {}
                    : (patchMessageBeforeSending ? await patchMessageBeforeSending(message, []) : message);
                const normalizedMessage = normalizeMessageContent(patched) ?? patched;
                const mediaType = newsletterMutation === 'edit' && normalizedMessage.extendedTextMessage?.matchedText?.trim()
                    ? 'url'
                    : normalizedMessage.ptvMessage
                        ? 'ptv'
                        : getMediaType(normalizedMessage);
                const isMedia = NEWSLETTER_MEDIA_TYPES.has(mediaType);
                // A hook can clone a media payload or replace its upload in place,
                // so the handle is used only while the sent payload still points at its upload.
                const payload = getNewsletterMediaPayload(normalizedMessage);
                const entry = (payload && newsletterMediaHandles.get(payload)) ||
                    (originalPayload && newsletterMediaHandles.get(originalPayload));
                const handle = entry && payload && isSameNewsletterUpload(entry, payload) ? entry.handle : undefined;
                const pollCreation = normalizedMessage.pollCreationMessage ??
                    normalizedMessage.pollCreationMessageV2 ??
                    normalizedMessage.pollCreationMessageV3 ??
                    normalizedMessage.pollCreationMessageV5;
                const isPollResult = !!(normalizedMessage.pollResultSnapshotMessage || normalizedMessage.pollResultSnapshotMessageV3);
                const type = isMedia
                    ? 'media'
                    : newsletterMutation
                        ? 'text'
                        : pollCreation || isPollResult
                            ? 'poll'
                            : getMessageType(patched);
                // WA Web merges every meta attribute into one <meta> child.
                const meta = {};
                if (!newsletterMutation && pollCreation) {
                    meta.polltype = 'creation';
                    meta.contenttype = pollCreation.pollContentType === proto.Message.PollContentType.IMAGE ? 'image' : 'text';
                }
                else if (!newsletterMutation && isPollResult) {
                    meta.polltype = 'result_snapshot';
                }
                const associationType = patched.messageContextInfo?.messageAssociation?.associationType;
                const wireAssociation = typeof associationType === 'number' ? newsletterAssociationTypes[associationType] : undefined;
                if (!newsletterMutation && isMedia && wireAssociation) {
                    meta.message_association_type = wireAssociation;
                }
                if (newsletterSubscriberOnly === true && (type === 'text' || isMedia || pollCreation || isPollResult)) {
                    meta.is_wamo_sub = 'true';
                }
                if (Object.keys(meta).length) {
                    binaryNodeContent.push({ tag: 'meta', attrs: meta });
                }
                binaryNodeContent.push({
                    tag: 'plaintext',
                    attrs: isMedia ? { mediatype: mediaType } : {},
                    ...(newsletterMutation === 'revoke' ? {} : { content: encodeNewsletterMessage(patched) })
                });
                const stanza = {
                    tag: 'message',
                    attrs: {
                        to: jid,
                        id: msgId,
                        type,
                        ...(!newsletterMutation && isMedia && handle ? { media_id: handle } : {}),
                        ...(newsletterMutation ? { edit: newsletterMutation === 'edit' ? '3' : '8' } : {}),
                        ...(additionalAttributes || {})
                    },
                    content: binaryNodeContent
                };
                logger.debug({ msgId }, `sending newsletter message to ${jid}`);
                const serverId = await sendWithAckTracking(stanza, !!newsletterMutation, trackParentAck);
                if (serverId && newsletterMessage) {
                    newsletterMessage.key.server_id = serverId;
                    newsletterMessage.status = WAMessageStatus.SERVER_ACK;
                }
                return;
            }
            const mediaType = getMediaType(message.pollCreationOptionImageMessage
                ? (normalizeMessageContent(message) ?? message)
                : (message.associatedChildMessage?.message ?? message));
            if (associationType === AssociationType.HD_IMAGE_DUAL_UPLOAD) {
                binaryNodeContent.push({ tag: 'meta', attrs: { message_association_type: 'hd_image_dual_upload' } });
            }
            if (mediaType) {
                extraAttrs['mediatype'] = mediaType;
            }
            // Baileys-Neo: group status posts carry is_group_status like WA Web
            if (message.groupStatusMessage || message.groupStatusMessageV2) {
                binaryNodeContent.push({ tag: 'meta', attrs: { is_group_status: 'true' } });
            }
            // Baileys-Neo (NABIL): keep-in-chat is hidden on clients that fail to decrypt it, like pins
            if (normalizeMessageContent(message)?.pinInChatMessage || normalizeMessageContent(message)?.reactionMessage || normalizeMessageContent(message)?.keepInChatMessage) {
                extraAttrs['decrypt-fail'] = 'hide'; // todo: expand for reactions and other types
            }
            if (isGroupOrStatus && !isRetryResend) {
                const [groupData, senderKeyMap] = await Promise.all([
                    (async () => {
                        let groupData = useCachedGroupMetadata && cachedGroupMetadata ? await cachedGroupMetadata(jid) : undefined; // todo: should we rely on the cache specially if the cache is outdated and the metadata has new fields?
                        if (groupData && Array.isArray(groupData?.participants)) {
                            logger.trace({ jid, participants: groupData.participants.length }, 'using cached group metadata');
                        }
                        else if (!isStatus) {
                            groupData = await groupMetadata(jid); // TODO: start storing group participant list + addr mode in Signal & stop relying on this
                        }
                        return groupData;
                    })(),
                    (async () => {
                        if (!participant && !isStatus) {
                            // what if sender memory is less accurate than the cached metadata
                            // on participant change in group, we should do sender memory manipulation
                            const result = await authState.keys.get('sender-key-memory', [jid]); // TODO: check out what if the sender key memory doesn't include the LID stuff now?
                            return result[jid] || {};
                        }
                        return {};
                    })()
                ]);
                const participantsList = groupData ? groupData.participants.map(p => p.id) : [];
                if (groupData?.ephemeralDuration && groupData.ephemeralDuration > 0) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        expiration: groupData.ephemeralDuration.toString()
                    };
                }
                if (isStatus && statusJidList) {
                    participantsList.push(...statusJidList);
                }
                const additionalDevices = await getUSyncDevices(participantsList, !!useUserDevicesCache, false);
                devices.push(...additionalDevices);
                if (isGroup) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        addressing_mode: groupData?.addressingMode || 'lid'
                    };
                }
                const patched = await patchMessageBeforeSending(message);
                if (Array.isArray(patched)) {
                    throw new Rift('INVALID_ARGUMENT', 'Per-jid patching is not supported in groups', { operation: 'relayMessageInternal' });
                }
                const bytes = encodeWAMessage(patched);
                reportingMessage = patched;
                const groupAddressingMode = additionalAttributes?.['addressing_mode'] || groupData?.addressingMode || 'lid';
                const groupSenderIdentity = groupAddressingMode === 'lid' && meLid ? meLid : meId;
                const { ciphertext, senderKeyDistributionMessage } = await signalRepository.encryptGroupMessage({
                    group: destinationJid,
                    data: bytes,
                    meId: groupSenderIdentity
                });
                const senderKeyRecipients = [];
                const anyDeviceHasKey = devices.some(device => !!senderKeyMap[device.jid]);
                for (const device of devices) {
                    const deviceJid = device.jid;
                    const hasKey = !!senderKeyMap[deviceJid];
                    if ((!hasKey || !!participant) &&
                        !isHostedLidUser(deviceJid) &&
                        !isHostedPnUser(deviceJid) &&
                        device.device !== 99) {
                        //todo: revamp all this logic
                        // the goal is to follow with what I said above for each group, and instead of a true false map of ids, we can set an array full of those the app has already sent pkmsgs
                        senderKeyRecipients.push(deviceJid);
                        senderKeyMap[deviceJid] = true;
                    }
                }
                if (senderKeyRecipients.length) {
                    logger.debug({ senderKeyJids: senderKeyRecipients }, 'sending new sender key');
                    const senderKeyMsg = {
                        senderKeyDistributionMessage: {
                            axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage,
                            groupId: destinationJid
                        }
                    };
                    const sessionError = await assertSessionsForSend(senderKeyRecipients);
                    // devices that got no sender key stay out of sender-key-memory, so a later send keys them
                    const result = await createParticipantNodes(senderKeyRecipients, senderKeyMsg, extraAttrs).catch((err) => {
                        // with no device able to decrypt the skmsg, the send has failed
                        if (!anyDeviceHasKey) {
                            throw sessionError ?? err;
                        }
                        logger.warn({ err, count: senderKeyRecipients.length }, 'could not send the sender key to any new device');
                        return { nodes: [], shouldIncludeDeviceIdentity: false, failures: [] };
                    });
                    shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || result.shouldIncludeDeviceIdentity;
                    participants.push(...result.nodes);
                }
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: { v: '2', type: 'skmsg', ...extraAttrs },
                    content: ciphertext
                });
                await authState.keys.set({ 'sender-key-memory': { [jid]: senderKeyMap } });
            }
            else {
                // ADDRESSING CONSISTENCY: Match own identity to conversation context
                // TODO: investigate if this is true
                let ownId = meId;
                if (isLid && meLid) {
                    ownId = meLid;
                    logger.debug({ to: jid, ownId }, 'Using LID identity for @lid conversation');
                }
                else {
                    logger.debug({ to: jid, ownId }, 'Using PN identity for @s.whatsapp.net conversation');
                }
                const { user: ownUser } = jidDecode(ownId);
                if (!participant) {
                    const patchedForReporting = await patchMessageBeforeSending(message, [jid]);
                    reportingMessage = Array.isArray(patchedForReporting)
                        ? patchedForReporting.find(item => item.recipientJid === jid) || patchedForReporting[0]
                        : patchedForReporting;
                }
                if (!isRetryResend) {
                    const targetUserServer = isLid ? 'lid' : 's.whatsapp.net';
                    devices.push({
                        user,
                        device: 0,
                        jid: jidEncode(user, targetUserServer, 0) // rajeh, todo: this entire logic is convoluted and weird.
                    });
                    if (user !== ownUser) {
                        const ownUserServer = isLid ? 'lid' : 's.whatsapp.net';
                        const ownUserForAddressing = isLid && meLid ? jidDecode(meLid).user : jidDecode(meId).user;
                        devices.push({
                            user: ownUserForAddressing,
                            device: 0,
                            jid: jidEncode(ownUserForAddressing, ownUserServer, 0)
                        });
                    }
                    if (additionalAttributes?.['category'] !== 'peer') {
                        // Clear placeholders and enumerate actual devices
                        devices.length = 0;
                        // Use conversation-appropriate sender identity
                        const senderIdentity = isLid && meLid
                            ? jidEncode(jidDecode(meLid)?.user, 'lid', undefined)
                            : jidEncode(jidDecode(meId)?.user, 's.whatsapp.net', undefined);
                        // Enumerate devices for sender and target with consistent addressing
                        const sessionDevices = await getUSyncDevices([senderIdentity, jid], true, false);
                        devices.push(...sessionDevices);
                        logger.debug({
                            deviceCount: devices.length,
                            devices: devices.map(d => `${d.user}:${d.device}@${jidDecode(d.jid)?.server}`)
                        }, 'Device enumeration complete with unified addressing');
                    }
                }
                const allRecipients = [];
                const meRecipients = [];
                const otherRecipients = [];
                for (const { jid } of devices) {
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isExactSenderDevice) {
                        logger.debug({ jid, meId, meLid }, 'Skipping exact sender device (whatsmeow pattern)');
                        continue;
                    }
                    if (isOwnDevice(jid)) {
                        meRecipients.push(jid);
                    }
                    else {
                        otherRecipients.push(jid);
                    }
                    allRecipients.push(jid);
                }
                const sessionError = await assertSessionsForSend(allRecipients);
                const [{ nodes: meNodes, shouldIncludeDeviceIdentity: s1 }, { nodes: otherNodes, shouldIncludeDeviceIdentity: s2 }] = await Promise.all([
                    // For own devices: use DSM if available (1:1 chats only)
                    createParticipantNodes(meRecipients, meMsg || message, extraAttrs),
                    createParticipantNodes(otherRecipients, message, extraAttrs, meMsg)
                ]).catch((err) => {
                    throw sessionError ?? err;
                });
                participants.push(...meNodes);
                participants.push(...otherNodes);
                if (meRecipients.length > 0 || otherRecipients.length > 0) {
                    extraAttrs['phash'] = generateParticipantHashV2([...meRecipients, ...otherRecipients]);
                }
                shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || s1 || s2;
            }
            if (isRetryResend) {
                const isMe = isOwnDevice(participant.jid);
                let messageToSend = message;
                if (isGroupOrStatus) {
                    let groupSenderIdentity;
                    if (meLid && (await signalRepository.hasSenderKey({ group: destinationJid, meId: meLid }))) {
                        groupSenderIdentity = meLid;
                    }
                    else if (await signalRepository.hasSenderKey({ group: destinationJid, meId })) {
                        groupSenderIdentity = meId;
                    }
                    if (groupSenderIdentity) {
                        try {
                            const skdm = await signalRepository.getSenderKeyDistributionMessage({
                                group: destinationJid,
                                meId: groupSenderIdentity
                            });
                            messageToSend = {
                                ...message,
                                senderKeyDistributionMessage: {
                                    groupId: destinationJid,
                                    axolotlSenderKeyDistributionMessage: skdm
                                }
                            };
                        }
                        catch (err) {
                            logger.warn({ err, jid: destinationJid }, 'failed to build SKDM for retry, sending without it');
                        }
                    }
                }
                const encodedMessageToSend = isMe
                    ? encodeWAMessage({
                        deviceSentMessage: {
                            destinationJid,
                            message: messageToSend
                        }
                    })
                    : encodeWAMessage(messageToSend);
                // Baileys-Neo (NABIL), upstream #3082: like WhatsApp Web, make sure the requester has a
                // session before the resend is encrypted
                await assertSessions([participant.jid]);
                const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                    data: encodedMessageToSend,
                    jid: participant.jid
                });
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: {
                        v: '2',
                        type,
                        count: participant.count.toString()
                    },
                    content: encryptedContent
                });
            }
            if (participants.length) {
                if (additionalAttributes?.['category'] === 'peer') {
                    const peerNode = participants[0]?.content?.[0];
                    if (peerNode) {
                        binaryNodeContent.push(peerNode); // push only enc
                    }
                }
                else {
                    binaryNodeContent.push({
                        tag: 'participants',
                        attrs: {},
                        content: participants
                    });
                }
            }
            const stanza = {
                tag: 'message',
                attrs: {
                    id: msgId,
                    to: destinationJid,
                    type: getMessageType(message),
                    ...(additionalAttributes || {})
                },
                content: binaryNodeContent
            };
            // if the participant to send to is explicitly specified (generally retry recp)
            // ensure the message is only sent to that person
            // if a retry receipt is sent to everyone -- it'll fail decryption for everyone else who received the msg
            if (participant) {
                if (isJidGroup(destinationJid)) {
                    stanza.attrs.to = destinationJid;
                    stanza.attrs.participant = participant.jid;
                }
                else if (isOwnDevice(participant.jid)) {
                    // Baileys-Neo (NABIL), upstream #3025: the account's other devices learn the chat
                    // from `recipient`, whether they are addressed by PN or by LID
                    stanza.attrs.to = participant.jid;
                    stanza.attrs.recipient = destinationJid;
                }
                else {
                    stanza.attrs.to = participant.jid;
                }
            }
            else {
                stanza.attrs.to = destinationJid;
            }
            if (shouldIncludeDeviceIdentity) {
                ;
                stanza.content.push({
                    tag: 'device-identity',
                    attrs: {},
                    content: encodeSignedDeviceIdentity(authState.creds.account, true)
                });
                logger.debug({ jid }, 'adding device identity');
            }
            if (!isNewsletter &&
                !isRetryResend &&
                reportingMessage?.messageContextInfo?.messageSecret &&
                shouldIncludeReportingToken(reportingMessage)) {
                try {
                    // Baileys-Neo (NABIL): the token is computed over the message protobuf itself;
                    // encodeWAMessage adds random padding, which the field scan rejected, so the
                    // token was attached to only a few messages (audit finding R1)
                    const encoded = proto.Message.encode(reportingMessage).finish();
                    const reportingKey = {
                        id: msgId,
                        fromMe: true,
                        remoteJid: destinationJid,
                        participant: participant?.jid
                    };
                    const reportingNode = await getMessageReportingToken(encoded, reportingMessage, reportingKey);
                    if (reportingNode) {
                        ;
                        stanza.content.push(reportingNode);
                        logger.trace({ jid }, 'added reporting token to message');
                    }
                }
                catch (error) {
                    logger.warn({ jid, trace: error?.stack }, 'failed to attach reporting token');
                }
            }
            // WA Web never attaches tctoken to peer (AppStateSync) messages — server rejects with 479
            const isPeerMessage = additionalAttributes?.['category'] === 'peer';
            const is1on1Send = !isGroup && !isRetryResend && !isStatus && !isNewsletter && !isPeerMessage;
            // Resolve destination to LID for tctoken storage — matches Signal session key pattern
            const tcTokenJid = is1on1Send ? await resolveTcTokenJid(destinationJid, getLIDForPN) : destinationJid;
            const contactTcTokenData = is1on1Send ? await authState.keys.get('tctoken', [tcTokenJid]) : {};
            const existingTokenEntry = contactTcTokenData[tcTokenJid];
            let tcTokenBuffer = existingTokenEntry?.token;
            // Treat expired tokens the same as missing — clear from cache
            if (tcTokenBuffer?.length && isTcTokenExpired(existingTokenEntry?.timestamp)) {
                logger.debug({ jid: destinationJid, timestamp: existingTokenEntry?.timestamp }, 'tctoken expired, clearing');
                tcTokenBuffer = undefined;
                // Preserve senderTimestamp so the fire-and-forget issuance dedupe survives cleanup.
                const cleared = existingTokenEntry?.senderTimestamp !== undefined
                    ? { token: Buffer.alloc(0), senderTimestamp: existingTokenEntry.senderTimestamp }
                    : null;
                try {
                    await authState.keys.set({ tctoken: { [tcTokenJid]: cleared } });
                }
                catch (err) {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'failed to persist tctoken expiry cleanup');
                }
            }
            if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {
                ;
                stanza.content.push({
                    tag: 'tctoken',
                    attrs: {},
                    content: tcTokenBuffer
                });
            }
            if (additionalNodes && additionalNodes.length > 0) {
                ;
                stanza.content.push(...additionalNodes);
            }
            // Baileys-Neo: biz node so buttons, lists and native flow messages render
            const buttonType = getButtonType(message);
            if (buttonType && !isNewsletter && !isStatus) {
                stanza.content.push(...getAdditionalNode(buttonType));
            }
            logger.debug({ msgId }, `sending message to ${participants.length} devices`);
            if (trackParentAck) {
                await sendWithAckTracking(stanza, false, true);
            }
            else {
                await sendNode(stanza);
            }
            // Fire-and-forget: issue our token to the contact AFTER message send.
            // WA Web skips protocol messages and PSA/bot contacts (TcTokenChatAction: isRegularUser)
            const isProtocolMsg = !!normalizeMessageContent(message)?.protocolMessage;
            const isBotOrPSA = destinationJid === PSA_WID || isJidBot(destinationJid) || isJidMetaAI(destinationJid);
            if (is1on1Send &&
                !isProtocolMsg &&
                !isBotOrPSA &&
                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {
                inFlightTcTokenIssuance.add(tcTokenJid);
                const issueTimestamp = unixTimestampSeconds();
                const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, getPNForLID)
                    .then(issueJid => issuePrivacyTokens([issueJid], issueTimestamp))
                    .then(async (result) => {
                    await storeTcTokensFromIqResult({
                        result,
                        fallbackJid: tcTokenJid,
                        keys: authState.keys,
                        getLIDForPN
                    });
                    const currentData = await authState.keys.get('tctoken', [tcTokenJid]);
                    const currentEntry = currentData[tcTokenJid];
                    // Stage 10 (closure of deferred tc-token item): atomic
                    // read-merge-write through `commitTcTokenWithIndex` so a
                    // concurrent `flushTcTokenIndex` on the recv path can't
                    // race the index update.
                    await commitTcTokenWithIndex(authState.keys, [tcTokenJid], {
                        [tcTokenJid]: {
                            token: Buffer.alloc(0),
                            ...currentEntry,
                            senderTimestamp: issueTimestamp
                        }
                    });
                })
                    .catch(err => {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'fire-and-forget tctoken issuance failed');
                })
                    .finally(() => {
                    inFlightTcTokenIssuance.delete(tcTokenJid);
                });
            }
            // Add message to retry cache if enabled
            if (messageRetryManager && !participant) {
                messageRetryManager.addRecentMessage(destinationJid, msgId, message);
            }
        })();
        return msgId;
    };
    const relayMessage = (jid, message, options) => relayMessageInternal(jid, message, options);
    const ackTimeout = config.defaultQueryTimeoutMs;
    const ackRetention = 2 * (ackTimeout || 60000);
    const waitForAck = async (entry) => {
        if (!ackTimeout) {
            entry.cancelExpiry?.();
        }
        entry.waiters = (entry.waiters ?? 0) + 1;
        let ack;
        try {
            ack = await promiseTimeout(ackTimeout, resolve => {
                void entry.result.then(resolve);
            });
        }
        finally {
            entry.waiters--;
            if (!entry.waiters && entry.expired) {
                entry.finish();
            }
        }
        if (ack instanceof Rift) {
            throw ack;
        }
        assertNodeErrorFree(ack);
        if (ack.attrs.error) {
            throw new Rift('MESSAGE_REJECTED', 'Server rejected the message', { statusCode: Number(ack.attrs.error) || 502, operation: 'sendMessage' });
        }
    };
    const sendWithAckTracking = async (stanza, mutation, trackParentAck) => {
        // Both channels and caller-supplied message IDs can reuse an ID across destinations.
        const jid = stanza.attrs.to;
        const key = messageAckKey(jid, stanza.attrs.id);
        const isNewsletter = isJidNewsletter(jid);
        const pending = pendingMessageAcks.get(key);
        if (mutation && pending && !pending.mutation) {
            await waitForAck(pending);
        }
        if (pendingMessageAcks.has(key)) {
            if (!isNewsletter) {
                await sendNode(stanza);
                return;
            }
            throw new Rift('CONFLICT', 'A channel operation is already awaiting acknowledgement for this message', { operation: 'sendMessage' });
        }
        if (isNewsletter && !mutation) {
            newsletterServerIds?.delete(key);
        }
        let response;
        let settled = false;
        let finish;
        const result = new Promise(resolve => {
            finish = ack => {
                if (settled)
                    return;
                settled = true;
                response = ack;
                clearTimeout(expiry);
                if (pendingMessageAcks.get(key) === entry) {
                    pendingMessageAcks.delete(key);
                }
                resolve(ack ??
                    new Rift('ACK_TIMEOUT', isNewsletter
                        ? 'Timed out waiting for a channel acknowledgement'
                        : 'Timed out waiting for a message acknowledgement', { operation: 'sendMessage' }));
            };
        });
        // A child may still be waiting when query timeouts are disabled.
        // A child that is still waiting keeps the entry until its own deadline.
        const expire = () => {
            if (entry.waiters) {
                entry.expired = true;
            }
            else {
                finish();
            }
        };
        const expiry = trackParentAck && !ackTimeout ? undefined : setTimeout(expire, ackRetention);
        expiry?.unref();
        const entry = { mutation, result, finish, cancelExpiry: () => clearTimeout(expiry) };
        pendingMessageAcks.set(key, entry);
        try {
            const sending = sendNode(stanza);
            await (mutation ? Promise.all([sending, waitForAck(entry)]) : sending);
        }
        catch (err) {
            const retainMutation = mutation && err instanceof Rift && err.statusCode === DisconnectReason.timedOut;
            if (!retainMutation && pendingMessageAcks.get(key) === entry) {
                finish();
            }
            throw err;
        }
        // Use only the ACK captured by this send, even if the same ID has since been reused.
        if (response && !(response instanceof Rift) && !response.attrs.error && !getBinaryNodeChild(response, 'error')) {
            return response.attrs.server_id;
        }
    };
    const getMessageType = (message) => {
        const normalizedMessage = normalizeMessageContent(message);
        if (!normalizedMessage)
            return 'text';
        if (normalizedMessage.reactionMessage || normalizedMessage.encReactionMessage) {
            return 'reaction';
        }
        if (normalizedMessage.pollCreationMessage ||
            normalizedMessage.pollCreationMessageV2 ||
            normalizedMessage.pollCreationMessageV3 ||
            normalizedMessage.pollUpdateMessage) {
            return 'poll';
        }
        if (normalizedMessage.eventMessage) {
            return 'event';
        }
        if (getMediaType(normalizedMessage) !== '') {
            return 'media';
        }
        return 'text';
    };
    const getMediaType = (message) => {
        if (message.imageMessage) {
            return 'image';
        }
        else if (message.videoMessage) {
            return message.videoMessage.gifPlayback ? 'gif' : 'video';
        }
        else if (message.audioMessage) {
            return message.audioMessage.ptt ? 'ptt' : 'audio';
        }
        else if (message.contactMessage) {
            return 'vcard';
        }
        else if (message.documentMessage) {
            return 'document';
        }
        else if (message.contactsArrayMessage) {
            return 'contact_array';
        }
        else if (message.liveLocationMessage) {
            return 'livelocation';
        }
        else if (message.stickerMessage) {
            return 'sticker';
        }
        else if (message.listMessage) {
            return 'list';
        }
        else if (message.listResponseMessage) {
            return 'list_response';
        }
        else if (message.buttonsResponseMessage) {
            return 'buttons_response';
        }
        else if (message.orderMessage) {
            return 'order';
        }
        else if (message.productMessage) {
            return 'product';
        }
        else if (message.interactiveResponseMessage) {
            return 'native_flow_response';
        }
        else if (message.groupInviteMessage) {
            return 'url';
        }
        return '';
    };
    const issuePrivacyTokens = async (jids, timestamp) => {
        const t = (timestamp ?? unixTimestampSeconds()).toString();
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'privacy'
            },
            content: [
                {
                    tag: 'tokens',
                    attrs: {},
                    content: jids.map(jid => ({
                        tag: 'token',
                        attrs: {
                            jid: jidNormalizedUser(jid),
                            t,
                            type: 'trusted_contact'
                        }
                    }))
                }
            ]
        });
        return result;
    };
    const waUploadToServer = getWAUploadToServer(config, refreshMediaConn);
    // Baileys-Neo (NABIL): the single relay step for a message that is already built. The Neo
    // handlers inside sendMessage, the AI rich helpers, the builders and the compat layer all end
    // here, so each one gets the same label nodes, the same own-message event and a WAMessage.
    // `message` is a proto message (wrapped into a WAMessage here) or a WAMessage built earlier.
    const sendPreparedMessage = async (jid, message, options = {}) => {
        if (!message || typeof message !== 'object') {
            throw new Rift('INVALID_ARGUMENT', 'sendPreparedMessage needs a message object', { operation: 'sendPreparedMessage', field: 'message' });
        }
        const { messageId, quoted, content, additionalNodes = [], ...relayOptions } = options;
        const fullMsg = message.key && message.message
            ? message
            : generateWAMessageFromContent(jid, message, { quoted, userJid: authState.creds.me.id, userLid: authState.creds.me?.lid, messageId });
        const nodes = [...additionalNodes, ...(content ? getLabelNodes(jid, content, fullMsg.message) : [])];
        await relayMessage(jid, fullMsg.message, { ...relayOptions, messageId: fullMsg.key.id, additionalNodes: nodes });
        emitOwnMessage(fullMsg);
        return fullMsg;
    };
    const messageBuilders = new MessageBuilders(waUploadToServer, relayMessage, config, sock, (...args) => sendPreparedMessage(...args));
    const waitForMsgMediaUpdate = bindWaitForEvent(ev, 'messages.media-update');
    const clearMessageAcks = () => {
        const error = new Rift('CONNECTION_CLOSED', 'Connection Closed', { operation: 'end' });
        for (const pending of pendingMessageAcks.values()) {
            pending.finish(error);
        }
    };
    registerConnectionEndHandler(clearMessageAcks);
    registerSocketEndHandler(() => {
        clearMessageAcks();
        if (!config.userDevicesCache && userDevicesCache.close) {
            userDevicesCache.close();
        }
        // `mediaConn` clearing now lives in the base socket's own
        // teardown — moved alongside the rest of the media-conn
        // machinery in Stage 11.
        if (messageRetryManager) {
            messageRetryManager.clear();
        }
    });
    const emitOwnMessage = (fullMsg) => {
        if (config.emitOwnEvents) {
            // Detached on purpose — `relayMessage` already returned. The
            // upsert is a best-effort projection into the local event
            // stream. Stage 9: route through `runDetached` so a
            // rejection becomes a structured `error` log instead of an
            // `unhandledRejection`.
            process.nextTick(() => runDetached(() => 
            // Stage 10: keyed-mutex variant. The upsert is a
            // per-chat operation (appends to that chat's
            // history projection), so we acquire under the
            // outgoing chat's remoteJid — same key the
            // inbound receive path uses, ensuring upsertMessage
            // ordering stays consistent with any concurrent
            // inbound message for the same chat.
            messageMutex.mutex(fullMsg.key.remoteJid ?? '__no-chat__', () => upsertMessage(fullMsg, 'append')), logger, { op: 'emitOwnEvents.upsertMessage', msgId: fullMsg.key.id }));
        }
    };
    /**
     * Download helpers that auto-inject the per-socket `mediaHost` (the
     * hostname WhatsApp returned in the last `media_conn` IQ — see
     * `refreshMediaConn` above). Routing downloads through the assigned
     * host avoids hitting the wrong shard / regional CDN and matches the
     * behavior the upload path already has via `getWAUploadToServer`.
     *
     * Callers can still pass `options.host` to override (e.g. to follow a
     * redirect to a different shard); the auto-injection only fills the
     * default. Callers can also still import the standalone utilities
     * `downloadMediaMessage` / `downloadContentFromMessage` if they want
     * to bypass the socket binding entirely (e.g. historical messages
     * downloaded after the socket has closed).
     */
    const downloadMediaMessageWithHost = (...[message, type, options, ctx]) => downloadMediaMessage(message, type, { host: getMediaHost(), ...options }, ctx);
    const downloadContentFromMessageWithHost = (message, type, opts = {}) => downloadContentFromMessage(message, type, { host: getMediaHost(), ...opts });
    const messagesSocket = {
        ...sock,
        userDevicesCache,
        devicesMutex,
        issuePrivacyTokens,
        assertSessions,
        relayMessage,
        messageBuilders,
        // Baileys-Neo: status that mentions users and groups
        /** Posts `content` as a status and mentions each user or group in `jids` (see docs/api/messaging.md). */
        sendStatusMentions: async (content, jids, options) => {
            // Baileys-Neo (NABIL): explicit errors before anything is uploaded or sent
            if (!content || typeof content !== 'object') {
                throw new Rift('INVALID_ARGUMENT', 'sendStatusMentions needs message content', { operation: 'sendStatusMentions', field: 'content' });
            }
            if (!Array.isArray(jids) || jids.length === 0 || jids.some(jid => !jidDecode(jid))) {
                throw new Rift('INVALID_ARGUMENT', 'sendStatusMentions needs an array of user or group jids to mention', { operation: 'sendStatusMentions', field: 'jids' });
            }
            if (!authState.creds.me?.id) {
                throw new Rift('NOT_AUTHENTICATED', 'Not authenticated', { operation: 'sendStatusMentions' });
            }
            return messageBuilders.sendStatusWhatsApp(content, jids, options);
        },
        sendReceipt,
        sendReceipts,
        readMessages,
        refreshMediaConn,
        // `getMediaHost` is already re-exported from the base socket via
        // the `...sock` spread above. Keeping the explicit re-export here
        // so the typed return shape from this layer is unchanged.
        getMediaHost,
        /** Build a media URL using the socket's current `media_conn` host. */
        getMediaUrl: (directPath) => getUrlFromDirectPath(directPath, getMediaHost()),
        /**
         * Download a media message via the per-socket `media_conn` host. Same
         * signature as the standalone utility; pass `options.host` to
         * override the auto-injected default.
         */
        downloadMediaMessage: downloadMediaMessageWithHost,
        /**
         * Lower-level helper if you already have a `DownloadableMessage`
         * (e.g. extracted from a quoted message). Auto-injects the
         * socket's `mediaHost`.
         */
        downloadContentFromMessage: downloadContentFromMessageWithHost,
        waUploadToServer,
        fetchPrivacySettings,
        sendPeerDataOperationMessage,
        createParticipantNodes,
        getUSyncDevices,
        messageRetryManager,
        updateMemberLabel,
        updateMediaMessage: async (message) => {
            const content = assertMediaContent(message.message);
            const mediaKey = content.mediaKey;
            const meId = authState.creds.me.id;
            const node = encryptMediaRetryRequest(message.key, mediaKey, meId);
            let error = undefined;
            await Promise.all([
                sendNode(node),
                waitForMsgMediaUpdate(async (update) => {
                    const result = update.find(c => c.key.id === message.key.id);
                    if (result) {
                        if (result.error) {
                            error = result.error;
                        }
                        else {
                            try {
                                const media = decryptMediaRetryData(result.media, mediaKey, result.key.id);
                                if (media.result !== proto.MediaRetryNotification.ResultType.SUCCESS) {
                                    const resultStr = proto.MediaRetryNotification.ResultType[media.result];
                                    throw new Rift('MEDIA_REUPLOAD_FAILED', `Media re-upload failed by device (${resultStr})`, {
                                        data: media,
                                        statusCode: getStatusCodeForMediaRetry(media.result) || 404, operation: 'updateMediaMessage'
                                    });
                                }
                                content.directPath = media.directPath;
                                content.url = getUrlFromDirectPath(content.directPath, getMediaHost());
                                logger.debug({ directPath: media.directPath, key: result.key }, 'media update successful');
                            }
                            catch (err) {
                                error = err;
                            }
                        }
                        return true;
                    }
                })
            ]);
            if (error) {
                throw error;
            }
            ev.emit('messages.update', [{ key: message.key, update: { message: message.message } }]);
            return message;
        },
        sendMessage: async (jid, content, options = {}) => {
            const userJid = authState.creds.me.id;
            // Baileys-Neo: an array of chats posts a status that mentions them
            if (Array.isArray(jid)) {
                return await messageBuilders.sendStatusWhatsApp(content, jid, options);
            }
            // Baileys-Neo (NABIL): content names used by other forks
            content = normalizeMessageAliases(content);
            // Baileys-Neo (NABIL): content naming two message types sends only the first; say so
            const contentTypes = detectMessageTypes(content);
            if (contentTypes.length > 1 && getMessageTypeEntry(contentTypes[0])?.group !== 'neo') {
                logger.warn({ jid, types: contentTypes }, `message content names several message types; only "${contentTypes[0]}" is sent`);
            }
            // Baileys-Neo: interactive, carousel, product, payment, album, event, poll result, group story
            const { quoted } = options;
            const detectedType = messageBuilders.detectType(content);
            if (detectedType) {
                let processedContent;
                switch (detectedType) {
                    case 'PAYMENT':
                        processedContent = await messageBuilders.handlePayment(content, quoted);
                        break;
                    case 'PRODUCT':
                        processedContent = await messageBuilders.handleProduct(content, jid);
                        break;
                    case 'INTERACTIVE_BUTTONS':
                        processedContent = await messageBuilders.handleInteractiveButtons(content, jid);
                        break;
                    case 'CAROUSEL':
                        processedContent = await messageBuilders.handleCarousel(content, jid);
                        break;
                    case 'INTERACTIVE':
                        processedContent = await messageBuilders.handleInteractive(content, jid);
                        break;
                    case 'ALBUM':
                        return await messageBuilders.handleAlbum(content, jid, quoted);
                    case 'EVENT':
                        return await messageBuilders.handleEvent(content, jid, quoted);
                    case 'POLL_RESULT':
                        return await messageBuilders.handlePollResult(content, jid, quoted);
                    case 'GROUP_STORY':
                        return await messageBuilders.handleGroupStory(content, jid, quoted, options);
                    case 'AI_RICH':
                        return await messageBuilders.handleAiRich(content, jid, quoted);
                }
                processedContent = applyMessageFlags(processedContent, content);
                return sendPreparedMessage(jid, processedContent, { quoted, content });
            }
            if (typeof content === 'object' &&
                'disappearingMessagesInChat' in content &&
                typeof content['disappearingMessagesInChat'] !== 'undefined' &&
                isJidGroup(jid)) {
                const { disappearingMessagesInChat } = content;
                const value = typeof disappearingMessagesInChat === 'boolean'
                    ? disappearingMessagesInChat
                        ? WA_DEFAULT_EPHEMERAL
                        : 0
                    : disappearingMessagesInChat;
                await groupToggleEphemeral(jid, value);
            }
            else {
                const isDeleteMsg = 'delete' in content && !!content.delete;
                const isEditMsg = 'edit' in content && !!content.edit;
                const association = 'association' in content ? content.association : undefined;
                const albumParentKey = 'albumParentKey' in content ? content.albumParentKey : undefined;
                if (association && albumParentKey) {
                    throw new Rift('INVALID_ARGUMENT', 'Use either association or albumParentKey', { operation: 'sendMessage' });
                }
                const parent = association?.parent;
                const parentKey = parent ? ('key' in parent ? parent.key : parent) : albumParentKey;
                let associationType;
                if (association) {
                    const { type } = association;
                    const isImage = 'image' in content;
                    const isVideo = 'video' in content;
                    const expectedContent = type === 'HD'
                        ? !isImage && !isVideo && 'image or video'
                        : type.endsWith('_VIDEO_DUAL_UPLOAD')
                            ? !isVideo && 'video'
                            : (type === 'MEDIA_POLL' || type.endsWith('_IMAGE_DUAL_UPLOAD')) && !isImage && 'image';
                    if (expectedContent) {
                        throw new Rift('INVALID_ARGUMENT', `Association type ${type} requires ${expectedContent} content`, { operation: 'sendMessage' });
                    }
                    const name = type === 'HD' ? (isImage ? 'HD_IMAGE_DUAL_UPLOAD' : 'HD_VIDEO_DUAL_UPLOAD') : type;
                    if (!Object.prototype.hasOwnProperty.call(messageAssociationTypes, name)) {
                        throw new Rift('INVALID_ARGUMENT', `Unknown association type ${type}`, { operation: 'sendMessage' });
                    }
                    associationType = messageAssociationTypes[name];
                    if ((associationType === AssociationType.HD_IMAGE_DUAL_UPLOAD ||
                        associationType === AssociationType.HD_VIDEO_DUAL_UPLOAD ||
                        associationType === AssociationType.HEVC_VIDEO_DUAL_UPLOAD) &&
                        (isEditMsg ||
                            ('viewOnce' in content && content.viewOnce) ||
                            options.broadcast ||
                            isJidBroadcast(jid) ||
                            ('video' in content && (content.ptv || content.gifPlayback)))) {
                        throw new Rift('INVALID_ARGUMENT', `Association type ${type} requires a regular ${isImage ? 'image' : 'video'}`, { operation: 'sendMessage' });
                    }
                }
                const newsletterTarget = isJidNewsletter(jid)
                    ? isDeleteMsg
                        ? content.delete
                        : isEditMsg
                            ? content.edit
                            : undefined
                    : undefined;
                const targetJid = newsletterTarget?.remoteJid;
                if (typeof targetJid === 'string' && jidNormalizedUser(targetJid) !== jidNormalizedUser(jid)) {
                    throw new Rift('INVALID_ARGUMENT', 'Channel mutation key must match the destination channel', { operation: 'sendMessage' });
                }
                const newsletterTargetId = newsletterTarget?.id;
                if (newsletterTarget && !newsletterTargetId) {
                    throw new Rift('INVALID_ARGUMENT', 'Channel edits and deletes require the original message ID', { operation: 'sendMessage' });
                }
                if (newsletterTargetId &&
                    isDeleteMsg &&
                    !newsletterTarget?.server_id &&
                    !newsletterServerIds?.get(newsletterAckKey(jid, newsletterTargetId))) {
                    throw new Rift('INVALID_ARGUMENT', 'Channel deletes require the original server ID (server_id). Wait for the ACK or use the key from messages.update.', { operation: 'sendMessage' });
                }
                const generationOptions = {
                    logger,
                    userJid,
                    userLid: authState.creds.me?.lid,
                    getUrlInfo: text => getUrlInfo(text, {
                        thumbnailWidth: linkPreviewImageThumbnailWidth,
                        fetchOpts: {
                            timeout: 3000,
                            ...(httpRequestOptions || {})
                        },
                        logger,
                        uploadImage: generateHighQualityLinkPreview ? waUploadToServer : undefined
                    }),
                    //TODO: CACHE
                    getProfilePicUrl: sock.profilePictureUrl,
                    getCallLink: sock.createCallLink,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    messageId: generateMessageIDV2(sock.user?.id),
                    ...options
                };
                // Album children have always been sent without waiting for the album's acknowledgement.
                if (!albumParentKey &&
                    associationType !== AssociationType.MEDIA_ALBUM &&
                    parentKey?.id &&
                    parentKey.fromMe !== false) {
                    const pending = pendingMessageAcks.get(messageAckKey(parentKey.remoteJid ?? jid, parentKey.id));
                    if (pending && !pending.mutation) {
                        await waitForAck(pending);
                    }
                }
                const fullMsg = await generateWAMessage(jid, content, generationOptions);
                if (associationType !== undefined && parentKey) {
                    associateMessage(fullMsg, associationType, parentKey, !!newsletterTargetId, jid);
                }
                const isEventMsg = 'event' in content && !!content.event;
                const isPinMsg = 'pin' in content && !!content.pin;
                const isPollMessage = 'poll' in content && !!content.poll;
                const additionalAttributes = {};
                const additionalNodes = [];
                // required for delete
                if (newsletterTargetId) {
                    // The channel RPC addresses the original client ID and carries the edited payload directly.
                    await relayMessageInternal(jid, isDeleteMsg ? {} : fullMsg.message.protocolMessage.editedMessage, {
                        messageId: newsletterTargetId,
                        newsletterSubscriberOnly: options.newsletterSubscriberOnly,
                        newsletterMutation: isDeleteMsg ? 'revoke' : 'edit'
                    });
                    emitOwnMessage(fullMsg);
                    return fullMsg;
                }
                else if (isDeleteMsg) {
                    // if the chat is a group, and I am not the author, then delete the message as an admin
                    if (isJidGroup(content.delete?.remoteJid) && !content.delete?.fromMe) {
                        additionalAttributes.edit = '8';
                    }
                    else {
                        additionalAttributes.edit = '7';
                    }
                }
                else if (isEditMsg) {
                    additionalAttributes.edit = '1';
                }
                // Baileys-Neo (NABIL): releasing a keep on one's own message is a sender revoke on the wire
                // (edit 7), as in WhatsApp Web's edit attribute and whatsmeow; a plain keep carries no edit
                else if (getKeepInChatEditAttribute(fullMsg.message)) {
                    additionalAttributes.edit = getKeepInChatEditAttribute(fullMsg.message);
                }
                else if (isPinMsg) {
                    additionalAttributes.edit = '2';
                }
                else if (isPollMessage) {
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            polltype: 'creation'
                        }
                    });
                }
                else if (isEventMsg) {
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            event_type: 'creation'
                        }
                    });
                }
                additionalNodes.push(...getLabelNodes(jid, content, fullMsg.message));
                await relayMessageInternal(jid, fullMsg.message, {
                    messageId: fullMsg.key.id,
                    useCachedGroupMetadata: options.useCachedGroupMetadata,
                    newsletterSubscriberOnly: options.newsletterSubscriberOnly,
                    additionalAttributes,
                    statusJidList: options.statusJidList,
                    additionalNodes,
                    newsletterMessage: fullMsg
                });
                emitOwnMessage(fullMsg);
                return fullMsg;
            }
        },
        sendPreparedMessage,
        // ---- Baileys-Neo: AI rich response messages ----
        sendTable: async (jid, title, headers, rows, quoted, options = {}) => {
            const { message, messageId } = generateTableContent(title, headers, rows, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendTableV2: async (jid, table, quoted, options = {}) => {
            const { message, messageId } = generateTableContentV2(table, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendList: async (jid, title, items, quoted, options = {}) => {
            const { message, messageId } = generateListContent(title, items, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendCodeBlock: async (jid, code, quoted, options = {}) => {
            const { message, messageId } = generateCodeBlockContent(code, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendCodeBlockV2: async (jid, code, quoted, options = {}) => {
            const { message, messageId } = generateCodeBlockContentV2(code, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendLink: async (jid, text, links, quoted, options = {}) => {
            const { message, messageId } = generateLinkContent(text, links, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendLinkV2: async (jid, text, links, quoted, options = {}) => {
            const { message, messageId } = generateLinkContentV2(text, links, quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendLatex: async (jid, quoted, options) => {
            const { message, messageId } = generateLatexContent(quoted, options);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendLatexImage: async (jid, quoted, options, renderLatexToPng, uploadFn) => {
            const { message, messageId } = await generateLatexImageContent(quoted, options, uploadFn, renderLatexToPng);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendLatexInlineImage: async (jid, quoted, options, renderLatexToPng, uploadFn) => {
            const { message, messageId } = await generateLatexInlineImageContent(quoted, options, uploadFn, renderLatexToPng);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendRichMessage: async (jid, submessages, quoted, options = {}) => {
            const { message, messageId } = generateRichMessageContent(submessages, quoted);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        sendUnifiedResponse: async (jid, quoted, captured) => {
            const { message, messageId } = generateUnifiedResponseContent(quoted, captured);
            return withMessageId(await sendPreparedMessage(jid, message, { messageId }));
        },
        captureUnifiedResponse
    };
    // Baileys-Neo: one shape for every message type (sendAdvancedMessage)
    messagesSocket.messageCompat = createMessageCompat(messagesSocket);
    messagesSocket.sendAdvancedMessage = messagesSocket.messageCompat.send;
    return messagesSocket;
};
