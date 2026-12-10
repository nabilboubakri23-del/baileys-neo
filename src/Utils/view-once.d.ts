// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on the view-once handler of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md).
import type { Rift } from '../Rift/index.js';
import type { WAMessage, WAMessageContent, WAMessageKey } from '../Types/index.js';
import type { WASocket } from '../index.js';

export type ViewOnceMediaType = 'image' | 'video' | 'ptv' | 'audio';

/** The media a view-once can hold, by message field. */
export declare const VIEW_ONCE_MEDIA_TYPES: Readonly<{
    imageMessage: 'image';
    videoMessage: 'video';
    ptvMessage: 'ptv';
    audioMessage: 'audio';
}>;

export interface ViewOnceMediaInfo {
    field: 'imageMessage' | 'videoMessage' | 'ptvMessage' | 'audioMessage';
    type: ViewOnceMediaType;
    media: { mimetype?: string | null; caption?: string | null; fileSha256?: Uint8Array | null; viewOnce?: boolean | null; [key: string]: unknown };
    /** Whether the media keys are present, so it can be downloaded directly. */
    keys: boolean;
}

export interface ViewOnceResult {
    key: WAMessageKey;
    chatJid: string;
    /** The sender, without its device. */
    sender: string;
    type: ViewOnceMediaType;
    buffer: Buffer;
    mimetype?: string;
    caption?: string;
    /** `direct` when the view-once had its keys; `sender-copy` when a copy from the sender supplied the media. */
    via: 'direct' | 'sender-copy';
    /** True for a direct download, or a copy whose SHA-256 matches the view-once. */
    verified: boolean;
    /** The key of the copy the media came from. */
    copyKey?: WAMessageKey;
    message: WAMessage;
}

export interface ViewOnceHandlerOptions {
    onViewOnce?: (result: ViewOnceResult) => void | Promise<void>;
    onError?: (error: Rift, message: WAMessage) => void | Promise<void>;
    /** Replaces the media downloader (a proxy, a cache); defaults to `downloadMediaMessage`. */
    download?: (message: WAMessage) => Promise<Buffer | null>;
    /** How long a view-once without keys waits for a copy, in ms. Default 5 000. */
    waitMs?: number;
    /** How far apart a copy and its view-once may arrive, in ms. Default 300 000. */
    windowMs?: number;
    /** How long a copy is remembered, in ms. Default 600 000. */
    cacheTtlMs?: number;
    /** Copies remembered per sender. Default 10. */
    maxCopiesPerSender?: number;
    /** Bytes of downloaded copies kept in memory. Default 64 MiB. */
    maxCacheBytes?: number;
    /** Only a copy from the same chat counts. Default true. */
    sameChatOnly?: boolean;
    /** Handle messages sent from this account too. Default false. */
    includeOwn?: boolean;
}

export interface ViewOnceStats {
    direct: number;
    senderCopy: number;
    verified: number;
    failed: number;
    copiesSeen: number;
    evicted: number;
    pending: number;
    cachedCopies: number;
    cacheBytes: number;
}

export interface ViewOncePending {
    key: WAMessageKey;
    type: ViewOnceMediaType;
    expiresAt: number;
}

export interface ViewOnceHandler {
    /** Recover one view-once message now; a `VIEW_ONCE_UNRECOVERABLE` Rift when nothing matches. */
    recover(message: WAMessage): Promise<ViewOnceResult>;
    listPending(): ViewOncePending[];
    getStats(): ViewOnceStats;
    clearCache(): void;
    /** Resolves once every message received so far has been handled. */
    idle(): Promise<void>;
    stop(): void;
}

export declare const getViewOnceMedia: (content: WAMessageContent | null | undefined) => ViewOnceMediaInfo | null;
export declare const isViewOnceMessage: (content: WAMessageContent | null | undefined) => boolean;
export declare const downloadViewOnceMessage: (sock: WASocket, message: WAMessage) => Promise<Buffer | null>;
export declare const handleViewOnce: (sock: WASocket, options?: ViewOnceHandlerOptions) => ViewOnceHandler;
