// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { WAMediaPayloadURL, WAMessage } from '../Types/index.js';
import type { StickerPackContent, StickerPackOptions } from './sticker-pack.js';

export type StickerMedia = Buffer | WAMediaPayloadURL | { url?: string; stream?: any; data?: Buffer };

export type SoundStickerSpec = {
    sticker: StickerMedia;
    audio: StickerMedia;
    isAnimated?: boolean;
    premium?: boolean;
    emojis?: string[];
    accessibilityLabel?: string;
    mimetype?: string;
};

export type PremiumStickerSpec = {
    sticker: StickerMedia;
    isAnimated?: boolean;
    /** default true */
    premium?: boolean;
    emojis?: string[];
    accessibilityLabel?: string;
    mimetype?: string;
};

export type SoundStickerContent = {
    soundSticker: {
        sticker: StickerMedia;
        audio: StickerMedia;
        isAnimated: boolean;
        premium: number;
        emojis: string[];
        accessibilityLabel: string;
        mimetype: string;
    };
};

export type PremiumStickerContent = {
    sticker: StickerMedia;
    isAnimated: boolean;
    premium: number;
    emojis: string[];
    accessibilityLabel: string;
    mimetype: string;
};

export declare const buildSoundStickerContent: (spec?: SoundStickerSpec) => SoundStickerContent;
export declare const buildPremiumStickerContent: (spec?: PremiumStickerSpec) => PremiumStickerContent;

export declare const sendSoundSticker: (
    sock: { sendMessage: Function; ev?: { emit?: Function } },
    jid: string,
    spec: SoundStickerSpec,
    options?: Record<string, unknown>,
) => Promise<WAMessage>;

export declare const sendPremiumSticker: (
    sock: { sendMessage: Function; ev?: { emit?: Function } },
    jid: string,
    spec: PremiumStickerSpec,
    options?: Record<string, unknown>,
) => Promise<WAMessage>;

export declare const sendStickerPack: (
    sock: { sendMessage: Function; ev?: { emit?: Function } },
    jid: string,
    packOrOptions: StickerPackContent | StickerPackOptions,
    options?: Record<string, unknown>,
) => Promise<WAMessage>;

export declare const isSoundStickerMessage: (msg: any) => boolean;
export declare const getSoundStickerAudio: (msg: any) => any;

export { isWebP, isAnimatedWebP, makeStickerPack } from './sticker-pack-message.js';
export { makeStickerPack as makeStickerPackFromHelpers } from './sticker-pack.js';
