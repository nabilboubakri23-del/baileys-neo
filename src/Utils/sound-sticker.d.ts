// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';

/** Longest audio track WhatsApp accepts on a sound sticker, in seconds. */
export declare const SOUND_STICKER_MAX_SECONDS = 10;

export type SoundStickerMessageInput = proto.IMessage | proto.Message.IStickerMessage | null | undefined;

export type SoundStickerContentSpec = {
    stickerMessage: proto.Message.IStickerMessage;
    audioMessage: proto.Message.IAudioMessage;
    /** 1 marks the sticker premium (official or store pack); booleans are converted */
    premium?: number | boolean;
    /** one emoji or a list; the wire field is a single string */
    emojis?: string | string[];
    accessibilityLabel?: string;
};

export type SoundStickerContent = {
    audioStickerMessage: {
        message: {
            stickerMessage: proto.Message.IStickerMessage;
        };
    };
};

export type SoundStickerSendSpec = {
    sticker: unknown;
    audio: unknown;
    isAnimated?: boolean;
    premium?: number | boolean;
    emojis?: string | string[];
    accessibilityLabel?: string;
    seconds?: number;
    mimetype?: string;
    audioMimetype?: string;
};

/** True when the message (raw or already unwrapped) is a sound sticker. */
export declare const isSoundSticker: (message: SoundStickerMessageInput) => boolean;

/** True when the sticker carries the premium flag. */
export declare const isPremiumSticker: (messageOrSticker: SoundStickerMessageInput) => boolean;

/** The AudioMessage embedded in a sound sticker, or undefined. */
export declare const getSoundStickerAudio: (message: SoundStickerMessageInput) => proto.Message.IAudioMessage | undefined;

/** Wrap a prepared StickerMessage and AudioMessage in the audioStickerMessage envelope. */
export declare const buildSoundStickerContent: (spec?: SoundStickerContentSpec) => SoundStickerContent;

/** Read the send spec out of a content object holding `soundSticker`. */
export declare const extractSoundStickerSpec: (message: { soundSticker?: Record<string, unknown> } | null | undefined) => SoundStickerSendSpec;
