// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on the view-once handler of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md),
// redesigned by NABIL (NEO): identity through LID and phone number, strict media matching,
// fingerprint verification, bounded memory, Rift errors and events.
/**
 * View-once recovery.
 *
 * A view-once picture, video or voice note sometimes reaches a linked device without its media keys
 * (no `url`, `directPath` or `mediaKey`), so it cannot be downloaded. When the sender also shares the
 * same media as an ordinary message, that copy carries keys. This module:
 *
 *   1. detects view-once media in every envelope (`viewOnceMessage`, `V2`, `V2Extension`, the flag);
 *   2. downloads it directly when its keys are present;
 *   3. otherwise waits a short time for a copy from the same sender, in the same chat, of the same
 *      media type, and prefers a copy whose SHA-256 matches (`verified: true`);
 *   4. raises `VIEW_ONCE_UNRECOVERABLE` when nothing matches before the wait ends.
 *
 * A sender is known by every id the message carries (`participant`, `participantAlt`, `remoteJid`,
 * `remoteJidAlt`) and by the LID mapping store, so a copy sent from a LID and a view-once addressed by
 * phone number still meet. Memory is bounded by a copy count per sender and a byte budget.
 */
import { Rift } from '../Rift/index.js';
import { isJidGroup, jidNormalizedUser } from '../WABinary/index.js';
import { downloadMediaMessage, normalizeMessageContent } from './messages.js';

/** The media a view-once can hold, by message field. */
export const VIEW_ONCE_MEDIA_TYPES = Object.freeze({
    imageMessage: 'image',
    videoMessage: 'video',
    ptvMessage: 'ptv',
    audioMessage: 'audio'
});

const DEFAULTS = Object.freeze({
    waitMs: 5_000,
    windowMs: 300_000,
    cacheTtlMs: 600_000,
    maxCopiesPerSender: 10,
    maxCacheBytes: 64 * 1024 * 1024,
    sameChatOnly: true,
    includeOwn: false
});

const ENVELOPES = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];

const firstMedia = (content) => {
    if (!content || typeof content !== 'object') return null;
    for (const [field, type] of Object.entries(VIEW_ONCE_MEDIA_TYPES)) {
        if (content[field]) return { field, type, media: content[field] };
    }
    return null;
};

const unwrapEnvelope = (content) => {
    const outer = content?.ephemeralMessage?.message ?? content;
    for (const name of ENVELOPES) {
        const inner = outer?.[name]?.message;
        if (inner) return inner;
    }
    return null;
};

const hasMediaKeys = (media) => Boolean(media && media.mediaKey && (media.directPath || media.url));

const fingerprint = (media) => {
    const sha = media?.fileSha256;
    if (!sha || !sha.length) return '';
    return Buffer.from(sha).toString('base64');
};

/**
 * The view-once media in a message, or null: `{ field, type, media, keys }`, where `keys` says
 * whether it can be downloaded directly.
 */
export const getViewOnceMedia = (content) => {
    if (!content || typeof content !== 'object') return null;
    const wrapped = unwrapEnvelope(content);
    const info = wrapped ? firstMedia(wrapped) : firstMedia(normalizeMessageContent(content));
    if (!info) return null;
    if (!wrapped && info.media?.viewOnce !== true) return null;
    return { ...info, keys: hasMediaKeys(info.media) };
};

/** Whether a message holds view-once media. */
export const isViewOnceMessage = (content) => getViewOnceMedia(content) !== null;

const download = async (sock, message, operation, downloader) => {
    try {
        const buffer = downloader
            ? await downloader(message)
            : await downloadMediaMessage(message, 'buffer', {}, {
                logger: sock.logger,
                reuploadRequest: sock.updateMediaMessage
            });
        return buffer?.length ? buffer : null;
    }
    catch (error) {
        throw Rift.wrap(error, 'MEDIA_DOWNLOAD_FAILED', { operation, jid: message?.key?.remoteJid ?? undefined });
    }
};

/**
 * Download a view-once message whose keys are present. Resolves to null when it has none (use
 * `handleViewOnce` to recover those); a failed download is a `MEDIA_DOWNLOAD_FAILED` Rift.
 */
export const downloadViewOnceMessage = async (sock, message) => {
    if (!sock || typeof sock !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'downloadViewOnceMessage needs a socket', { operation: 'downloadViewOnceMessage', field: 'sock' });
    }
    const info = getViewOnceMedia(message?.message);
    if (!info || !info.keys) return null;
    return download(sock, message, 'downloadViewOnceMessage');
};

const userOf = (jid) => {
    if (typeof jid !== 'string' || !jid.includes('@')) return '';
    return jidNormalizedUser(jid) || '';
};

/** Every id a message names its sender by, without devices. */
const senderIds = (message) => {
    const key = message?.key ?? {};
    const group = isJidGroup(key.remoteJid);
    const ids = group ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt, key.participant, key.participantAlt];
    return [...new Set(ids.map(userOf).filter(Boolean))];
};

/** The chat a message belongs to: the group, or '' for a private chat, which its sender ids name. */
const chatOf = (message) => {
    const remoteJid = message?.key?.remoteJid;
    return isJidGroup(remoteJid) ? remoteJid : '';
};

/**
 * Install view-once recovery on a socket. Every recovered view-once reaches `onViewOnce` and the
 * `view-once.recovered` event; every failure reaches `onError` and `view-once.failed`.
 */
export const handleViewOnce = (sock, options = {}) => {
    if (!sock || typeof sock.ev?.on !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'handleViewOnce needs a socket with its event emitter', { operation: 'handleViewOnce', field: 'sock' });
    }
    if (options === null || typeof options !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'handleViewOnce options must be an object', { operation: 'handleViewOnce', field: 'options' });
    }
    for (const name of ['onViewOnce', 'onError', 'download']) {
        if (options[name] !== undefined && typeof options[name] !== 'function') {
            throw new Rift('INVALID_ARGUMENT', `handleViewOnce ${name} must be a function`, { operation: 'handleViewOnce', field: name });
        }
    }
    const settings = { ...DEFAULTS };
    for (const name of ['waitMs', 'windowMs', 'cacheTtlMs', 'maxCopiesPerSender', 'maxCacheBytes']) {
        const value = options[name];
        if (value === undefined) continue;
        if (!Number.isFinite(value) || value < 0) {
            throw new Rift('INVALID_ARGUMENT', `handleViewOnce ${name} must be a number of 0 or more`, { operation: 'handleViewOnce', field: name });
        }
        settings[name] = value;
    }
    for (const name of ['sameChatOnly', 'includeOwn']) {
        if (options[name] !== undefined) settings[name] = Boolean(options[name]);
    }
    const { onViewOnce, onError, download: downloader } = options;
    const logger = sock.logger;
    const lidMapping = sock.signalRepository?.lidMapping;

    /** copy records; one record can be reached from several sender ids */
    const bySender = new Map();
    const pending = new Set();
    const stats = { direct: 0, senderCopy: 0, verified: 0, failed: 0, copiesSeen: 0, evicted: 0 };
    let cacheBytes = 0;
    let sequence = 0;
    let stopped = false;

    const emit = (event, payload) => {
        try {
            sock.ev.emit(event, payload);
        }
        catch (error) {
            logger?.warn?.({ err: error, event }, 'view-once: an event listener threw');
        }
    };

    const fail = async (error, message) => {
        stats.failed += 1;
        const rift = Rift.from(error, { jid: message?.key?.remoteJid ?? undefined });
        emit('view-once.failed', { key: message?.key, error: rift });
        if (!onError) {
            logger?.warn?.({ err: rift, key: message?.key }, 'view-once: not recovered');
            return;
        }
        try {
            await onError(rift, message);
        }
        catch (callbackError) {
            logger?.error?.({ err: callbackError }, 'view-once: onError threw');
        }
    };

    /** Add the LID or phone number the mapping store pairs with each id. */
    const resolveIds = async (ids) => {
        if (!lidMapping) return ids;
        const all = new Set(ids);
        await Promise.all(ids.map(async (id) => {
            try {
                const other = id.endsWith('@lid') ? await lidMapping.getPNForLID?.(id) : await lidMapping.getLIDForPN?.(id);
                const user = userOf(other);
                if (user) all.add(user);
            }
            catch (error) {
                logger?.debug?.({ err: error, id }, 'view-once: no LID mapping');
            }
        }));
        return [...all];
    };

    const dropBuffer = (record) => {
        if (!record.buffer) return;
        cacheBytes -= record.buffer.length;
        record.buffer = undefined;
    };

    const prune = () => {
        const now = Date.now();
        for (const [id, list] of bySender) {
            const kept = list.filter((record) => {
                if (now - record.ts < settings.cacheTtlMs) return true;
                dropBuffer(record);
                return false;
            });
            if (kept.length) bySender.set(id, kept);
            else bySender.delete(id);
        }
    };

    /** Keep downloaded copies under the byte budget, oldest first. */
    const enforceBudget = () => {
        if (cacheBytes <= settings.maxCacheBytes) return;
        const withBuffers = new Set();
        for (const list of bySender.values()) for (const record of list) if (record.buffer) withBuffers.add(record);
        for (const record of [...withBuffers].sort((a, b) => a.seq - b.seq)) {
            if (cacheBytes <= settings.maxCacheBytes) break;
            dropBuffer(record);
            stats.evicted += 1;
        }
    };

    const remember = (message, info, ids) => {
        const record = {
            seq: ++sequence,
            ts: Date.now(),
            chat: chatOf(message),
            type: info.type,
            sha: fingerprint(info.media),
            mimetype: info.media?.mimetype || undefined,
            message,
            buffer: undefined
        };
        for (const id of ids) {
            const list = bySender.get(id) ?? [];
            list.push(record);
            while (list.length > settings.maxCopiesPerSender) dropBuffer(list.shift());
            bySender.set(id, list);
        }
        stats.copiesSeen += 1;
        return record;
    };

    /** The best copy for a view-once: same type, inside the window, same chat; a matching hash wins. */
    const findCopy = (item) => {
        const now = Date.now();
        const seen = new Set();
        const candidates = [];
        for (const id of item.ids) {
            for (const record of bySender.get(id) ?? []) {
                if (seen.has(record)) continue;
                seen.add(record);
                if (record.type !== item.info.type) continue;
                if (Math.abs(now - record.ts) > settings.windowMs) continue;
                if (settings.sameChatOnly && record.chat !== item.chat) continue;
                candidates.push(record);
            }
        }
        if (!candidates.length) return null;
        const sha = fingerprint(item.info.media);
        if (sha) {
            const exact = candidates.find((record) => record.sha === sha);
            // a known fingerprint that no copy matches is a different file: never guess
            return exact ?? null;
        }
        return candidates.sort((a, b) => b.seq - a.seq)[0];
    };

    const deliver = async (item, buffer, via, record) => {
        const media = item.info.media ?? {};
        const verified = via === 'direct' || Boolean(record && record.sha && record.sha === fingerprint(media));
        const result = {
            key: item.message.key,
            chatJid: item.message.key?.remoteJid || '',
            sender: item.ids[0] || '',
            type: item.info.type,
            buffer,
            mimetype: media.mimetype || record?.mimetype || undefined,
            caption: media.caption || undefined,
            via,
            verified,
            copyKey: record?.message?.key,
            message: item.message
        };
        if (via === 'direct') stats.direct += 1;
        else stats.senderCopy += 1;
        if (verified) stats.verified += 1;
        emit('view-once.recovered', result);
        if (onViewOnce) await onViewOnce(result);
        return result;
    };

    const tryCopy = async (item) => {
        const record = findCopy(item);
        if (!record) return null;
        if (!record.buffer) {
            const buffer = await download(sock, record.message, 'handleViewOnce', downloader);
            if (!buffer) return null;
            record.buffer = buffer;
            cacheBytes += buffer.length;
            enforceBudget();
            return deliver(item, buffer, 'sender-copy', record);
        }
        return deliver(item, record.buffer, 'sender-copy', record);
    };

    const unrecoverable = (item) => new Rift('VIEW_ONCE_UNRECOVERABLE', `view-once ${item.info.type} arrived without keys and no copy from the sender matched`, {
        operation: 'handleViewOnce',
        jid: item.message.key?.remoteJid ?? undefined,
        data: { messageId: item.message.key?.id, type: item.info.type, waitedMs: settings.waitMs }
    });

    const settle = (item) => {
        pending.delete(item);
        clearTimeout(item.timer);
    };

    /** Recover one view-once now: direct, then a copy already seen. Resolves to the result or null. */
    const attempt = async (message, info) => {
        const item = {
            message,
            info,
            chat: chatOf(message),
            ids: await resolveIds(senderIds(message))
        };
        if (info.keys) {
            const buffer = await download(sock, message, 'handleViewOnce', downloader);
            if (buffer) return { item, result: await deliver(item, buffer, 'direct') };
        }
        return { item, result: await tryCopy(item) };
    };

    const onViewOnceArrived = async (message, info) => {
        const { item, result } = await attempt(message, info);
        if (result || stopped) return;
        pending.add(item);
        item.expiresAt = Date.now() + settings.waitMs;
        emit('view-once.pending', { key: message.key, type: info.type, expiresAt: item.expiresAt });
        item.timer = setTimeout(() => {
            if (!pending.has(item)) return;
            settle(item);
            void fail(unrecoverable(item), message);
        }, settings.waitMs);
        item.timer.unref?.();
    };

    const onCopyArrived = async (message, info) => {
        const ids = await resolveIds(senderIds(message));
        remember(message, info, ids);
        for (const item of [...pending]) {
            if (!item.ids.some((id) => ids.includes(id))) continue;
            try {
                if (await tryCopy(item)) settle(item);
            }
            catch (error) {
                settle(item);
                await fail(error, item.message);
            }
        }
    };

    const handle = async (message) => {
        if (stopped || !message?.message) return;
        if (message.key?.fromMe && !settings.includeOwn) return;
        try {
            const viewOnce = getViewOnceMedia(message.message);
            if (viewOnce) return await onViewOnceArrived(message, viewOnce);
            const plain = firstMedia(normalizeMessageContent(message.message));
            if (plain && hasMediaKeys(plain.media)) await onCopyArrived(message, plain);
        }
        catch (error) {
            await fail(error, message);
        }
    };

    // one message at a time, in arrival order, so a copy and its view-once never race
    let queue = Promise.resolve();
    const onUpsert = ({ messages }) => {
        if (stopped || !Array.isArray(messages)) return;
        prune();
        for (const message of messages) queue = queue.then(() => handle(message));
    };
    sock.ev.on('messages.upsert', onUpsert);

    const sweeper = setInterval(prune, Math.max(1_000, Math.min(settings.cacheTtlMs, 60_000)));
    sweeper.unref?.();

    return {
        /** Recover one view-once message on demand: direct, then a copy already seen. */
        recover: async (message) => {
            const info = getViewOnceMedia(message?.message);
            if (!info) {
                throw new Rift('INVALID_ARGUMENT', 'recover needs a view-once media message', { operation: 'recover', field: 'message' });
            }
            const { item, result } = await attempt(message, info);
            if (!result) throw unrecoverable(item);
            return result;
        },
        /** View-once messages still waiting for a copy. */
        listPending: () => [...pending].map((item) => ({ key: item.message.key, type: item.info.type, expiresAt: item.expiresAt })),
        /** Counters since the handler started, with the cache size. */
        getStats: () => {
            const records = new Set();
            for (const list of bySender.values()) for (const record of list) records.add(record);
            return { ...stats, pending: pending.size, cachedCopies: records.size, cacheBytes };
        },
        /** Forget every copy seen so far. */
        clearCache: () => {
            for (const list of bySender.values()) for (const record of list) dropBuffer(record);
            bySender.clear();
            cacheBytes = 0;
        },
        /** Resolves once every message received so far has been handled. */
        idle: () => queue,
        /** Stop listening; pending view-once messages are dropped without an error. */
        stop: () => {
            if (stopped) return;
            stopped = true;
            clearInterval(sweeper);
            for (const item of pending) clearTimeout(item.timer);
            pending.clear();
            sock.ev.off?.('messages.upsert', onUpsert);
            for (const list of bySender.values()) for (const record of list) dropBuffer(record);
            bySender.clear();
            cacheBytes = 0;
        }
    };
};
