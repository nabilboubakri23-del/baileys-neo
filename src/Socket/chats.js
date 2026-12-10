// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import NodeCache from '#vendor/node-cache';
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { DEFAULT_CACHE_TTLS, HISTORY_SYNC_PAUSED_TIMEOUT_MS, PROCESSABLE_HISTORY_TYPES } from '../Defaults/index.js';
import { ALL_WA_PATCH_NAMES, DisconnectReason } from '../Types/index.js';
import { SyncState } from '../Types/State.js';
import { chatModificationToAppPatch, encodeSyncdPatch, ensureLTHashStateVersion, extractSyncdPatches, generateProfilePicture, getHistoryMsg, isAppStateSyncIrrecoverable, isMissingKeyError, newLTHashState, processSyncAction } from '../Utils/index.js';
import { applyAppStatePage } from '../Utils/app-state.js';
import { makeKeyedMutex, makeMutex } from '../Utils/make-mutex.js';
import processMessage from '../Utils/process-message.js';
import { buildTcTokenFromJid } from '../Utils/tc-token-utils.js';
import { assertNodeErrorFree, getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode, jidNormalizedUser, reduceBinaryNodeToDictionary, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { makeSocket } from './socket.js';
/** Accepted values of each privacy setting, by category name. */
const PRIVACY_VALUES = {
    messages: ['all', 'contacts'],
    calladd: ['all', 'known'],
    last: ['all', 'contacts', 'contact_blacklist', 'none'],
    online: ['all', 'match_last_seen'],
    profile: ['all', 'contacts', 'contact_blacklist', 'none'],
    status: ['all', 'contacts', 'contact_blacklist', 'none'],
    readreceipts: ['all', 'none'],
    groupadd: ['all', 'contacts', 'contact_blacklist']
};
const assertJid = (method, jid) => {
    if (typeof jid !== 'string' || !jidDecode(jid)) {
        throw new Rift('INVALID_JID', `${method}: not a jid: ${String(jid)}`, { operation: method, field: 'jid' });
    }
};
/** Presence types `sendPresenceUpdate` accepts. */
const PRESENCE_TYPES = new Set(['available', 'unavailable', 'composing', 'recording', 'paused']);
export const buildProfilePictureQueryContent = (type, tcTokenContent) => {
    const picture = { tag: 'picture', attrs: { type, query: 'url' } };
    if (tcTokenContent?.length) {
        picture.content = tcTokenContent;
    }
    return [picture];
};
export const makeChatsSocket = (config) => {
    const { logger, markOnlineOnConnect, fireInitQueries, appStateMacVerification, shouldIgnoreJid, shouldSyncHistoryMessage, getMessage } = config;
    const sock = makeSocket(config);
    const { ev, ws, authState, generateMessageTag, sendNode, query, signalRepository, onUnexpectedError, sendUnifiedSession, registerSocketEndHandler, registerConnectionEndHandler, getMediaHost } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    let privacySettings;
    /** Server-assigned AB props for protocol behavior. */
    const serverProps = {
        /** AB prop 10518: gate tctoken on 1:1 messages. Default true (safe: avoids 463). */
        privacyTokenOn1to1: true,
        /** AB prop 9666: gate tctoken on profile picture IQs. WA Web default: true. */
        profilePicPrivacyToken: true,
        /** AB prop 14303: issue tctokens to LID instead of PN. WA Web default: false. */
        lidTrustedTokenIssueToLid: false
    };
    let syncState = SyncState.Connecting;
    /**
     * Per-chat mutex around message decrypt + downstream side effects.
     * Stage 10: switched from a global `makeMutex()` to a keyed mutex
     * keyed on `remoteJid` so messages for different chats can decrypt
     * and project to events in parallel; same-chat messages stay
     * strictly serialized (the order-within-a-chat contract the original
     * mutex was protecting). Same-chat ordering is still required:
     * `messageRetryManager.addRecentMessage`, the per-chat history
     * append, and the downstream signal-layer side effects all assume
     * sequential application per chat.
     */
    const messageMutex = makeKeyedMutex();
    /** Per-chat mutex around receipt processing. Same rationale as `messageMutex`. */
    const receiptMutex = makeKeyedMutex();
    /**
     * Per-`WAPatchName` app-state patch mutex (Stage 10 — closes the
     * deferred per-collection finding). Was a single global
     * `makeMutex()` that serialized every `appPatch` call across every
     * collection (`critical_block`, `regular`, `regular_low`,
     * `regular_high`, `critical_unblock_low`). Switched to a keyed
     * mutex on the patch name so two collections can apply patches in
     * parallel; same-collection patches still strictly serialize
     * because their LTHash version chain requires sequential
     * application (`encodeSyncdPatch` reserves the next version off
     * the read state and a concurrent patch on the same collection
     * must wait).
     */
    const appStatePatchMutex = makeKeyedMutex();
    /** this mutex ensures that notifications are processed in order */
    const notificationMutex = makeMutex();
    // Timeout for AwaitingInitialSync state
    let awaitingSyncTimeout;
    // In-memory history sync completion tracking (resets on reconnection)
    const historySyncStatus = {
        initialBootstrapComplete: false,
        recentSyncComplete: false
    };
    let historySyncPausedTimeout;
    // Collections blocked on missing app state sync keys (mirrors WA Web's "Blocked" state).
    // When a key arrives via APP_STATE_SYNC_KEY_SHARE, these are re-synced.
    const blockedCollections = new Set();
    let appStateConnection = 0;
    const placeholderResendCache = config.placeholderResendCache ||
        new NodeCache({
            stdTTL: DEFAULT_CACHE_TTLS.MSG_RETRY, // 1 hour
            useClones: false
        });
    /**
     * Idempotency cache for `processMessage` (M8 — Stage 8). TTL of 10 minutes
     * covers typical retry/redelivery windows without keeping entries forever.
     * Stored as `boolean` so the value's meaningless — presence alone signals
     * "already processed".
     */
    const processedMessageCache = new NodeCache({
        stdTTL: 10 * 60,
        useClones: false
    });
    /** helper function to fetch the given app state sync key */
    const getAppStateSyncKey = async (keyId) => {
        const { [keyId]: key } = await authState.keys.get('app-state-sync-key', [keyId]);
        return key;
    };
    const fetchPrivacySettings = async (force = false) => {
        if (!privacySettings || force) {
            const reply = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'privacy',
                    to: S_WHATSAPP_NET,
                    type: 'get'
                },
                content: [{ tag: 'privacy', attrs: {} }]
            });
            const privacy = getBinaryNodeChild(reply, 'privacy');
            if (!privacy)
                throw new Rift('UNEXPECTED_RESPONSE', 'missing privacy settings in query response', { operation: 'fetchPrivacySettings' });
            privacySettings = reduceBinaryNodeToDictionary(privacy, 'category');
        }
        return privacySettings;
    };
    /** Sets one privacy category; the value is checked against the ones WhatsApp accepts. */
    const privacyQuery = async (name, value) => {
        // Baileys-Neo (NABIL): an unknown value used to be sent and silently ignored by the server
        if (!PRIVACY_VALUES[name].includes(value)) {
            throw new Rift('INVALID_ARGUMENT', `Privacy '${name}' must be one of ${PRIVACY_VALUES[name].map(v => `'${v}'`).join(', ')}, got ${String(value)}`, { operation: 'privacyQuery' });
        }
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'privacy',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'privacy',
                    attrs: {},
                    content: [
                        {
                            tag: 'category',
                            attrs: { name, value }
                        }
                    ]
                }
            ]
        });
        // keep the cached settings current; readMessages reads them
        if (privacySettings) {
            privacySettings[name] = value;
        }
    };
    const updateMessagesPrivacy = async (value) => {
        await privacyQuery('messages', value);
    };
    const updateCallPrivacy = async (value) => {
        await privacyQuery('calladd', value);
    };
    const updateLastSeenPrivacy = async (value) => {
        await privacyQuery('last', value);
    };
    const updateOnlinePrivacy = async (value) => {
        await privacyQuery('online', value);
    };
    const updateProfilePicturePrivacy = async (value) => {
        await privacyQuery('profile', value);
    };
    const updateStatusPrivacy = async (value) => {
        await privacyQuery('status', value);
    };
    const updateReadReceiptsPrivacy = async (value) => {
        await privacyQuery('readreceipts', value);
    };
    const updateGroupsAddPrivacy = async (value) => {
        await privacyQuery('groupadd', value);
    };
    const updateDefaultDisappearingMode = async (duration) => {
        if (!Number.isInteger(duration) || duration < 0) {
            throw new Rift('INVALID_ARGUMENT', `updateDefaultDisappearingMode: duration must be a whole number of seconds (0 turns it off), got ${String(duration)}`, { operation: 'updateDefaultDisappearingMode', field: 'duration' });
        }
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'disappearing_mode',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'disappearing_mode',
                    attrs: {
                        duration: duration.toString()
                    }
                }
            ]
        });
    };
    const getBotListV2 = async () => {
        const resp = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'bot',
                to: S_WHATSAPP_NET,
                type: 'get'
            },
            content: [
                {
                    tag: 'bot',
                    attrs: {
                        v: '2'
                    }
                }
            ]
        });
        const botNode = getBinaryNodeChild(resp, 'bot');
        const botList = [];
        for (const section of getBinaryNodeChildren(botNode, 'section')) {
            if (section.attrs.type === 'all') {
                for (const bot of getBinaryNodeChildren(section, 'bot')) {
                    botList.push({
                        jid: bot.attrs.jid,
                        personaId: bot.attrs['persona_id']
                    });
                }
            }
        }
        return botList;
    };
    /** The "about" text of each user: `[{ id, status: { status, setAt } }]`. */
    const fetchStatus = async (...jids) => {
        if (!jids.length) {
            return [];
        }
        jids.forEach(jid => assertJid('fetchStatus', jid));
        const usyncQuery = new USyncQuery().withStatusProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        return result?.list ?? [];
    };
    /** The default disappearing timer of each user: `[{ id, disappearing_mode: { duration, setAt } }]`. */
    const fetchDisappearingDuration = async (...jids) => {
        if (!jids.length) {
            return [];
        }
        jids.forEach(jid => assertJid('fetchDisappearingDuration', jid));
        const usyncQuery = new USyncQuery().withDisappearingModeProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        return result?.list ?? [];
    };
    /** update the profile picture for yourself or a group */
    const updateProfilePicture = async (jid, content, dimensions) => {
        let targetJid;
        if (!jid) {
            throw new Rift('INVALID_ARGUMENT', 'Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update', { operation: 'updateProfilePicture' });
        }
        assertJid('profile picture', jid);
        if (!authState.creds.me?.id) {
            throw new Rift('NOT_AUTHENTICATED', 'Not authenticated', { operation: 'updateProfilePicture' });
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid); // in case it is someone other than us
        }
        else {
            targetJid = undefined;
        }
        const { img } = await generateProfilePicture(content, dimensions);
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            },
            content: [
                {
                    tag: 'picture',
                    attrs: { type: 'image' },
                    content: img
                }
            ]
        });
    };
    /** remove the profile picture for yourself or a group */
    const removeProfilePicture = async (jid) => {
        let targetJid;
        if (!jid) {
            throw new Rift('INVALID_ARGUMENT', 'Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update', { operation: 'removeProfilePicture' });
        }
        assertJid('profile picture', jid);
        if (!authState.creds.me?.id) {
            throw new Rift('NOT_AUTHENTICATED', 'Not authenticated', { operation: 'removeProfilePicture' });
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid); // in case it is someone other than us
        }
        else {
            targetJid = undefined;
        }
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            }
        });
    };
    /** update the profile status for yourself */
    const updateProfileStatus = async (status) => {
        if (typeof status !== 'string') {
            throw new Rift('INVALID_ARGUMENT', 'updateProfileStatus: status must be a string', { operation: 'updateProfileStatus', field: 'status' });
        }
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'status'
            },
            content: [
                {
                    tag: 'status',
                    attrs: {},
                    content: Buffer.from(status, 'utf-8')
                }
            ]
        });
    };
    /**
     * Resolve a user from a JID, international number, contact, mention, quote, or message.
     * Only WhatsApp-provided identifiers and known LID/PN mappings are used; missing data
     * remains undefined rather than being inferred from a LID or username.
     */
    const resolveIdentity = async (input, context) => {
        const isMessage = (value) => Boolean(value && typeof value === 'object' && value.key);
        const source = isMessage(input) ? input : context;
        const contact = input && typeof input === 'object' && !isMessage(input) ? input : undefined;
        const key = source?.key;
        const cleanUsername = (value) => typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() || undefined : undefined;
        const readContextInfo = (root) => {
            const visited = new WeakSet();
            const visit = (value, depth = 0) => {
                if (!value || typeof value !== 'object' || depth > 12 || visited.has(value)) return undefined;
                visited.add(value);
                if (value.contextInfo && typeof value.contextInfo === 'object') return value.contextInfo;
                for (const child of Object.values(value)) {
                    const found = visit(child, depth + 1);
                    if (found) return found;
                }
                return undefined;
            };
            return visit(root);
        };
        const contextInfo = readContextInfo(source?.message);
        const mentions = Array.isArray(contextInfo?.mentionedJid) ? contextInfo.mentionedJid : [];
        const rawInput = typeof input === 'string' ? input.trim() : undefined;
        let target = rawInput;
        let sourceKind = contact ? 'contact' : rawInput ? 'input' : undefined;
        let username = cleanUsername(contact?.username);

        if (contact) {
            target = contact.id || contact.jid || contact.lid || contact.phoneNumber;
        }

        if (!target || target.startsWith('@')) {
            const token = cleanUsername(target);
            let matched;
            if (token) {
                const numericToken = /^[+\d][\d\s().-]*$/.test(token);
                const digits = numericToken ? token.replace(/\D/g, '') : '';
                if (digits) {
                    matched = mentions.find((jid) => {
                        const decoded = typeof jid === 'string' ? jidDecode(jid) : undefined;
                        return decoded?.user === digits;
                    });
                    if (!matched) {
                        for (const jid of mentions) {
                            if (!jid || (!isLidUser(jid) && !isHostedLidUser(jid))) continue;
                            const pn = await signalRepository.lidMapping.getPNForLID(jid);
                            if (pn && jidDecode(pn)?.user === digits) {
                                matched = jid;
                                break;
                            }
                        }
                    }
                }
                if (!matched && cleanUsername(key?.participantUsername) === token) {
                    matched = key.participant || key.participantAlt;
                    username = token;
                }
                if (!matched && cleanUsername(key?.remoteJidUsername) === token) {
                    matched = key.remoteJid || key.remoteJidAlt;
                    username = token;
                }
                // A single mention can identify a custom textual @username, but must
                // never override an explicit numeric target that did not match it.
                if (!matched && !digits && mentions.length === 1) matched = mentions[0];
                if (!matched && digits) {
                    target = `${digits}@s.whatsapp.net`;
                    sourceKind = 'input';
                }
            }
            if (matched) {
                target = matched;
                sourceKind = 'mention';
            } else if (!target && contextInfo?.quotedMessage) {
                target = contextInfo.participant || contextInfo.participantAlt;
                sourceKind = 'quoted';
                username ||= cleanUsername(contextInfo.participantUsername);
            } else if (!target && mentions.length === 1) {
                target = mentions[0];
                sourceKind = 'mention';
            } else if (!target && key) {
                target = key.participant || key.participantAlt || key.remoteJid || key.remoteJidAlt;
                sourceKind = 'message-author';
                username ||= cleanUsername(key.participantUsername || key.remoteJidUsername);
            }
        }

        if (typeof target !== 'string' || !target.trim()) {
            throw new Rift('INVALID_ARGUMENT', 'resolveIdentity needs a phone number, user JID, mention, contact, or message', { operation: 'resolveIdentity', field: 'id' });
        }

        const normalizeCandidate = (value) => {
            if (typeof value !== 'string' || !value.trim()) return undefined;
            const candidate = value.trim();
            if (!candidate.includes('@')) {
                const digits = candidate.replace(/^\+/, '').replace(/[\s().-]/g, '');
                return /^[1-9]\d{6,14}$/.test(digits) ? `${digits}@s.whatsapp.net` : undefined;
            }
            return jidDecode(candidate) ? jidNormalizedUser(candidate) : undefined;
        };

        const normalizedTarget = normalizeCandidate(target);
        if (!normalizedTarget) {
            throw new Rift('INVALID_JID', `resolveIdentity could not resolve a WhatsApp user from ${target}`, { operation: 'resolveIdentity', field: 'id' });
        }

        const candidates = [normalizedTarget];
        if (contact) {
            candidates.push(contact.lid, contact.phoneNumber, contact.jid, contact.id);
        } else if (sourceKind === 'quoted') {
            // Never combine a quoted sender's LID with the command sender's PN.
            // Only the quoted context's own primary/alternate identifiers are aliases.
            candidates.push(contextInfo?.participantAlt, contextInfo?.participant);
        } else if (sourceKind === 'message-author') {
            candidates.push(key?.participantAlt, key?.participant, key?.remoteJidAlt, key?.remoteJid);
        }
        let phoneNumber;
        let lid;
        for (const candidate of candidates) {
            const jid = normalizeCandidate(candidate);
            if (!jid) continue;
            if (isPnUser(jid) || isHostedPnUser(jid)) phoneNumber ||= jid;
            else if (isLidUser(jid) || isHostedLidUser(jid)) lid ||= jid;
            if (phoneNumber && lid) break;
        }

        if (phoneNumber && !lid) {
            const mapped = await signalRepository.lidMapping.getLIDForPN(phoneNumber);
            if (mapped) lid = jidNormalizedUser(mapped);
        } else if (lid && !phoneNumber) {
            const mapped = await signalRepository.lidMapping.getPNForLID(lid);
            if (mapped) phoneNumber = jidNormalizedUser(mapped);
        }

        const decoded = jidDecode(normalizedTarget);
        if (!decoded || (!isPnUser(normalizedTarget) && !isHostedPnUser(normalizedTarget) && !isLidUser(normalizedTarget) && !isHostedLidUser(normalizedTarget))) {
            throw new Rift('INVALID_JID', `resolveIdentity needs a phone number or LID user jid, got ${target}`, { operation: 'resolveIdentity', field: 'id' });
        }
        const phoneDigits = phoneNumber ? jidDecode(phoneNumber)?.user : undefined;
        if (!username && key) {
            const messageAliases = [key.participant, key.participantAlt, key.remoteJid, key.remoteJidAlt, phoneNumber, lid]
                .map(normalizeCandidate).filter(Boolean);
            if (messageAliases.includes(normalizedTarget)) {
                username = cleanUsername(key.participantUsername || key.remoteJidUsername);
            }
        }
        const addressingMode = source?.key?.addressingMode || context?.key?.addressingMode;
        const mentionJid = addressingMode === 'lid'
            ? lid || normalizedTarget
            : addressingMode === 'pn'
                ? phoneNumber || normalizedTarget
                : normalizedTarget;
        const authorJids = [key?.participantAlt, key?.participant, key?.remoteJidAlt, key?.remoteJid]
            .map(normalizeCandidate).filter(Boolean);
        const isMessageAuthor = sourceKind === 'message-author' || authorJids.includes(normalizedTarget);
        return {
            id: normalizedTarget,
            jid: normalizedTarget,
            phoneNumber,
            number: phoneDigits,
            lid,
            username,
            mention: phoneDigits ? `@${phoneDigits}` : undefined,
            mentionJid,
            addressingMode,
            name: contact?.name || (isMessageAuthor ? source?.pushName : undefined),
            notify: contact?.notify,
            verifiedName: contact?.verifiedName,
            imgUrl: contact?.imgUrl,
            status: contact?.status,
            source: sourceKind || 'input',
            resolved: Boolean(phoneNumber || lid)
        };
    };

    /** Backward-compatible LID/PN pair resolver. */
    const findUserId = async (input, context) => {
        const identity = await resolveIdentity(input, context);
        return { phoneNumber: identity.phoneNumber, lid: identity.lid };
    };
    const updateProfileName = async (name) => {
        if (typeof name !== 'string' || !name.trim()) {
            throw new Rift('INVALID_ARGUMENT', 'updateProfileName: name must be a non-empty string', { operation: 'updateProfileName', field: 'name' });
        }
        await chatModify({ pushNameSetting: name }, '');
    };
    const fetchBlocklist = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'get'
            }
        });
        const listNode = getBinaryNodeChild(result, 'list');
        return getBinaryNodeChildren(listNode, 'item').map(n => n.attrs.jid);
    };
    const updateBlockStatus = async (jid, action) => {
        if (action !== 'block' && action !== 'unblock') {
            throw new Rift('INVALID_ARGUMENT', `updateBlockStatus: action must be 'block' or 'unblock', got ${String(action)}`, { operation: 'updateBlockStatus', field: 'action' });
        }
        assertJid('updateBlockStatus', jid);
        const normalizedJid = jidNormalizedUser(jid);
        let lid;
        let pn_jid;
        if (isLidUser(normalizedJid) || isHostedLidUser(normalizedJid)) {
            lid = normalizedJid;
            if (action === 'block') {
                const pn = await signalRepository.lidMapping.getPNForLID(normalizedJid);
                if (!pn) {
                    throw new Rift('INVALID_ARGUMENT', `Unable to resolve PN JID for LID: ${jid}`, { operation: 'updateBlockStatus' });
                }
                pn_jid = jidNormalizedUser(pn);
            }
        }
        else if (isPnUser(normalizedJid) || isHostedPnUser(normalizedJid)) {
            const mapped = await signalRepository.lidMapping.getLIDForPN(normalizedJid);
            if (!mapped) {
                throw new Rift('INVALID_ARGUMENT', `Unable to resolve LID for PN JID: ${jid}`, { operation: 'updateBlockStatus' });
            }
            lid = mapped;
            if (action === 'block') {
                pn_jid = jidNormalizedUser(normalizedJid);
            }
        }
        else {
            throw new Rift('INVALID_JID', `Invalid jid: ${jid}`, { operation: 'updateBlockStatus' });
        }
        const itemAttrs = {
            action,
            jid: lid
        };
        if (action === 'block') {
            if (!pn_jid) {
                throw new Rift('INVALID_ARGUMENT', `pn_jid required for block: ${jid}`, { operation: 'updateBlockStatus' });
            }
            itemAttrs.pn_jid = pn_jid;
        }
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'item',
                    attrs: itemAttrs
                }
            ]
        });
    };
    /** A business account's profile, or undefined for an account that is not a business. */
    const getBusinessProfile = async (jid) => {
        assertJid('getBusinessProfile', jid);
        const results = await query({
            tag: 'iq',
            attrs: {
                to: 's.whatsapp.net',
                xmlns: 'w:biz',
                type: 'get'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: { v: '244' },
                    content: [
                        {
                            tag: 'profile',
                            attrs: { jid }
                        }
                    ]
                }
            ]
        });
        const profileNode = getBinaryNodeChild(results, 'business_profile');
        const profiles = getBinaryNodeChild(profileNode, 'profile');
        if (profiles) {
            const address = getBinaryNodeChild(profiles, 'address');
            const description = getBinaryNodeChild(profiles, 'description');
            const website = getBinaryNodeChild(profiles, 'website');
            const email = getBinaryNodeChild(profiles, 'email');
            const category = getBinaryNodeChild(getBinaryNodeChild(profiles, 'categories'), 'category');
            const businessHours = getBinaryNodeChild(profiles, 'business_hours');
            const businessHoursConfig = businessHours
                ? getBinaryNodeChildren(businessHours, 'business_hours_config')
                : undefined;
            const websiteStr = website?.content?.toString();
            return {
                wid: profiles.attrs?.jid,
                address: address?.content?.toString(),
                description: description?.content?.toString() || '',
                website: websiteStr ? [websiteStr] : [],
                email: email?.content?.toString(),
                category: category?.content?.toString(),
                business_hours: {
                    timezone: businessHours?.attrs?.timezone,
                    business_config: businessHoursConfig?.map(({ attrs }) => attrs)
                }
            };
        }
    };
    const cleanDirtyBits = async (type, fromTimestamp) => {
        logger.info({ fromTimestamp }, 'clean dirty bits ' + type);
        await sendNode({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'urn:xmpp:whatsapp:dirty',
                id: generateMessageTag()
            },
            content: [
                {
                    tag: 'clean',
                    attrs: {
                        type,
                        ...(fromTimestamp ? { timestamp: fromTimestamp.toString() } : null)
                    }
                }
            ]
        });
    };
    const newAppStateChunkHandler = (isInitialSync) => {
        return {
            onMutation(mutation) {
                processSyncAction(mutation, ev, authState.creds.me, isInitialSync ? { accountSettings: authState.creds.accountSettings } : undefined, logger);
            }
        };
    };
    const appStateQuery = async (collection) => {
        const reply = await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, xmlns: 'w:sync:app:state', type: 'set' },
            content: [{ tag: 'sync', attrs: {}, content: [collection] }]
        });
        const response = getBinaryNodeChild(getBinaryNodeChild(reply, 'sync'), 'collection');
        if (response?.attrs.type === 'error') {
            assertNodeErrorFree(response);
            throw new Rift('APP_STATE_SYNC_FAILED', 'app-state collection request failed', { operation: 'resyncAppState' });
        }
        return reply;
    };
    const readAppState = async (name) => {
        const { [name]: state } = await authState.keys.get('app-state-sync-version', [name]);
        return state ? ensureLTHashStateVersion(state) : newLTHashState();
    };
    const saveAppState = async (name, state) => {
        await authState.keys.set({ 'app-state-sync-version': { [name]: state } });
    };
    const isAppStateConnectionActive = (connection) => connection === appStateConnection && ws.isOpen;
    // Hold the collection lock across sync and commit. A reconnect invalidates unfinished pages.
    const syncAppStateCollection = async (name, isInitialSync, connection) => {
        let state = await readAppState(name);
        const initialVersion = state.version;
        const mutations = Object.create(null);
        let attempts = 0;
        try {
            while (isAppStateConnectionActive(connection)) {
                try {
                    const reply = await appStateQuery({
                        tag: 'collection',
                        attrs: {
                            name,
                            version: String(state.version),
                            return_snapshot: String(attempts > 0 || !state.version)
                        }
                    });
                    const { [name]: page } = await extractSyncdPatches(reply, config.options, getMediaHost());
                    if (!page)
                        throw new Rift('APP_STATE_SYNC_FAILED', 'missing app-state collection in query response', { operation: 'resyncAppState' });
                    const next = await applyAppStatePage(name, page, state, ids => Promise.resolve(authState.keys.get('app-state-sync-key', ids)), config.options, getMediaHost(), appStateMacVerification, initialVersion);
                    if (!isAppStateConnectionActive(connection))
                        return undefined;
                    if (page.hasMorePatches && next.state.version <= state.version) {
                        throw new Rift('APP_STATE_SYNC_FAILED', 'app-state pagination did not advance', { operation: 'resyncAppState' });
                    }
                    if (page.snapshot || page.patches.length) {
                        await saveAppState(name, next.state);
                        state = next.state;
                        Object.assign(mutations, next.mutations);
                    }
                    attempts = 0;
                    if (!page.hasMorePatches) {
                        blockedCollections.delete(name);
                        return state;
                    }
                }
                catch (err) {
                    if (!isAppStateConnectionActive(connection))
                        return undefined;
                    attempts += 1;
                    logger.warn({ err, name, attempts, version: state.version }, 'app-state page failed');
                    if (!isAppStateSyncIrrecoverable(err, attempts))
                        continue;
                    if (isMissingKeyError(err))
                        blockedCollections.add(name);
                    return undefined;
                }
            }
        }
        finally {
            const { onMutation } = newAppStateChunkHandler(isInitialSync);
            for (const mutation of Object.values(mutations))
                onMutation(mutation);
        }
    };
    const resyncAppState = ev.createBufferedFunction(async (collections, isInitialSync) => {
        const connection = appStateConnection;
        for (const name of new Set(collections)) {
            if (!isAppStateConnectionActive(connection))
                return;
            await appStatePatchMutex.mutex(name, () => syncAppStateCollection(name, isInitialSync, connection));
        }
    });
    /**
     * fetch the profile picture of a user/group
     * type = "preview" for a low res picture
     * type = "image for the high res picture"
     */
    const profilePictureUrl = async (jid, type = 'preview', timeoutMs) => {
        assertJid('profilePictureUrl', jid);
        if (type !== 'preview' && type !== 'image') {
            throw new Rift('INVALID_ARGUMENT', `profilePictureUrl: type must be 'preview' or 'image', got ${String(type)}`, { operation: 'profilePictureUrl', field: 'type' });
        }
        // WA Web only includes tctoken for user JIDs (not groups/newsletters)
        // and never for own profile pic (Chat model for self has no tcToken).
        // Including tctoken for own JID causes the server to never respond.
        const normalizedJid = jidNormalizedUser(jid);
        const isUserJid = isPnUser(normalizedJid) || isLidUser(normalizedJid);
        const me = authState.creds.me;
        const isSelf = me && (normalizedJid === jidNormalizedUser(me.id) || (me.lid && normalizedJid === jidNormalizedUser(me.lid)));
        let tcTokenContent;
        if (serverProps.profilePicPrivacyToken && isUserJid && !isSelf) {
            tcTokenContent = await buildTcTokenFromJid({
                authState,
                jid: normalizedJid,
                getLIDForPN
            });
        }
        jid = jidNormalizedUser(jid);
        const result = await query({
            tag: 'iq',
            attrs: {
                target: jid,
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'w:profile:picture'
            },
            content: buildProfilePictureQueryContent(type, tcTokenContent)
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'picture');
        return child?.attrs?.url;
    };
    /** A call link for an audio or video call; `event.startTime` (seconds) schedules it. Returns the link token. */
    const createCallLink = async (type, event, timeoutMs) => {
        if (type !== 'audio' && type !== 'video') {
            throw new Rift('INVALID_ARGUMENT', `createCallLink: type must be 'audio' or 'video', got ${String(type)}`, { operation: 'createCallLink', field: 'type' });
        }
        if (event !== undefined && !Number.isFinite(Number(event?.startTime))) {
            throw new Rift('INVALID_ARGUMENT', 'createCallLink: event must be { startTime } in seconds', { operation: 'createCallLink', field: 'event' });
        }
        const result = await query({
            tag: 'call',
            attrs: {
                id: generateMessageTag(),
                to: '@call'
            },
            content: [
                {
                    tag: 'link_create',
                    attrs: { media: type },
                    content: event ? [{ tag: 'event', attrs: { start_time: String(event.startTime) } }] : undefined
                }
            ]
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'link_create');
        return child?.attrs?.token;
    };
    /**
     * 'available' or 'unavailable' sets the account's own presence; 'composing', 'recording' and
     * 'paused' show a chat state in `toJid`.
     */
    const sendPresenceUpdate = async (type, toJid) => {
        const me = authState.creds.me;
        // Baileys-Neo (NABIL): explicit errors instead of a TypeError deep inside jidDecode
        if (!PRESENCE_TYPES.has(type)) {
            throw new Rift('INVALID_ARGUMENT', `Unknown presence type: ${type}`, { operation: 'sendPresenceUpdate' });
        }
        if (!me?.id) {
            throw new Rift('NOT_AUTHENTICATED', 'Not authenticated', { operation: 'sendPresenceUpdate' });
        }
        if (type !== 'available' && type !== 'unavailable' && !jidDecode(toJid)) {
            throw new Rift('INVALID_ARGUMENT', `sendPresenceUpdate('${type}') needs the chat jid`, { operation: 'sendPresenceUpdate' });
        }
        const isAvailableType = type === 'available';
        if (isAvailableType || type === 'unavailable') {
            if (!me.name) {
                logger.warn('no name present, ignoring presence update request...');
                return;
            }
            ev.emit('connection.update', { isOnline: isAvailableType });
            if (isAvailableType) {
                void sendUnifiedSession();
            }
            await sendNode({
                tag: 'presence',
                attrs: {
                    name: me.name.replace(/@/g, ''),
                    type
                }
            });
        }
        else {
            const { server } = jidDecode(toJid);
            const isLid = server === 'lid';
            await sendNode({
                tag: 'chatstate',
                attrs: {
                    from: isLid ? me.lid : me.id,
                    to: toJid
                },
                content: [
                    {
                        tag: type === 'recording' ? 'composing' : type,
                        attrs: type === 'recording' ? { media: 'audio' } : {}
                    }
                ]
            });
        }
    };
    /**
     * @param toJid the jid to subscribe to
     * @param tcToken token for subscription, use if present
     */
    const presenceSubscribe = async (toJid) => {
        if (!jidDecode(toJid)) {
            throw new Rift('INVALID_ARGUMENT', 'presenceSubscribe needs a jid', { operation: 'presenceSubscribe', field: 'jid' });
        }
        // Only include tctoken for user JIDs — groups/newsletters don't use tctokens
        const normalizedToJid = jidNormalizedUser(toJid);
        const isUserJid = isPnUser(normalizedToJid) || isLidUser(normalizedToJid);
        const tcTokenContent = isUserJid
            ? await buildTcTokenFromJid({ authState, jid: normalizedToJid, getLIDForPN })
            : undefined;
        return sendNode({
            tag: 'presence',
            attrs: {
                to: toJid,
                id: generateMessageTag(),
                type: 'subscribe'
            },
            content: tcTokenContent
        });
    };
    const handlePresenceUpdate = ({ tag, attrs, content }) => {
        let presence;
        const jid = attrs.from;
        const participant = attrs.participant || attrs.from;
        if (shouldIgnoreJid(jid) && jid !== S_WHATSAPP_NET) {
            return;
        }
        if (tag === 'presence') {
            presence = {
                lastKnownPresence: attrs.type === 'unavailable' ? 'unavailable' : 'available',
                lastSeen: attrs.last && attrs.last !== 'deny' ? +attrs.last : undefined,
                groupOnlineCount: attrs.count ? +attrs.count : undefined
            };
        }
        else if (Array.isArray(content) && content[0]) {
            const [firstChild] = content;
            let type = firstChild.tag;
            if (type === 'paused') {
                type = 'available';
            }
            if (firstChild.attrs?.media === 'audio') {
                type = 'recording';
            }
            presence = { lastKnownPresence: type };
        }
        else {
            logger.error({ tag, attrs, content }, 'recv invalid presence node');
        }
        if (presence) {
            ev.emit('presence.update', { id: jid, presences: { [participant]: presence } });
        }
    };
    const appPatch = ev.createBufferedFunction(async (patchCreate) => {
        const { type: name, index, syncAction, apiVersion } = patchCreate;
        const myAppStateKeyId = authState.creds.myAppStateKeyId;
        if (!myAppStateKeyId) {
            throw new Rift('APP_STATE_KEY_MISSING', 'App state key not present!', { operation: 'appPatch' });
        }
        const connection = appStateConnection;
        const assertConnection = () => {
            if (!isAppStateConnectionActive(connection)) {
                throw new Rift('CONNECTION_CLOSED', 'Connection Closed', { operation: 'appPatch' });
            }
        };
        await appStatePatchMutex.mutex(name, async () => {
            const initial = await syncAppStateCollection(name, false, connection);
            assertConnection();
            if (!initial)
                throw new Rift('CONFLICT', 'app-state collection is not synchronized', { operation: 'appPatch' });
            const { patch, state } = await encodeSyncdPatch(patchCreate, myAppStateKeyId, initial, getAppStateSyncKey);
            assertConnection();
            await appStateQuery({
                tag: 'collection',
                attrs: { name, version: String(initial.version), return_snapshot: 'false' },
                content: [{ tag: 'patch', attrs: {}, content: proto.SyncdPatch.encode(patch).finish() }]
            });
            await saveAppState(name, state);
            if (config.emitOwnEvents) {
                const { onMutation } = newAppStateChunkHandler(false);
                onMutation({
                    index,
                    syncAction: proto.SyncActionData.fromObject({
                        index: Buffer.from(JSON.stringify(index)),
                        value: syncAction,
                        version: apiVersion
                    })
                });
            }
        });
    });
    /** fetch AB props */
    const fetchProps = async () => {
        const resultNode = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                xmlns: 'abt',
                type: 'get'
            },
            content: [
                {
                    tag: 'props',
                    attrs: {
                        protocol: '1',
                        ...(authState?.creds?.lastPropHash ? { hash: authState.creds.lastPropHash } : {})
                    }
                }
            ]
        });
        const propsNode = getBinaryNodeChild(resultNode, 'props');
        let props = {};
        if (propsNode) {
            if (propsNode.attrs?.hash) {
                // on some clients, the hash is returning as undefined
                authState.creds.lastPropHash = propsNode?.attrs?.hash;
                ev.emit('creds.update', authState.creds);
            }
            props = reduceBinaryNodeToDictionary(propsNode, 'prop');
        }
        // Extract protocol-relevant AB props (only the ones we need)
        const privacyTokenProp = props['10518'] ?? props['privacy_token_sending_on_all_1_on_1_messages'];
        if (privacyTokenProp !== undefined) {
            serverProps.privacyTokenOn1to1 = privacyTokenProp === 'true' || privacyTokenProp === '1';
        }
        const profilePicProp = props['9666'] ?? props['profile_scraping_privacy_token_in_photo_iq'];
        if (profilePicProp !== undefined) {
            serverProps.profilePicPrivacyToken = profilePicProp === 'true' || profilePicProp === '1';
        }
        const lidIssueProp = props['14303'] ?? props['lid_trusted_token_issue_to_lid'];
        if (lidIssueProp !== undefined) {
            serverProps.lidTrustedTokenIssueToLid = lidIssueProp === 'true' || lidIssueProp === '1';
        }
        logger.debug({ serverProps }, 'fetched props');
        return props;
    };
    /**
     * modify a chat -- mark unread, read etc.
     * lastMessages must be sorted in reverse chronologically
     * requires the last messages till the last message received; required for archive & unread
     */
    // Baileys-Neo (NABIL): async, so an unsupported modification rejects instead of throwing synchronously
    const chatModify = async (mod, jid) => {
        const patch = chatModificationToAppPatch(mod, jid);
        return appPatch(patch);
    };
    /**
     * Enable/Disable link preview privacy, not related to baileys link preview generation
     */
    const updateDisableLinkPreviewsPrivacy = async (isPreviewsDisabled) => {
        return chatModify({
            disableLinkPreviews: { isPreviewsDisabled }
        }, '');
    };
    /**
     * Star or Unstar a message
     */
    const star = async (jid, messages, star) => {
        if (!Array.isArray(messages) || messages.length === 0) {
            throw new Rift('INVALID_ARGUMENT', 'star: messages must be a non-empty array of { id, fromMe }', { operation: 'star', field: 'messages' });
        }
        // Baileys-Neo (NABIL): one patch per message; only the first message used to be starred
        for (const message of messages) {
            await chatModify({ star: { messages: [message], star } }, jid);
        }
    };
    /**
     * Add or Edit Contact
     */
    const addOrEditContact = async (jid, contact) => {
        return chatModify({
            contact
        }, jid);
    };
    /**
     * Remove Contact
     */
    const removeContact = async (jid) => {
        return chatModify({
            contact: null
        }, jid);
    };
    /**
     * Adds label
     */
    const addLabel = async (jid, labels) => {
        if (!labels?.id) {
            throw new Rift('INVALID_ARGUMENT', 'addLabel: the label needs an id', { operation: 'addLabel' });
        }
        return chatModify({
            addLabel: {
                ...labels
            }
        }, jid);
    };
    /**
     * Adds label for the chats
     */
    const addChatLabel = async (jid, labelId) => {
        return chatModify({
            addChatLabel: {
                labelId
            }
        }, jid);
    };
    /**
     * Removes label for the chat
     */
    const removeChatLabel = async (jid, labelId) => {
        return chatModify({
            removeChatLabel: {
                labelId
            }
        }, jid);
    };
    /**
     * Adds label for the message
     */
    const addMessageLabel = async (jid, messageId, labelId) => {
        return chatModify({
            addMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };
    /**
     * Removes label for the message
     */
    const removeMessageLabel = async (jid, messageId, labelId) => {
        return chatModify({
            removeMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };
    /**
     * Add or Edit Quick Reply
     */
    const addOrEditQuickReply = async (quickReply) => {
        return chatModify({
            quickReply
        }, '');
    };
    /**
     * Remove Quick Reply
     */
    const removeQuickReply = async (timestamp) => {
        if (timestamp === undefined || timestamp === null || timestamp === '') {
            throw new Rift('INVALID_ARGUMENT', 'removeQuickReply: the timestamp of the quick reply is required', { operation: 'removeQuickReply' });
        }
        return chatModify({
            quickReply: { timestamp: String(timestamp), deleted: true }
        }, '');
    };
    /**
     * queries need to be fired on connection open
     * help ensure parity with WA Web
     * */
    const executeInitQueries = async () => {
        await Promise.all([fetchProps(), fetchBlocklist(), fetchPrivacySettings()]);
    };
    const upsertMessage = ev.createBufferedFunction(async (msg, type) => {
        ev.emit('messages.upsert', { messages: [msg], type });
        if (!!msg.pushName) {
            let jid = msg.key.fromMe ? authState.creds.me.id : msg.key.participant || msg.key.remoteJid;
            jid = jidNormalizedUser(jid);
            if (!msg.key.fromMe) {
                ev.emit('contacts.update', [{ id: jid, notify: msg.pushName, verifiedName: msg.verifiedBizName }]);
            }
            // update our pushname too
            if (msg.key.fromMe && msg.pushName && authState.creds.me?.name !== msg.pushName) {
                ev.emit('creds.update', { me: { ...authState.creds.me, name: msg.pushName } });
            }
        }
        const historyMsg = getHistoryMsg(msg.message);
        const shouldProcessHistoryMsg = historyMsg
            ? shouldSyncHistoryMessage(historyMsg) &&
                PROCESSABLE_HISTORY_TYPES.includes(historyMsg.syncType)
            : false;
        if (historyMsg && shouldProcessHistoryMsg) {
            const syncType = historyMsg.syncType;
            // INITIAL_BOOTSTRAP — fire immediately, no progress check (same as WA Web K function)
            if (syncType === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP &&
                !historySyncStatus.initialBootstrapComplete) {
                historySyncStatus.initialBootstrapComplete = true;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            // RECENT with progress === 100 — explicit completion
            if (syncType === proto.HistorySync.HistorySyncType.RECENT &&
                historyMsg.progress === 100 &&
                !historySyncStatus.recentSyncComplete) {
                historySyncStatus.recentSyncComplete = true;
                clearTimeout(historySyncPausedTimeout);
                historySyncPausedTimeout = undefined;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            // Reset 120s paused timeout on any RECENT chunk (like WA Web's handleChunkProgress)
            if (syncType === proto.HistorySync.HistorySyncType.RECENT && !historySyncStatus.recentSyncComplete) {
                clearTimeout(historySyncPausedTimeout);
                historySyncPausedTimeout = setTimeout(() => {
                    if (!historySyncStatus.recentSyncComplete) {
                        historySyncStatus.recentSyncComplete = true;
                        ev.emit('messaging-history.status', {
                            syncType: proto.HistorySync.HistorySyncType.RECENT,
                            status: 'paused',
                            explicit: false
                        });
                    }
                    historySyncPausedTimeout = undefined;
                }, HISTORY_SYNC_PAUSED_TIMEOUT_MS);
            }
        }
        // State machine: decide on sync and flush
        if (historyMsg && syncState === SyncState.AwaitingInitialSync) {
            if (awaitingSyncTimeout) {
                clearTimeout(awaitingSyncTimeout);
                awaitingSyncTimeout = undefined;
            }
            if (shouldProcessHistoryMsg) {
                syncState = SyncState.Syncing;
                logger.info('Transitioned to Syncing state');
                // Let doAppStateSync handle the final flush after it's done
            }
            else {
                syncState = SyncState.Online;
                logger.info('History sync skipped, transitioning to Online state and flushing buffer');
                ev.flush();
            }
        }
        const doAppStateSync = async () => {
            if (syncState === SyncState.Syncing) {
                // All collections will be synced, so clear any blocked ones
                blockedCollections.clear();
                logger.info('Doing app state sync');
                const connection = appStateConnection;
                await resyncAppState(ALL_WA_PATCH_NAMES, true);
                if (!isAppStateConnectionActive(connection))
                    return;
                // Sync is complete, go online and flush everything
                syncState = SyncState.Online;
                logger.info('App state sync complete, transitioning to Online state and flushing buffer');
                ev.flush();
                const accountSyncCounter = (authState.creds.accountSyncCounter || 0) + 1;
                ev.emit('creds.update', { accountSyncCounter });
            }
        };
        await Promise.all([
            (async () => {
                if (shouldProcessHistoryMsg) {
                    await doAppStateSync();
                }
            })(),
            processMessage(msg, {
                signalRepository,
                shouldProcessHistoryMsg,
                placeholderResendCache,
                processedMessageCache,
                ev,
                creds: authState.creds,
                keyStore: authState.keys,
                logger,
                options: config.options,
                getMessage,
                // Stage 11: thread the per-socket media-CDN host into
                // history-sync downloads inside processMessage.
                getMediaHost,
                upsertType: type
            })
        ]);
        // If the app state key arrives and we are waiting to sync, trigger the sync now.
        if (msg.message?.protocolMessage?.appStateSyncKeyShare && syncState === SyncState.Syncing) {
            logger.info('App state sync key arrived, triggering app state sync');
            await doAppStateSync();
        }
    });
    ws.on('CB:presence', handlePresenceUpdate);
    ws.on('CB:chatstate', handlePresenceUpdate);
    ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        const type = attrs.type;
        switch (type) {
            case 'account_sync':
                if (attrs.timestamp) {
                    let { lastAccountSyncTimestamp } = authState.creds;
                    if (lastAccountSyncTimestamp) {
                        await cleanDirtyBits('account_sync', lastAccountSyncTimestamp);
                    }
                    lastAccountSyncTimestamp = +attrs.timestamp;
                    ev.emit('creds.update', { lastAccountSyncTimestamp });
                }
                break;
            case 'groups':
                // handled in groups.ts
                break;
            default:
                logger.info({ node }, 'received unknown sync');
                break;
        }
    });
    ev.on('connection.update', ({ connection, receivedPendingNotifications }) => {
        if (connection === 'close') {
            blockedCollections.clear();
            clearTimeout(historySyncPausedTimeout);
            historySyncPausedTimeout = undefined;
        }
        if (connection === 'open') {
            if (fireInitQueries) {
                executeInitQueries().catch(error => onUnexpectedError(error, 'init queries'));
            }
            sendPresenceUpdate(markOnlineOnConnect ? 'available' : 'unavailable').catch(error => onUnexpectedError(error, 'presence update requests'));
        }
        if (!receivedPendingNotifications || syncState !== SyncState.Connecting) {
            return;
        }
        historySyncStatus.initialBootstrapComplete = false;
        historySyncStatus.recentSyncComplete = false;
        clearTimeout(historySyncPausedTimeout);
        historySyncPausedTimeout = undefined;
        syncState = SyncState.AwaitingInitialSync;
        logger.info('Connection is now AwaitingInitialSync, buffering events');
        ev.buffer();
        const willSyncHistory = shouldSyncHistoryMessage(proto.Message.HistorySyncNotification.create({
            syncType: proto.HistorySync.HistorySyncType.RECENT
        }));
        if (!willSyncHistory) {
            logger.info('History sync is disabled by config, not waiting for notification. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        // On reconnection (accountSyncCounter > 0), the server does not push
        // history sync notifications — the device already has its data.
        // Skip the 20s wait and go online immediately.
        if (authState.creds.accountSyncCounter > 0) {
            logger.info('Reconnection with existing sync data, skipping history sync wait. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        logger.info('First connection, awaiting history sync notification with a 20s timeout.');
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
        }
        awaitingSyncTimeout = setTimeout(() => {
            if (syncState === SyncState.AwaitingInitialSync) {
                logger.warn('Timeout in AwaitingInitialSync, forcing state to Online and flushing buffer');
                syncState = SyncState.Online;
                ev.flush();
                // Increment so subsequent reconnections skip the 20s wait.
                // Late-arriving history is still processed via processMessage
                // regardless of the state machine phase.
                const accountSyncCounter = (authState.creds.accountSyncCounter || 0) + 1;
                ev.emit('creds.update', { accountSyncCounter });
            }
        }, 20000);
    });
    // When an app state sync key arrives (myAppStateKeyId is set) and there are
    // collections blocked on a missing key, trigger a re-sync for just those collections.
    // This mirrors WA Web's Blocked → retry-on-key-arrival behavior.
    ev.on('creds.update', ({ myAppStateKeyId }) => {
        if (!myAppStateKeyId || blockedCollections.size === 0) {
            return;
        }
        // If we're in the middle of a full sync, doAppStateSync handles all collections
        if (syncState === SyncState.Syncing) {
            blockedCollections.clear();
            return;
        }
        const collections = [...blockedCollections];
        blockedCollections.clear();
        logger.info({ collections }, 'app state sync key arrived, re-syncing blocked collections');
        resyncAppState(collections, false).catch(error => onUnexpectedError(error, 'blocked collections resync'));
    });
    ev.on('lid-mapping.update', async ({ lid, pn }) => {
        try {
            await signalRepository.lidMapping.storeLIDPNMappings([{ lid, pn }]);
        }
        catch (error) {
            logger.warn({ lid, pn, error }, 'Failed to store LID-PN mapping');
        }
    });
    registerConnectionEndHandler(() => {
        appStateConnection += 1;
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
            awaitingSyncTimeout = undefined;
        }
        syncState = SyncState.Connecting;
        privacySettings = undefined;
    });
    registerSocketEndHandler(() => {
        if (!config.placeholderResendCache && placeholderResendCache.close) {
            placeholderResendCache.close();
        }
        // `processedMessageCache` is always owned by this socket (we
        // construct it locally; no config override accepts it), so close
        // its NodeCache timers on teardown to avoid a leak across
        // disconnect / reconnect cycles. Without this, every reconnect
        // would allocate a new NodeCache with its own `setInterval`-based
        // TTL sweeper and the old one would keep running forever.
        if (processedMessageCache.close) {
            processedMessageCache.close();
        }
    });
    return {
        ...sock,
        serverProps,
        createCallLink,
        getBotListV2,
        messageMutex,
        receiptMutex,
        appStatePatchMutex,
        notificationMutex,
        fetchPrivacySettings,
        upsertMessage,
        appPatch,
        sendPresenceUpdate,
        presenceSubscribe,
        profilePictureUrl,
        fetchBlocklist,
        fetchStatus,
        fetchDisappearingDuration,
        updateProfilePicture,
        removeProfilePicture,
        updateProfileStatus,
        updateProfileName,
        identity: resolveIdentity,
        resolveIdentity,
        findUserId,
        updateBlockStatus,
        updateDisableLinkPreviewsPrivacy,
        updateCallPrivacy,
        updateMessagesPrivacy,
        updateLastSeenPrivacy,
        updateOnlinePrivacy,
        updateProfilePicturePrivacy,
        updateStatusPrivacy,
        updateReadReceiptsPrivacy,
        updateGroupsAddPrivacy,
        updateDefaultDisappearingMode,
        getBusinessProfile,
        resyncAppState,
        chatModify,
        cleanDirtyBits,
        addOrEditContact,
        removeContact,
        placeholderResendCache,
        addLabel,
        addChatLabel,
        removeChatLabel,
        addMessageLabel,
        removeMessageLabel,
        star,
        addOrEditQuickReply,
        removeQuickReply
    };
};
