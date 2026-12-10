// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { WAMediaPayloadURL } from '../Types/index.js';
/** A sticker file: a Buffer or `{ url }`. */
export type StickerPackFile = Buffer | WAMediaPayloadURL;
/** A sticker of the pack: the file alone (gets a default emoji), or the file with its details. */
export type StickerPackEntry = StickerPackFile | {
    sticker?: StickerPackFile;
    /** Alias of `sticker` */
    data?: StickerPackFile;
    emojis?: string[];
    accessibilityLabel?: string;
    isLottie?: boolean;
};
export type StickerPackOptions = {
    name: string;
    /** Default `''` */
    publisher?: string;
    description?: string;
    packId?: string;
    stickers: StickerPackEntry[];
    /** Pack cover; the first sticker when omitted */
    cover?: StickerPackFile;
    contextInfo?: proto.IContextInfo;
};
export type StickerPackSticker = {
    sticker: StickerPackFile;
    emojis: string[];
    accessibilityLabel: string;
    isLottie?: boolean;
};
export type StickerPackContent = {
    stickerPack: {
        name: string;
        publisher: string;
        description: string;
        packId?: string;
        stickers: StickerPackSticker[];
        cover: StickerPackFile;
    };
    contextInfo?: proto.IContextInfo;
};
/** Normalize a sticker pack description (default emojis, cover). Throws without a name or stickers. */
export declare const makeStickerPack: (options: StickerPackOptions) => StickerPackContent;
