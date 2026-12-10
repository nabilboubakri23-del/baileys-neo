// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Sound stickers and premium sticker metadata.
 *
 * WhatsApp wire shape for a sound sticker:
 *   Message.audioStickerMessage (134) = FutureProofMessage {
 *     message: { stickerMessage: { ...sticker fields, premium, emojis, audioMessage } }
 *   }
 *
 * This module holds the pure builders and detectors. The send path lives in
 * messages.js (generateWAMessageContent), which prepares the sticker and the
 * audio media and then wraps them with buildSoundStickerContent. Incoming
 * audioStickerMessage wrappers are peeled by unwrapMessage in message-inspector.js.
 */
import { Rift } from '../Rift/index.js';

/** Longest audio track WhatsApp accepts on a sound sticker, in seconds. */
export const SOUND_STICKER_MAX_SECONDS = 10;

/** True when the message (raw or already unwrapped) is a sound sticker. */
export const isSoundSticker = (message) => {
    if (!message) return false;
    if (message.audioStickerMessage) return true;
    const sticker = message.stickerMessage;
    return !!(sticker && sticker.audioMessage);
};

/** True when the sticker carries the premium flag (official or store pack). */
export const isPremiumSticker = (messageOrSticker) => {
    if (!messageOrSticker) return false;
    const sticker = messageOrSticker.stickerMessage ||
        messageOrSticker.audioStickerMessage?.message?.stickerMessage ||
        (messageOrSticker.url || messageOrSticker.directPath ? messageOrSticker : null);
    if (!sticker) return false;
    return typeof sticker.premium === 'number' ? sticker.premium > 0 : !!sticker.premium;
};

/** The AudioMessage embedded in a sound sticker, or undefined. */
export const getSoundStickerAudio = (message) => {
    if (!message) return undefined;
    const sticker = message.stickerMessage;
    if (sticker?.audioMessage) return sticker.audioMessage;
    return message.audioStickerMessage?.message?.stickerMessage?.audioMessage;
};

/**
 * Wrap a prepared StickerMessage and AudioMessage in the audioStickerMessage envelope.
 *
 * The wire field is one string, so an emoji list is joined (WhatsApp stores it that way).
 *
 * @param {{ stickerMessage: object, audioMessage: object, premium?: number | boolean, emojis?: string | string[], accessibilityLabel?: string }} spec
 * @returns {{ audioStickerMessage: { message: { stickerMessage: object } } }}
 */
export const buildSoundStickerContent = ({
    stickerMessage,
    audioMessage,
    premium = 0,
    emojis = '\uD83D\uDD0A',
    accessibilityLabel = ''
} = {}) => {
    if (!stickerMessage || typeof stickerMessage !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'buildSoundStickerContent: stickerMessage is required', { operation: 'buildSoundStickerContent', field: 'stickerMessage' });
    }
    if (!audioMessage || typeof audioMessage !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'buildSoundStickerContent: audioMessage is required', { operation: 'buildSoundStickerContent', field: 'audioMessage' });
    }
    const premiumValue = typeof premium === 'boolean' ? (premium ? 1 : 0) : Number(premium) || 0;
    const emojiValue = (Array.isArray(emojis) ? emojis.join('') : emojis) || '\uD83D\uDD0A';
    const sticker = {
        ...stickerMessage,
        premium: premiumValue,
        emojis: emojiValue,
        ...(accessibilityLabel ? { accessibilityLabel } : {}),
        audioMessage
    };
    return {
        audioStickerMessage: {
            message: { stickerMessage: sticker }
        }
    };
};

/**
 * Read the send spec out of a content object.
 * Only the explicit `soundSticker` key is accepted: a plain `{ sticker, audio }`
 * content keeps its current meaning (one media message) and is left alone.
 *
 * @param {{ soundSticker?: object }} message
 * @returns {{ sticker: unknown, audio: unknown, isAnimated?: boolean, premium?: number | boolean, emojis?: string[], accessibilityLabel?: string, seconds?: number, mimetype?: string, audioMimetype?: string }}
 */
export const extractSoundStickerSpec = (message) => {
    const spec = message?.soundSticker;
    if (!spec || typeof spec !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'soundSticker must be an object', { operation: 'extractSoundStickerSpec', field: 'soundSticker' });
    }
    if (!spec.sticker) {
        throw new Rift('INVALID_ARGUMENT', 'soundSticker.sticker is required', { operation: 'extractSoundStickerSpec', field: 'soundSticker.sticker' });
    }
    if (!spec.audio) {
        throw new Rift('INVALID_ARGUMENT', 'soundSticker.audio is required', { operation: 'extractSoundStickerSpec', field: 'soundSticker.audio' });
    }
    return {
        sticker: spec.sticker,
        audio: spec.audio,
        isAnimated: spec.isAnimated,
        premium: spec.premium,
        emojis: spec.emojis,
        accessibilityLabel: spec.accessibilityLabel,
        seconds: spec.seconds,
        mimetype: spec.mimetype,
        audioMimetype: spec.audioMimetype
    };
};
