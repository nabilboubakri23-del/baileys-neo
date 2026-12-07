import { prepareWAMessageMedia } from './messages.js';

const MEDIA_TYPES = ['image', 'video', 'audio', 'sticker', 'document'];
const MESSAGE_TYPES = new Map(MEDIA_TYPES.map(type => [`${type}Message`, type]));

/** Return the media field in a sendable content object, or undefined for non-media. */
export const detectMediaType = content => {
    if (!content || typeof content !== 'object' || Array.isArray(content)) return undefined;
    const found = MEDIA_TYPES.filter(type => Object.hasOwn(content, type));
    if (found.length > 1) throw new TypeError(`Expected one media type, received: ${found.join(', ')}`);
    return found[0];
};

/** Return the media type encoded in a decoded WhatsApp message. */
export const detectMessageMediaType = message => {
    if (!message || typeof message !== 'object') return undefined;
    const found = Object.keys(message).filter(key => MESSAGE_TYPES.has(key));
    if (found.length > 1) throw new TypeError(`Expected one media message, received: ${found.join(', ')}`);
    return found.length ? MESSAGE_TYPES.get(found[0]) : undefined;
};

/**
 * Build a single media facade over Baileys-Neo's existing encrypted upload,
 * newsletter upload, thumbnail and message preparation pipeline.
 */
export const createMediaEngine = ({ upload, reupload, defaults = {} } = {}) => {
    if (typeof upload !== 'function') throw new TypeError('createMediaEngine requires an upload function');

    const prepare = async (content, options = {}) => {
        const type = detectMediaType(content);
        if (!type) throw new TypeError('Content must contain image, video, audio, sticker, or document');
        return prepareWAMessageMedia(content, { ...defaults, ...options, upload });
    };

    return Object.freeze({
        detect: detectMediaType,
        detectMessage: detectMessageMediaType,
        prepare,
        /** Prepare album entries sequentially to preserve order and bound memory use. */
        async prepareMany(items, options = {}) {
            if (!Array.isArray(items) || items.length === 0) throw new TypeError('items must be a non-empty array');
            const results = [];
            for (const item of items) results.push(await prepare(item, options));
            return results;
        },
        /** Delegate WhatsApp's device-assisted media re-upload to the socket implementation. */
        async reupload(message, ...args) {
            if (!detectMessageMediaType(message?.message ?? message)) throw new TypeError('Message does not contain supported media');
            if (typeof reupload !== 'function') throw new Error('No reupload handler was configured');
            return reupload(message, ...args);
        }
    });
};
