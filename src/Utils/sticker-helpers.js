// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Neo sticker helpers — Sound stickers, Premium stickers, and pack one-shots.
 *
 * Superiority over toxic / stock Baileys:
 * - Native sound sticker via audioStickerMessage (field 134) without monkey-patching proto
 * - Rift validation with operation + field on every public entry
 * - One-shot helpers that upload media, build content and send in a single call
 * - Premium flag + emojis + accessibilityLabel first-class
 * - Reuses the existing typed makeStickerPack / prepareStickerPackMessage pipeline
 */
import { Rift } from '../Rift/index.js';
import { makeStickerPack } from './sticker-pack.js';
import { isWebP, isAnimatedWebP } from './sticker-pack-message.js';

const fail = (method, message, field) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, {
        operation: method,
        ...(field ? { field } : {}),
    });
};

const assertMedia = (method, value, field) => {
    if (value == null) fail(method, `${field} is required`, field);
    if (Buffer.isBuffer(value)) return;
    if (typeof value === 'object' && (value.url || value.stream || value.data)) return;
    fail(method, `${field} must be a Buffer, { url }, { stream } or { data }`, field);
};

/**
 * Build a sound-sticker content object that generateWAMessageContent / sendMessage understand.
 * WhatsApp wire shape (field 134 audioStickerMessage wrapping StickerMessage + audioMessage).
 */
export const buildSoundStickerContent = ({
    sticker,
    audio,
    isAnimated = false,
    premium = false,
    emojis = ['🔊'],
    accessibilityLabel = '',
    mimetype = 'image/webp',
} = {}) => {
    assertMedia('buildSoundStickerContent', sticker, 'sticker');
    assertMedia('buildSoundStickerContent', audio, 'audio');

    return {
        soundSticker: {
            sticker,
            audio,
            isAnimated: !!isAnimated,
            premium: premium ? 1 : 0,
            emojis: Array.isArray(emojis) && emojis.length ? emojis : ['🔊'],
            accessibilityLabel: accessibilityLabel || '',
            mimetype,
        },
    };
};

/**
 * Build a premium (or ordinary) sticker content with full metadata.
 */
export const buildPremiumStickerContent = ({
    sticker,
    isAnimated = false,
    premium = true,
    emojis = ['✨'],
    accessibilityLabel = '',
    mimetype = 'image/webp',
} = {}) => {
    assertMedia('buildPremiumStickerContent', sticker, 'sticker');

    return {
        sticker,
        isAnimated: !!isAnimated,
        premium: premium ? 1 : 0,
        emojis: Array.isArray(emojis) && emojis.length ? emojis : ['✨'],
        accessibilityLabel: accessibilityLabel || '',
        mimetype,
    };
};

/**
 * One-shot: upload sticker + audio and send a native sound sticker.
 *
 * @param {import('../Types').WASocket} sock
 * @param {string} jid
 * @param {{ sticker: any, audio: any, isAnimated?: boolean, premium?: boolean, emojis?: string[], accessibilityLabel?: string, mimetype?: string }} spec
 * @param {object} [options] passed to sendMessage
 */
export const sendSoundSticker = async (sock, jid, spec, options = {}) => {
    if (!sock || typeof sock.sendMessage !== 'function') {
        fail('sendSoundSticker', 'sock must expose sendMessage');
    }
    if (typeof jid !== 'string' || !jid.includes('@')) {
        fail('sendSoundSticker', 'jid must be a non-empty jid string', 'jid');
    }
    if (!spec || typeof spec !== 'object') {
        fail('sendSoundSticker', 'spec is required');
    }

    const {
        sticker,
        audio,
        isAnimated = false,
        premium = false,
        emojis = ['🔊'],
        accessibilityLabel = '',
        mimetype = 'image/webp',
    } = spec;

    assertMedia('sendSoundSticker', sticker, 'sticker');
    assertMedia('sendSoundSticker', audio, 'audio');

    const content = buildSoundStickerContent({
        sticker,
        audio,
        isAnimated,
        premium,
        emojis,
        accessibilityLabel,
        mimetype,
    });

    const result = await sock.sendMessage(jid, content, options);

    try {
        sock.ev?.emit?.('sticker.sound.sent', {
            jid,
            key: result?.key,
            premium: !!premium,
            isAnimated: !!isAnimated,
            emojis,
        });
    }
    catch {
        // event emission is best-effort
    }

    return result;
};

/**
 * One-shot premium (or ordinary) sticker with full metadata.
 */
export const sendPremiumSticker = async (sock, jid, spec, options = {}) => {
    if (!sock || typeof sock.sendMessage !== 'function') {
        fail('sendPremiumSticker', 'sock must expose sendMessage');
    }
    if (typeof jid !== 'string' || !jid.includes('@')) {
        fail('sendPremiumSticker', 'jid must be a non-empty jid string', 'jid');
    }
    if (!spec || typeof spec !== 'object') {
        fail('sendPremiumSticker', 'spec is required');
    }

    const content = buildPremiumStickerContent(spec);
    const result = await sock.sendMessage(jid, content, options);

    try {
        sock.ev?.emit?.('sticker.premium.sent', {
            jid,
            key: result?.key,
            premium: !!spec.premium,
            isAnimated: !!spec.isAnimated,
            emojis: content.emojis,
        });
    }
    catch {
        // best-effort
    }

    return result;
};

/**
 * One-shot sticker pack send.
 * Accepts either a raw makeStickerPack() result or a plain options object.
 */
export const sendStickerPack = async (sock, jid, packOrOptions, options = {}) => {
    if (!sock || typeof sock.sendMessage !== 'function') {
        fail('sendStickerPack', 'sock must expose sendMessage');
    }
    if (typeof jid !== 'string' || !jid.includes('@')) {
        fail('sendStickerPack', 'jid must be a non-empty jid string', 'jid');
    }

    let content;
    if (packOrOptions?.stickerPack) {
        content = packOrOptions;
    }
    else {
        content = makeStickerPack(packOrOptions || {});
    }

    const result = await sock.sendMessage(jid, content, options);

    try {
        sock.ev?.emit?.('sticker.pack.sent', {
            jid,
            key: result?.key,
            name: content.stickerPack?.name,
            stickerCount: content.stickerPack?.stickers?.length ?? 0,
        });
    }
    catch {
        // best-effort
    }

    return result;
};

/** Detect whether a received message is a sound sticker. */
export const isSoundStickerMessage = (msg) => {
    if (!msg) return false;
    const m = msg.message || msg;
    if (m.audioStickerMessage) return true;
    const sticker = m.stickerMessage;
    return !!(sticker && sticker.audioMessage);
};

/** Extract the embedded AudioMessage from a sound sticker if present. */
export const getSoundStickerAudio = (msg) => {
    if (!msg) return null;
    const m = msg.message || msg;
    if (m.audioStickerMessage?.message?.stickerMessage?.audioMessage) {
        return m.audioStickerMessage.message.stickerMessage.audioMessage;
    }
    if (m.stickerMessage?.audioMessage) {
        return m.stickerMessage.audioMessage;
    }
    return null;
};

export {
    isWebP,
    isAnimatedWebP,
    makeStickerPack,
};
