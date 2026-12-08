// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { NeoExternalAdReply } from './Types/index.js';
/** Fields accepted by {@link createExternalAdReply}; every field is optional and extra fields are kept. */
export type ExternalAdReplyInput = {
    title?: string;
    body?: string;
    /** 0 NONE, 1 IMAGE (default), 2 VIDEO */
    mediaType?: number;
    thumbnailUrl?: string;
    mediaUrl?: string;
    thumbnail?: Uint8Array | null;
    sourceType?: string;
    sourceId?: string;
    sourceUrl?: string;
    containsAutoReply?: boolean;
    renderLargerThumbnail?: boolean;
    /** Shows the "Sponsored" label (default true) */
    showAdAttribution?: boolean;
    ctwaClid?: string;
    ref?: string;
    clickToWhatsappCall?: boolean;
    adContextPreviewDismissed?: boolean;
    sourceApp?: string;
    automatedGreetingMessageShown?: boolean;
    greetingMessageBody?: string;
    ctaPayload?: string;
    disableNudge?: boolean;
    originalImageUrl?: string;
    automatedGreetingMessageCtaType?: string;
    wtwaAdFormat?: boolean;
    /** 0 CTWA (Click-to-WhatsApp, default), 1 CAWC (Click-to-Website) */
    adType?: number;
    wtwaWebsiteUrl?: string;
    adPreviewUrl?: string;
    [key: string]: unknown;
};
/** Click-to-WhatsApp ad reply for `contextInfo.externalAdReply`, with every field filled. */
export declare function createExternalAdReply(data?: ExternalAdReplyInput): NeoExternalAdReply & Required<Pick<ExternalAdReplyInput, 'title' | 'body' | 'mediaType' | 'thumbnailUrl' | 'mediaUrl' | 'sourceUrl' | 'showAdAttribution' | 'renderLargerThumbnail' | 'adType'>>;
export type AdReplyInput = {
    advertiserName?: string;
    /** 1 IMAGE (default) */
    mediaType?: number;
    jpegThumbnail?: Uint8Array | null;
    caption?: string;
    [key: string]: unknown;
};
/** Ad reply info (`AdReplyInfo`) with defaults filled. */
export declare function createAdReply(data?: AdReplyInput): {
    advertiserName: string;
    mediaType: number;
    jpegThumbnail: Uint8Array | null;
    caption: string;
    [key: string]: unknown;
};
