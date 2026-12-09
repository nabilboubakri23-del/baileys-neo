// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Unified Media Engine.
 *
 * One layer for every kind of media the library sends or receives:
 * image, video, audio, sticker, document, albums and newsletter (channel) media.
 *
 * The engine does not re-implement encryption or upload. It sits on top of the
 * existing pipeline (`prepareWAMessageMedia`, `downloadMediaMessage`, the socket's
 * media re-upload request) and adds what large projects need around it:
 *   - one input shape (`{ type, source, ...options }`) next to the classic Baileys shape
 *   - validation with clear errors (type, album rules, optional size limits)
 *   - ordered album preparation with bounded concurrency
 *   - downloads that recover expired media through a device re-upload request
 *   - rehosting: re-uploading received media as fresh media (e.g. chat to channel)
 *   - lifecycle hooks for logging and metrics
 */
import { promises as fs } from 'node:fs';
import { Rift } from '../Rift/index.js';
import { isJidNewsletter } from '../WABinary/index.js';
import { downloadMediaMessage, extractMessageContent, prepareWAMessageMedia } from './messages.js';

export const MEDIA_ENGINE_TYPES = Object.freeze(['image', 'video', 'audio', 'sticker', 'document']);
/** Media kinds WhatsApp accepts inside an album. */
export const ALBUM_MEDIA_TYPES = Object.freeze(['image', 'video']);
export const DEFAULT_MAX_ALBUM_ITEMS = 30;

const MESSAGE_TYPES = new Map(MEDIA_ENGINE_TYPES.map(type => [`${type}Message`, type]));

/** Fields copied from a received media message when it is rehosted. */
const REHOST_FIELDS = {
    image: ['caption', 'mimetype', 'viewOnce'],
    video: ['caption', 'mimetype', 'gifPlayback', 'ptv', 'seconds', 'viewOnce'],
    audio: ['mimetype', 'ptt', 'seconds'],
    sticker: ['mimetype', 'isAnimated'],
    document: ['caption', 'mimetype', 'fileName', 'title']
};

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value);

/** Return the media field of a sendable content object, or undefined for non-media. */
export const detectMediaType = content => {
    if (!isPlainObject(content)) return undefined;
    if (typeof content.type === 'string' && 'source' in content) {
        return MEDIA_ENGINE_TYPES.includes(content.type) ? content.type : undefined;
    }
    const found = MEDIA_ENGINE_TYPES.filter(type => Object.hasOwn(content, type));
    if (found.length > 1) throw new Rift('INVALID_ARGUMENT', `Expected one media type, received: ${found.join(', ')}`, { operation: 'detectMediaType' });
    return found[0];
};

/** Return the media type carried by a decoded WhatsApp message (wrappers such as view-once included). */
export const detectMessageMediaType = message => {
    if (!isPlainObject(message)) return undefined;
    const content = extractMessageContent(message) || message;
    const found = Object.keys(content).filter(key => MESSAGE_TYPES.has(key) && content[key]);
    if (found.length > 1) throw new Rift('INVALID_ARGUMENT', `Expected one media message, received: ${found.join(', ')}`, { operation: 'detectMessageMediaType' });
    return found.length ? MESSAGE_TYPES.get(found[0]) : undefined;
};

/**
 * Convert any accepted input into the classic Baileys content shape.
 * Accepts `{ image: source, caption }` or `{ type: 'image', source, caption }`.
 */
export const normalizeMediaContent = content => {
    if (!isPlainObject(content)) throw new Rift('INVALID_ARGUMENT', 'Media content must be an object', { operation: 'normalizeMediaContent', field: 'content' });
    if (typeof content.type === 'string' && 'source' in content) {
        const { type, source, ...rest } = content;
        if (!MEDIA_ENGINE_TYPES.includes(type)) {
            throw new Rift('INVALID_ARGUMENT', `Unsupported media type "${type}". Use one of: ${MEDIA_ENGINE_TYPES.join(', ')}`, { operation: 'normalizeMediaContent', field: 'type' });
        }
        return { [type]: source, ...rest };
    }
    if (!detectMediaType(content)) {
        throw new Rift('INVALID_ARGUMENT', `Content must contain ${MEDIA_ENGINE_TYPES.join(', ')}`, { operation: 'normalizeMediaContent', field: 'content' });
    }
    return content;
};

/** Describe where media comes from, without reading it. */
export const describeMediaSource = source => {
    if (Buffer.isBuffer(source)) return { kind: 'buffer', size: source.length };
    if (isPlainObject(source) && 'stream' in source) return { kind: 'stream' };
    if (isPlainObject(source) && 'url' in source && source.url) {
        const url = source.url.toString();
        if (url.startsWith('data:')) return { kind: 'data-url', size: Buffer.byteLength(url.split(',')[1] || '', 'base64') };
        if (/^https?:\/\//i.test(url)) return { kind: 'remote', url };
        return { kind: 'file', path: url };
    }
    return { kind: 'unknown' };
};

/** Size of the media in bytes when it can be known cheaply (buffers, data URLs, local files). */
const resolveSourceSize = async info => {
    if (typeof info.size === 'number') return info.size;
    if (info.kind === 'file') {
        try {
            return (await fs.stat(info.path)).size;
        }
        catch (error) {
            throw new Rift('NOT_FOUND', `Media file not found: ${info.path}`, { data: { path: info.path, code: error.code }, operation: 'mediaEngine.prepare' });
        }
    }
    return undefined;
};

/** Run `worker` over `items` with at most `limit` in flight, keeping results in input order. */
const mapOrdered = async (items, limit, worker) => {
    const results = new Array(items.length);
    let next = 0;
    const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await worker(items[index], index);
        }
    });
    await Promise.all(lanes);
    return results;
};

/**
 * Build a unified media engine.
 *
 * @param {object} options
 * @param {Function} options.upload               socket.waUploadToServer
 * @param {Function} [options.reupload]           socket.updateMediaMessage (device-assisted re-upload)
 * @param {Function} [options.send]               socket.sendMessage, enables send() and sendAlbum()
 * @param {object}   [options.defaults]           defaults passed to prepareWAMessageMedia (logger, mediaCache, ...)
 * @param {object}   [options.limits]             max bytes per media type, e.g. { video: 64 * 1024 * 1024 }
 * @param {number}   [options.concurrency=1]      parallel uploads when preparing several items
 * @param {number}   [options.maxAlbumItems=30]
 * @param {Function} [options.onEvent]            lifecycle hook: ({ stage, type, ... }) => void
 * @param {Function} [options.downloader]         override for downloadMediaMessage (tests, custom transport)
 */
export const createMediaEngine = ({ upload, reupload, send, defaults = {}, limits = {}, concurrency = 1, maxAlbumItems = DEFAULT_MAX_ALBUM_ITEMS, onEvent, downloader = downloadMediaMessage } = {}) => {
    if (typeof upload !== 'function') throw new Rift('INVALID_ARGUMENT', 'createMediaEngine requires an upload function', { operation: 'createMediaEngine', field: 'upload' });
    if (!Number.isInteger(concurrency) || concurrency < 1) throw new Rift('INVALID_ARGUMENT', 'concurrency must be a positive integer', { operation: 'createMediaEngine', field: 'concurrency' });
    if (!Number.isInteger(maxAlbumItems) || maxAlbumItems < 2) throw new Rift('INVALID_ARGUMENT', 'maxAlbumItems must be an integer of at least 2', { operation: 'createMediaEngine', field: 'maxAlbumItems' });
    for (const [type, value] of Object.entries(limits)) {
        if (!MEDIA_ENGINE_TYPES.includes(type)) throw new Rift('INVALID_ARGUMENT', `Unknown media type in limits: ${type}`, { operation: 'createMediaEngine', field: 'limits' });
        if (!(Number.isFinite(value) && value > 0)) throw new Rift('INVALID_ARGUMENT', `limits.${type} must be a positive number of bytes`, { operation: 'createMediaEngine', field: `limits.${type}` });
    }

    const logger = defaults.logger;

    const emit = event => {
        if (!onEvent) return;
        try {
            onEvent(event);
        }
        catch (error) {
            // A faulty hook must never break media delivery.
            logger?.warn?.({ err: error }, 'media engine onEvent hook threw');
        }
    };

    const validate = async content => {
        const normalized = normalizeMediaContent(content);
        const type = detectMediaType(normalized);
        const source = describeMediaSource(normalized[type]);
        if (source.kind === 'unknown') {
            throw new Rift('INVALID_ARGUMENT', `Invalid ${type} source: expected a Buffer, { url } or { stream }`, { operation: 'mediaEngine.prepare', field: type });
        }
        const limit = limits[type];
        if (limit) {
            const size = await resolveSourceSize(source);
            if (size !== undefined && size > limit) {
                throw new Rift('MEDIA_TOO_LARGE', `${type} is ${size} bytes, above the ${limit} byte limit`, { data: { type, size, limit }, operation: 'createMediaEngine' });
            }
        }
        else if (source.kind === 'file') {
            await resolveSourceSize(source);
        }
        return { content: normalized, type, source };
    };

    const prepareValidated = async ({ content: normalized, type, source }, options) => {
        const target = isJidNewsletter(options.jid || '') ? 'newsletter' : 'chat';
        const started = Date.now();
        emit({ stage: 'prepare:start', type, target, source: source.kind });
        try {
            const message = await prepareWAMessageMedia(normalized, { ...defaults, ...options, upload });
            emit({ stage: 'prepare:done', type, target, durationMs: Date.now() - started });
            return message;
        }
        catch (error) {
            emit({ stage: 'prepare:error', type, target, durationMs: Date.now() - started, error });
            throw error;
        }
    };

    const prepare = async (content, options = {}) => prepareValidated(await validate(content), options);

    const prepareMany = async (items, options = {}) => {
        if (!Array.isArray(items) || items.length === 0) throw new Rift('INVALID_ARGUMENT', 'items must be a non-empty array', { operation: 'mediaEngine.prepareMany', field: 'items' });
        // Validate everything first, so a bad last item fails before anything is uploaded.
        const validated = [];
        for (const item of items) validated.push(await validate(item));
        return mapOrdered(validated, concurrency, item => prepareValidated(item, options));
    };

    const validateAlbum = items => {
        if (!Array.isArray(items)) throw new Rift('INVALID_ARGUMENT', 'An album must be an array of image or video items', { operation: 'mediaEngine.prepareAlbum', field: 'items' });
        if (items.length < 2) throw new Rift('INVALID_ARGUMENT', 'An album needs at least 2 items', { operation: 'mediaEngine.prepareAlbum', field: 'items' });
        if (items.length > maxAlbumItems) throw new Rift('INVALID_ARGUMENT', `An album holds at most ${maxAlbumItems} items, received ${items.length}`, { operation: 'mediaEngine.prepareAlbum', field: 'items' });
        const normalized = items.map((item, index) => {
            const content = normalizeMediaContent(item);
            const type = detectMediaType(content);
            if (!ALBUM_MEDIA_TYPES.includes(type)) {
                throw new Rift('INVALID_ARGUMENT', `Album item ${index} is ${type}; albums accept only ${ALBUM_MEDIA_TYPES.join(' and ')}`, { operation: 'mediaEngine.prepareAlbum', field: `items[${index}]` });
            }
            return content;
        });
        return {
            items: normalized,
            albumMessage: {
                expectedImageCount: normalized.filter(item => 'image' in item).length,
                expectedVideoCount: normalized.filter(item => 'video' in item).length
            }
        };
    };

    const prepareAlbum = async (items, options = {}) => {
        const { items: normalized, albumMessage } = validateAlbum(items);
        const prepared = await prepareMany(normalized, options);
        return { albumMessage, items: prepared };
    };

    const requireSend = () => {
        if (typeof send !== 'function') throw new Rift('NOT_CONFIGURED', 'No send function was configured; use createMediaEngineFromSocket(sock)', { operation: 'createMediaEngine' });
    };

    const download = async (message, { as = 'buffer', reuploadOnExpired = true, ...downloadOptions } = {}) => {
        if (as !== 'buffer' && as !== 'stream') throw new Rift('INVALID_ARGUMENT', 'as must be "buffer" or "stream"', { operation: 'mediaEngine.download', field: 'as' });
        const type = detectMessageMediaType(message?.message);
        if (!type) throw new Rift('INVALID_ARGUMENT', 'Message does not contain supported media', { operation: 'mediaEngine.download', field: 'message' });
        const ctx = reuploadOnExpired && typeof reupload === 'function'
            ? { reuploadRequest: msg => reuploadMessage(msg), logger: logger || { info() {} } }
            : undefined;
        const started = Date.now();
        emit({ stage: 'download:start', type });
        try {
            const result = await downloader(message, as, downloadOptions, ctx);
            emit({ stage: 'download:done', type, durationMs: Date.now() - started });
            return result;
        }
        catch (error) {
            emit({ stage: 'download:error', type, durationMs: Date.now() - started, error });
            throw error;
        }
    };

    const reuploadMessage = async (message, ...args) => {
        const type = detectMessageMediaType(message?.message ?? message);
        if (!type) throw new Rift('INVALID_ARGUMENT', 'Message does not contain supported media', { operation: 'mediaEngine.reuploadMessage', field: 'message' });
        if (typeof reupload !== 'function') throw new Rift('NOT_CONFIGURED', 'No reupload handler was configured', { operation: 'createMediaEngine' });
        emit({ stage: 'reupload:start', type });
        const result = await reupload(message, ...args);
        emit({ stage: 'reupload:done', type });
        return result;
    };

    /** Turn received media back into sendable content (decrypted Buffer plus its metadata). */
    const toContent = async (message, options = {}) => {
        const content = extractMessageContent(message?.message);
        const type = detectMessageMediaType(message?.message);
        if (!type) throw new Rift('INVALID_ARGUMENT', 'Message does not contain supported media', { operation: 'mediaEngine.toContent', field: 'message' });
        const media = content[`${type}Message`];
        const buffer = await download(message, { ...options, as: 'buffer' });
        const result = { [type]: buffer };
        for (const field of REHOST_FIELDS[type]) {
            if (media[field] !== undefined && media[field] !== null && media[field] !== '') result[field] = media[field];
        }
        return result;
    };

    return Object.freeze({
        types: MEDIA_ENGINE_TYPES,
        detect: detectMediaType,
        detectMessage: detectMessageMediaType,
        normalize: normalizeMediaContent,
        validate,
        prepare,
        prepareMany,
        validateAlbum,
        prepareAlbum,
        download,
        toContent,
        /**
         * Upload received media again as fresh media, e.g. to forward media that expired
         * or to move chat media into a channel (channels need an unencrypted upload).
         */
        async rehost(message, options = {}) {
            const { overrides = {}, download: downloadOptions, ...prepareOptions } = options;
            const content = { ...(await toContent(message, downloadOptions)), ...overrides };
            return prepare(content, prepareOptions);
        },
        reupload: reuploadMessage,
        /** Validate, then send one media message through the socket. */
        async send(jid, content, options = {}) {
            requireSend();
            const { content: normalized } = await validate(content);
            return send(jid, normalized, options);
        },
        /** Validate, then send an album through the socket's album builder. */
        async sendAlbum(jid, items, { contextInfo, ...options } = {}) {
            requireSend();
            const { items: normalized } = validateAlbum(items);
            for (const item of normalized) await validate(item);
            return send(jid, contextInfo ? { album: normalized, contextInfo } : { album: normalized }, options);
        }
    });
};

/** Build a media engine wired to a connected Baileys-Neo socket. */
export const createMediaEngineFromSocket = (sock, options = {}) => {
    if (!sock || typeof sock.waUploadToServer !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'createMediaEngineFromSocket requires a socket with waUploadToServer', { operation: 'createMediaEngineFromSocket' });
    }
    const { defaults = {}, ...rest } = options;
    return createMediaEngine({
        upload: sock.waUploadToServer,
        reupload: typeof sock.updateMediaMessage === 'function' ? sock.updateMediaMessage : undefined,
        send: typeof sock.sendMessage === 'function' ? sock.sendMessage : undefined,
        downloader: typeof sock.downloadMediaMessage === 'function'
            ? (message, type, opts, ctx) => sock.downloadMediaMessage(message, type, opts, ctx)
            : downloadMediaMessage,
        ...rest,
        defaults: { logger: sock.logger, ...defaults }
    });
};
