// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Group Status + Channel Status — production-grade status posting for groups and newsletters.
// Adapted from toxic-baileys protocol behaviour, rewritten for Neo (Rift, events, typed returns).

import crypto from 'crypto';
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { encodeWAMessage, generateMessageIDV2, generateWAMessageContent, generateWAMessageFromContent } from '../Utils/index.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { getBinaryNodeChild, isJidGroup, isJidNewsletter, jidNormalizedUser } from '../WABinary/index.js';
import { makeIOSCompatSocket } from './ios-compat.js';

// ---------------------------------------------------------------------------
// Protocol constants (aligned with WhatsApp Web / toxic-baileys)
// ---------------------------------------------------------------------------

/** @enum {number} */
export const StatusSourceType = Object.freeze({
    IMAGE: 0,
    VIDEO: 1,
    AUDIO: 3,
    TEXT: 4,
});

/** StatusAttribution.Type values used by the official client. */
export const StatusAttributionType = Object.freeze({
    GROUP_STATUS: 1,
    MUSIC: 2,
});

/** MediaKeyDomain for E2EE status media. */
export const MediaKeyDomainE2EE = 1;

const MEDIA_KEYS = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const asBuffer = (value) => {
    if (!value) return undefined;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === 'string') return Buffer.from(value, 'base64');
    return undefined;
};

const assertGroupJid = (op, jid) => {
    if (typeof jid !== 'string' || !isJidGroup(jid)) {
        throw new Rift('INVALID_JID', `${op}: jid must be a group (@g.us)`, { operation: op, field: 'jid', jid });
    }
};

const assertNewsletterJid = (op, jid) => {
    if (typeof jid !== 'string' || !isJidNewsletter(jid)) {
        throw new Rift('INVALID_JID', `${op}: jid must be a newsletter/channel (@newsletter)`, { operation: op, field: 'jid', jid });
    }
};

const detectStatusSourceType = (inner) => {
    if (inner.imageMessage) return StatusSourceType.IMAGE;
    if (inner.videoMessage) return StatusSourceType.VIDEO;
    if (inner.audioMessage) return StatusSourceType.AUDIO;
    if (inner.extendedTextMessage || inner.conversation) return StatusSourceType.TEXT;
    return StatusSourceType.TEXT;
};

/**
 * Attach full group-status contextInfo to every media payload in `inner`.
 * Goes beyond toxic: also marks text statuses and always sets posterStatusId.
 */
const applyGroupStatusContext = (inner, { authorJid, sourceType, extraAttributions = [] }) => {
    const messageSecret = crypto.randomBytes(32);
    const posterStatusId = crypto.randomBytes(32).toString('base64');

    const baseContext = {
        mentionedJid: [],
        groupMentions: [],
        statusAttributions: [
            ...(authorJid
                ? [
                      {
                          type: StatusAttributionType.GROUP_STATUS,
                          groupStatus: { authorJid },
                      },
                  ]
                : []),
            ...extraAttributions,
        ],
        featureEligibilities: { canReceiveMultiReact: true },
        pairedMediaType: 0,
        statusSourceType: sourceType,
        isGroupStatus: true,
        posterStatusId,
    };

    for (const key of MEDIA_KEYS) {
        const media = inner[key];
        if (!media) continue;
        const mediaKeyBytes = asBuffer(media.mediaKey);
        media.contextInfo = {
            ...(media.contextInfo || {}),
            ...baseContext,
            ...(mediaKeyBytes
                ? {
                      mediaDomainInfo: {
                          mediaKeyDomain: MediaKeyDomainE2EE,
                          e2EeMediaKey: mediaKeyBytes,
                      },
                  }
                : {}),
        };
    }

    // Text statuses need isGroupStatus too (toxic only patched media).
    const textKey = inner.extendedTextMessage ? 'extendedTextMessage' : inner.conversation ? 'conversation' : null;
    if (textKey && textKey !== 'conversation') {
        const text = inner[textKey];
        text.contextInfo = {
            ...(text.contextInfo || {}),
            ...baseContext,
        };
    }

    return { inner, messageSecret, posterStatusId };
};

// ---------------------------------------------------------------------------
// Channel status decode (incoming)
// ---------------------------------------------------------------------------

/**
 * Decode a channel/newsletter status stanza into a structured object.
 * @param {import('../WABinary').BinaryNode} node
 * @returns {import('./group-status.js').ChannelStatus | undefined}
 */
export const decodeChannelStatus = (node) => {
    const from = node?.attrs?.from;
    if (!from || !String(from).endsWith('@newsletter')) return undefined;

    const plaintextNode = getBinaryNodeChild(node, 'plaintext');
    if (!plaintextNode?.content) return undefined;

    const contentBuf = typeof plaintextNode.content === 'string' ? Buffer.from(plaintextNode.content, 'binary') : Buffer.from(plaintextNode.content);

    let message;
    try {
        message = proto.Message.decode(contentBuf);
    } catch {
        return undefined;
    }

    const extendedText = message.extendedTextMessage;
    return {
        id: node.attrs.id || '',
        channelJid: from,
        type: node.attrs.type || 'text',
        serverId: node.attrs.server_id,
        messageTimestamp: +(node.attrs.t || 0),
        offline: !!node.attrs.offline,
        text: extendedText?.text || message.conversation || undefined,
        backgroundArgb: extendedText?.backgroundArgb ?? undefined,
        font: extendedText?.font ?? undefined,
        message,
    };
};

// ---------------------------------------------------------------------------
// Socket layer
// ---------------------------------------------------------------------------

/**
 * Baileys-Neo Group + Channel Status socket.
 * Sits above AI Groups so every WASocket gets status APIs.
 */
export const makeGroupStatusSocket = (config) => {
    const sock = makeIOSCompatSocket(config);
    const { ev, authState, signalRepository, sendNode, relayMessage, waUploadToServer, groupMetadata } = sock;
    const logger = config.logger;

    const mePn = () => jidNormalizedUser(authState.creds?.me?.id || '');
    const meLid = () => {
        const lid = authState.creds?.me?.lid;
        return lid ? jidNormalizedUser(lid) : undefined;
    };

    const buildDeps = () => ({
        relayMessage,
        waUploadToServer,
        userJid: mePn(),
        userLid: meLid(),
        getUrlInfo: config.generateHighQualityLinkPreview
            ? (text) =>
                  getUrlInfo(text, {
                      thumbnailWidth: config.linkPreviewImageThumbnailWidth,
                      fetchOpts: { timeout: 3000, ...(config.options || {}) },
                      uploadImage: config.uploadImage,
                      logger,
                  })
            : undefined,
    });

    /**
     * Post a group status (text, image, video, audio, sticker).
     * Full protocol: statusAttributions, mediaDomainInfo, posterStatusId, messageSecret.
     * @returns {Promise<import('../Types').WAMessage>}
     */
    const sendGroupStatus = async (jid, content, options = {}) => {
        assertGroupJid('sendGroupStatus', jid);
        if (!content || typeof content !== 'object') {
            throw new Rift('INVALID_ARGUMENT', 'sendGroupStatus: content is required', { operation: 'sendGroupStatus', field: 'content' });
        }

        const deps = buildDeps();
        const genOpts = {
            upload: deps.waUploadToServer,
            getUrlInfo: deps.getUrlInfo,
            backgroundColor: options.backgroundColor,
            font: options.font,
        };

        const inner = await generateWAMessageContent(content, genOpts);
        const sourceType = options.statusSourceType ?? detectStatusSourceType(inner);
        const authorJid = deps.userLid || deps.userJid;

        const { messageSecret, posterStatusId } = applyGroupStatusContext(inner, {
            authorJid,
            sourceType,
        });

        const wrapped = generateWAMessageFromContent(
            jid,
            {
                messageContextInfo: { messageSecret },
                groupStatusMessageV2: {
                    message: {
                        ...inner,
                        messageContextInfo: { messageSecret },
                    },
                },
            },
            { userJid: deps.userJid },
        );

        await relayMessage(jid, wrapped.message, { messageId: wrapped.key.id });

        ev.emit('group-status.sent', {
            jid,
            id: wrapped.key.id,
            posterStatusId,
            sourceType,
            hasMedia: MEDIA_KEYS.some((k) => !!inner[k]),
        });

        return wrapped;
    };

    /**
     * Post a group music status (video + embedded song metadata).
     * Official-app equivalent: player UI with title, artist and artwork.
     */
    const sendGroupMusicStatus = async (jid, content, options = {}) => {
        assertGroupJid('sendGroupMusicStatus', jid);
        if (!content?.video) {
            throw new Rift('INVALID_ARGUMENT', 'sendGroupMusicStatus: video is required', { operation: 'sendGroupMusicStatus', field: 'video' });
        }
        const music = content.music;
        if (!music || typeof music !== 'object') {
            throw new Rift('INVALID_ARGUMENT', 'sendGroupMusicStatus: music metadata is required', { operation: 'sendGroupMusicStatus', field: 'music' });
        }
        for (const field of ['songId', 'title', 'author']) {
            if (typeof music[field] !== 'string' || !music[field].trim()) {
                throw new Rift('INVALID_ARGUMENT', `sendGroupMusicStatus: music.${field} must be a non-empty string`, { operation: 'sendGroupMusicStatus', field: `music.${field}` });
            }
        }

        const deps = buildDeps();
        const videoContent = {
            video: content.video,
            ...(content.caption != null ? { caption: content.caption } : {}),
        };
        const inner = await generateWAMessageContent(videoContent, {
            upload: deps.waUploadToServer,
            getUrlInfo: deps.getUrlInfo,
            backgroundColor: options.backgroundColor,
            font: options.font,
        });

        const video = inner.videoMessage;
        if (!video) {
            throw new Rift('INVALID_ARGUMENT', 'sendGroupMusicStatus: content must produce a videoMessage', { operation: 'sendGroupMusicStatus', field: 'video' });
        }

        // Embedded music annotation (official client shape)
        video.annotations = [
            {
                embeddedContent: {
                    embeddedMusic: {
                        songId: music.songId,
                        author: music.author,
                        title: music.title,
                        artistAttribution: music.artistAttribution || '',
                        isExplicit: !!music.isExplicit,
                        musicSongStartTimeInMs: music.songStartTimeInMs || 0,
                        derivedContentStartTimeInMs: music.derivedContentStartTimeInMs || 0,
                        overlapDurationInMs: music.durationMs || music.overlapDurationInMs || 0,
                        artworkDirectPath: music.artworkDirectPath || '',
                        artworkUrl: music.artworkUrl || '',
                        artworkSha256: asBuffer(music.artworkSha256 ?? music.sha),
                        artworkEncSha256: asBuffer(music.artworkEncSha256),
                        artworkMediaKey: asBuffer(music.artworkMediaKey ?? music.mediaKey),
                    },
                },
                embeddedAction: true,
            },
        ];

        const authorJid = deps.userLid || deps.userJid;
        const musicAttribution = {
            type: StatusAttributionType.MUSIC,
            music: {
                authorName: music.author,
                songId: music.songId,
                title: music.title,
            },
        };

        const { messageSecret, posterStatusId } = applyGroupStatusContext(inner, {
            authorJid,
            sourceType: StatusSourceType.VIDEO,
            extraAttributions: [musicAttribution],
        });

        const wrapped = generateWAMessageFromContent(
            jid,
            {
                messageContextInfo: { messageSecret },
                groupStatusMessageV2: {
                    message: {
                        ...inner,
                        messageContextInfo: { messageSecret },
                    },
                },
            },
            { userJid: deps.userJid },
        );

        await relayMessage(jid, wrapped.message, { messageId: wrapped.key.id });

        ev.emit('group-status.sent', {
            jid,
            id: wrapped.key.id,
            posterStatusId,
            sourceType: StatusSourceType.VIDEO,
            hasMedia: true,
            music: { songId: music.songId, title: music.title, author: music.author },
        });

        return wrapped;
    };

    /**
     * Delete a group status the official-app way: REVOKE protocol message
     * encrypted with the group sender key and delivered on the status channel.
     * Regular message deletes are ignored by WhatsApp for group statuses.
     */
    const deleteGroupStatus = async (jid, key) => {
        assertGroupJid('deleteGroupStatus', jid);
        if (!key?.id || typeof key.id !== 'string') {
            throw new Rift('INVALID_ARGUMENT', 'deleteGroupStatus: key.id is required', { operation: 'deleteGroupStatus', field: 'key.id' });
        }

        const payload = {
            protocolMessage: {
                key: {
                    remoteJid: jid,
                    fromMe: key.fromMe ?? true,
                    id: key.id,
                    participant: key.participant,
                },
                type: proto.Message.ProtocolMessage.Type.REVOKE,
            },
            messageContextInfo: {},
        };

        const bytes = encodeWAMessage(payload);

        let addressingMode = 'lid';
        try {
            const meta = await groupMetadata(jid);
            addressingMode = meta?.addressingMode || 'lid';
        } catch (err) {
            logger?.debug?.({ err, jid }, 'deleteGroupStatus: could not read addressingMode, defaulting to lid');
        }

        const meId = addressingMode === 'lid' ? meLid() || mePn() : mePn();
        if (!meId) {
            throw new Rift('CONNECTION_CLOSED', 'deleteGroupStatus: no me id available', { operation: 'deleteGroupStatus' });
        }

        const { ciphertext } = await signalRepository.encryptGroupMessage({
            group: jid,
            meId,
            data: bytes,
        });

        const statusId = generateMessageIDV2(mePn());
        await sendNode({
            tag: 'status',
            attrs: { to: jid, id: statusId, type: 'text' },
            content: [{ tag: 'enc', attrs: { v: '2', type: 'skmsg' }, content: ciphertext }],
        });

        ev.emit('group-status.deleted', { jid, id: key.id, statusId });
    };

    /**
     * Post the same group status to several groups (sequential, rate-friendly).
     * Neo-only helper — toxic has no batch path.
     */
    const sendGroupStatusBatch = async (jids, content, options = {}) => {
        if (!Array.isArray(jids) || jids.length === 0) {
            throw new Rift('INVALID_ARGUMENT', 'sendGroupStatusBatch: jids must be a non-empty array', { operation: 'sendGroupStatusBatch', field: 'jids' });
        }
        const delayMs = typeof options.delayMs === 'number' && options.delayMs >= 0 ? options.delayMs : 750;
        const results = [];
        for (let i = 0; i < jids.length; i++) {
            const jid = jids[i];
            try {
                const msg = await sendGroupStatus(jid, content, options);
                results.push({ jid, ok: true, message: msg, id: msg.key.id });
            } catch (error) {
                results.push({ jid, ok: false, error });
                logger?.warn?.({ err: error, jid }, 'sendGroupStatusBatch: one group failed');
            }
            if (i < jids.length - 1 && delayMs > 0) {
                await new Promise((r) => setTimeout(r, delayMs));
            }
        }
        return results;
    };

    /**
     * Post a status update to a newsletter/channel.
     * Uses the official `status` + `plaintext` stanza (not the group path).
     */
    const sendChannelStatus = async (jid, content, options = {}) => {
        assertNewsletterJid('sendChannelStatus', jid);
        if (!content || typeof content !== 'object') {
            throw new Rift('INVALID_ARGUMENT', 'sendChannelStatus: content is required', { operation: 'sendChannelStatus', field: 'content' });
        }

        const deps = buildDeps();
        const inner = await generateWAMessageContent(content, {
            upload: deps.waUploadToServer,
            getUrlInfo: deps.getUrlInfo,
            backgroundColor: options.backgroundColor,
            font: options.font,
        });

        const id = generateMessageIDV2(deps.userJid);
        const bytes = proto.Message.encode(inner).finish();

        await sendNode({
            tag: 'status',
            attrs: {
                to: jid,
                id,
                type: options.type || 'text',
            },
            content: [{ tag: 'plaintext', attrs: {}, content: bytes }],
        });

        const result = { id, channelJid: jid, message: inner };
        ev.emit('channel-status.sent', result);
        return result;
    };

    // Decode incoming channel status stanzas and surface them as events.
    sock.ws.on('CB:status', (node) => {
        try {
            const decoded = decodeChannelStatus(node);
            if (decoded) {
                ev.emit('channel-status.receive', decoded);
            }
        } catch (err) {
            logger?.debug?.({ err }, 'channel-status: failed to decode incoming status');
        }
    });

    return {
        ...sock,

        /** @type {typeof sendGroupStatus} */
        sendGroupStatus,

        /** @type {typeof sendGroupMusicStatus} */
        sendGroupMusicStatus,

        /** @type {typeof deleteGroupStatus} */
        deleteGroupStatus,

        /** @type {typeof sendGroupStatusBatch} */
        sendGroupStatusBatch,

        /** @type {typeof sendChannelStatus} */
        sendChannelStatus,

        /** Re-export for consumers that want to parse offline stanzas themselves. */
        decodeChannelStatus,
    };
};
