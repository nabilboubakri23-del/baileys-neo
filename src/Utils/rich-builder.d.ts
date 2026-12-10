// Baileys-Neo - Built by NABIL (NEO)
// Clean, Organized, Professional.
import type { proto } from '#vendor/protococktail';
import type { RichQuotedMessage, RichSubMessage, RichMessageResult } from './rich-messages.js';

type RichBuilderOptions = {
    profile?: 'v1' | 'v2' | 'airich' | string;
    quoted?: RichQuotedMessage;
    contextInfo?: proto.IContextInfo;
    contextOptions?: Record<string, unknown>;
    submessages?: RichSubMessage[];
    sections?: unknown[];
    unifiedResponse?: { data: string };
    messageContextInfo?: proto.IMessageContextInfo;
    extraPayload?: proto.IMessage;
    includeUnifiedResponse?: boolean;
};

export declare const RICH_BUILDER_PROFILES: Readonly<Record<string, Readonly<Record<string, string | boolean>>>>;
export declare const buildRich: (options?: RichBuilderOptions) => RichMessageResult;
export declare const buildRichQuotedContext: (quoted?: RichQuotedMessage) => proto.IContextInfo;
