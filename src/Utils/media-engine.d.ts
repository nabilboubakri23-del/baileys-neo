import type { AnyMediaMessageContent, MessageContentGenerationOptions, WAMessage } from '../Types/index.js';
import type { proto } from 'protococktail';
import type { WAMediaUploadFunction } from '../Types/index.js';
export type UnifiedMediaType = 'image' | 'video' | 'audio' | 'sticker' | 'document';
export declare const detectMediaType: (content: unknown) => UnifiedMediaType | undefined;
export declare const detectMessageMediaType: (message: unknown) => UnifiedMediaType | undefined;
export type MediaEngineOptions = {
    upload: WAMediaUploadFunction;
    reupload?: (message: WAMessage, ...args: any[]) => Promise<WAMessage>;
    defaults?: Partial<MessageContentGenerationOptions>;
};
export type MediaEngine = {
    detect: typeof detectMediaType;
    detectMessage: typeof detectMessageMediaType;
    prepare: (content: AnyMediaMessageContent, options?: Partial<MessageContentGenerationOptions>) => Promise<proto.Message>;
    prepareMany: (items: AnyMediaMessageContent[], options?: Partial<MessageContentGenerationOptions>) => Promise<proto.Message[]>;
    reupload: (message: WAMessage, ...args: any[]) => Promise<WAMessage>;
};
export declare const createMediaEngine: (options: MediaEngineOptions) => MediaEngine;
