// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { ILogger } from './logger.js';
import type { WAMediaUploadFunction } from '../Types/index.js';
import type { StickerPackContent } from './sticker-pack.js';
/** Most stickers one pack can hold. */
export declare const STICKER_PACK_MAX_STICKERS = 60;
/** True for a RIFF/WEBP buffer. */
export declare const isWebP: (buffer: Buffer) => boolean;
/** True for an animated WebP (VP8X animation flag or ANIM chunk). */
export declare const isAnimatedWebP: (buffer: Buffer) => boolean;
export type PrepareStickerPackOptions = {
    upload: WAMediaUploadFunction;
    /** Destination chat; a `@newsletter` JID uploads raw (unencrypted) media */
    jid?: string;
    logger?: ILogger;
    options?: RequestInit;
    mediaUploadTimeoutMs?: number;
};
/** Convert, zip and upload a sticker pack; returns `{ stickerPackMessage }`. */
export declare const prepareStickerPackMessage: (pack: StickerPackContent['stickerPack'], options: PrepareStickerPackOptions) => Promise<{
    stickerPackMessage: proto.Message.StickerPackMessage;
}>;
