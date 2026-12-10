// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { Readable } from 'stream';
import type { proto } from '#vendor/protococktail';
import type { AnyMediaMessageContent, MessageContentGenerationOptions, MiscMessageGenerationOptions, WAMediaUploadFunction, WAMessage, WAMediaUpload } from '../Types/index.js';
import type { MediaDownloadOptions } from './messages-media.js';
import type { AnyMessageContent } from '../Types/index.js';
import type { downloadMediaMessage } from './messages.js';
import type { ILogger } from './logger.js';

export type UnifiedMediaType = 'image' | 'video' | 'audio' | 'sticker' | 'document';
export type AlbumMediaType = 'image' | 'video';
export declare const MEDIA_ENGINE_TYPES: readonly UnifiedMediaType[];
export declare const ALBUM_MEDIA_TYPES: readonly AlbumMediaType[];
export declare const DEFAULT_MAX_ALBUM_ITEMS: number;

/** Engine input shape: `{ type: 'image', source: { url }, caption }`. */
export type UnifiedMediaDescriptor = {
    type: UnifiedMediaType;
    source: WAMediaUpload;
    [option: string]: unknown;
};
export type UnifiedMediaInput = AnyMediaMessageContent | UnifiedMediaDescriptor;

export type MediaSourceInfo =
    | { kind: 'buffer'; size: number }
    | { kind: 'data-url'; size: number }
    | { kind: 'stream' }
    | { kind: 'remote'; url: string }
    | { kind: 'file'; path: string }
    | { kind: 'unknown' };

export type MediaEngineStage =
    | 'prepare:start' | 'prepare:done' | 'prepare:error'
    | 'download:start' | 'download:done' | 'download:error'
    | 'reupload:start' | 'reupload:done';

export type MediaEngineEvent = {
    stage: MediaEngineStage;
    type: UnifiedMediaType;
    target?: 'chat' | 'newsletter';
    source?: MediaSourceInfo['kind'];
    durationMs?: number;
    error?: unknown;
};

export type MediaPrepareOptions = Partial<MessageContentGenerationOptions> & { jid?: string };
export type MediaDownloadEngineOptions = MediaDownloadOptions & {
    as?: 'buffer' | 'stream';
    /** Ask the sender's device to re-upload expired media (default true when a reupload handler exists). */
    reuploadOnExpired?: boolean;
};

export type MediaEngineOptions = {
    upload: WAMediaUploadFunction;
    /** Device-assisted re-upload, usually `sock.updateMediaMessage` */
    reupload?: (message: WAMessage) => Promise<WAMessage>;
    send?: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    defaults?: Partial<MessageContentGenerationOptions>;
    /** Maximum size in bytes per media type, checked for buffers, data URLs and local files. */
    limits?: Partial<Record<UnifiedMediaType, number>>;
    /** Parallel uploads when preparing several items; output order is always the input order. */
    concurrency?: number;
    maxAlbumItems?: number;
    onEvent?: (event: MediaEngineEvent) => void;
    downloader?: (message: WAMessage, type: 'buffer' | 'stream', options: MediaDownloadOptions, ctx?: Parameters<typeof downloadMediaMessage>[3]) => Promise<Buffer | Readable>;
};

export type PreparedAlbum = {
    albumMessage: { expectedImageCount: number; expectedVideoCount: number };
    items: proto.Message[];
};

export type MediaEngine = {
    readonly types: readonly UnifiedMediaType[];
    detect: typeof detectMediaType;
    detectMessage: typeof detectMessageMediaType;
    normalize: typeof normalizeMediaContent;
    validate: (content: UnifiedMediaInput) => Promise<{ content: AnyMediaMessageContent; type: UnifiedMediaType; source: MediaSourceInfo }>;
    prepare: (content: UnifiedMediaInput, options?: MediaPrepareOptions) => Promise<proto.Message>;
    prepareMany: (items: UnifiedMediaInput[], options?: MediaPrepareOptions) => Promise<proto.Message[]>;
    validateAlbum: (items: UnifiedMediaInput[]) => { items: AnyMediaMessageContent[]; albumMessage: PreparedAlbum['albumMessage'] };
    prepareAlbum: (items: UnifiedMediaInput[], options?: MediaPrepareOptions) => Promise<PreparedAlbum>;
    download: {
        (message: WAMessage, options?: MediaDownloadEngineOptions & { as?: 'buffer' }): Promise<Buffer>;
        (message: WAMessage, options: MediaDownloadEngineOptions & { as: 'stream' }): Promise<Readable>;
    };
    toContent: (message: WAMessage, options?: MediaDownloadEngineOptions) => Promise<AnyMediaMessageContent>;
    rehost: (message: WAMessage, options?: MediaPrepareOptions & { overrides?: Record<string, unknown>; download?: MediaDownloadEngineOptions }) => Promise<proto.Message>;
    reupload: (message: WAMessage) => Promise<WAMessage>;
    send: (jid: string, content: UnifiedMediaInput, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    sendAlbum: (jid: string, items: UnifiedMediaInput[], options?: MiscMessageGenerationOptions & { contextInfo?: proto.IContextInfo }) => Promise<WAMessage | undefined>;
};

export declare const detectMediaType: (content: unknown) => UnifiedMediaType | undefined;
export declare const detectMessageMediaType: (message: unknown) => UnifiedMediaType | undefined;
export declare const normalizeMediaContent: (content: UnifiedMediaInput) => AnyMediaMessageContent;
export declare const describeMediaSource: (source: unknown) => MediaSourceInfo;
export declare const createMediaEngine: (options: MediaEngineOptions) => MediaEngine;
export declare const createMediaEngineFromSocket: (sock: {
    waUploadToServer: WAMediaUploadFunction;
    updateMediaMessage?: (message: WAMessage) => Promise<WAMessage>;
    sendMessage?: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    downloadMediaMessage?: typeof downloadMediaMessage;
    logger?: ILogger;
}, options?: Omit<MediaEngineOptions, 'upload'>) => MediaEngine;
