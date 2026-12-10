// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { Readable } from 'stream';
import type { proto } from '#vendor/protococktail';
import type { AnyMessageContent, InteractiveButton, MessageRelayOptions, NativeFlowButton, WAMessage, WAMessageKey, MiscMessageGenerationOptions } from '../Types/index.js';
import type { RichMessageResult, RichQuotedMessage } from './rich-messages.js';

/** A URL or file path, a Buffer, { url } or { stream }. */
export type AdvancedMediaSource = string | URL | Uint8Array | { url: string | URL } | { stream: Readable };
export type AdvancedButton = InteractiveButton;

/** Fields every non-AI type accepts. */
export interface AdvancedCommonFields {
    mentions?: string[];
    contextInfo?: proto.IContextInfo;
    externalAdReply?: proto.ContextInfo.IExternalAdReplyInfo;
    /** Message flags passed to sendMessage (spoiler, viewOnceV2, groupStatus, ...). */
    flags?: Record<string, unknown>;
}

type HeaderMedia = { image?: AdvancedMediaSource; video?: AdvancedMediaSource; document?: AdvancedMediaSource; mimetype?: string };
type MediaFields = { media?: AdvancedMediaSource; url?: AdvancedMediaSource; buffer?: Uint8Array; path?: string; source?: AdvancedMediaSource; mimetype?: string };

export type AdvancedListRow = { id: string; title: string; description?: string; header?: string };
export type AdvancedListSection = { title?: string; highlight_label?: string; rows: AdvancedListRow[] };
export type AdvancedCard = HeaderMedia & { title?: string; body?: string; footer?: string; buttons?: AdvancedButton[] };
export type AdvancedContact = { name: string; phone: string | number; org?: string; email?: string };

export type AdvancedMessageSpec =
    | (AdvancedCommonFields & { type: 'text'; text: string })
    | (AdvancedCommonFields & MediaFields & { type: 'image' | 'video'; caption?: string; viewOnce?: boolean; gif?: boolean; ptv?: boolean })
    | (AdvancedCommonFields & MediaFields & { type: 'audio' | 'voice'; ptt?: boolean; viewOnce?: boolean })
    | (AdvancedCommonFields & MediaFields & { type: 'document'; caption?: string; fileName?: string })
    | (AdvancedCommonFields & MediaFields & { type: 'sticker' })
    | (AdvancedCommonFields & HeaderMedia & { type: 'interactive' | 'buttons'; title?: string; subtitle?: string; body?: string; text?: string; footer?: string; buttons?: AdvancedButton[] })
    | (AdvancedCommonFields & HeaderMedia & { type: 'list'; title?: string; body?: string; footer?: string; buttonText?: string; sections: AdvancedListSection[] })
    | (AdvancedCommonFields & { type: 'carousel'; title?: string; body?: string; text?: string; footer?: string; cards: AdvancedCard[] })
    | (AdvancedCommonFields & { type: 'poll'; name?: string; question?: string; options: string[]; selectableCount?: number })
    | (AdvancedCommonFields & { type: 'location'; latitude: number; longitude: number; name?: string; address?: string })
    | (AdvancedCommonFields & ({ type: 'contact' | 'contacts'; contacts: AdvancedContact[] } | ({ type: 'contact' } & AdvancedContact)))
    | (AdvancedCommonFields & { type: 'reaction' | 'react'; key: WAMessageKey; emoji: string })
    | (AdvancedCommonFields & { type: 'album'; items: (MediaFields & { type: 'image' | 'video'; caption?: string })[] })
    | { type: 'table'; title: string; headers: string[]; rows: unknown[][]; footer?: string; headerText?: string }
    | { type: 'code'; code: string; language?: string; title?: string; footer?: string }
    | (AdvancedCommonFields & { type: 'raw'; content: Record<string, unknown> })
    | CustomAdvancedMessageSpec;

/**
 * Types added with registerType. Declare them to get typed specs:
 *
 *   declare module 'baileys-neo' {
 *       interface AdvancedCustomTypes { greeting: { name: string } }
 *   }
 */
export interface AdvancedCustomTypes {
}
export type CustomAdvancedMessageSpec = {
    [K in keyof AdvancedCustomTypes]: AdvancedCommonFields & { type: K } & AdvancedCustomTypes[K];
}[keyof AdvancedCustomTypes];

export type AdvancedMessagePlan =
    | { type: string; kind: 'content'; content: Record<string, unknown> }
    | { type: string; kind: 'rich'; build: (quoted?: RichQuotedMessage) => RichMessageResult };

export type AdvancedTypeHelpers = {
    fail: (message: string) => never;
    toMediaSource: typeof toMediaSource;
    toNativeFlowButton: (button: AdvancedButton) => NativeFlowButton;
};
/** A custom type: return sendMessage content, or { rich: quoted => RichMessageResult }. */
export type AdvancedTypeBuilder = (spec: { type: string; [field: string]: unknown }, helpers: AdvancedTypeHelpers) => Record<string, unknown> | { rich: (quoted?: RichQuotedMessage) => RichMessageResult };

export type AdvancedSendOptions = MiscMessageGenerationOptions & { quoted?: WAMessage };

export interface MessageCompat {
    send: (jid: string, spec: AdvancedMessageSpec, options?: AdvancedSendOptions) => Promise<WAMessage | undefined>;
    build: (spec: AdvancedMessageSpec) => AdvancedMessagePlan;
    registerType: (name: string, build: AdvancedTypeBuilder) => void;
    /** Remove a custom type; returns false for built-in or unknown names. */
    unregisterType: (name: string) => boolean;
    hasType: (name: string) => boolean;
    types: () => string[];
}

export type ParsedAdvancedMessage =
    | { type: 'text'; text: string; mentions?: string[] }
    | { type: 'image' | 'video' | 'audio' | 'document' | 'sticker'; caption?: string; mimetype?: string; fileName?: string; ptt?: true; gif?: true }
    | { type: 'interactive'; title?: string; subtitle?: string; body?: string; footer?: string; buttons?: AdvancedButton[] }
    | { type: 'list'; title?: string; body?: string; footer?: string; buttonText?: string; sections?: AdvancedListSection[] }
    | { type: 'carousel'; body?: string; footer?: string; cards?: AdvancedCard[] }
    | { type: 'poll'; name: string; options: string[]; selectableCount: number }
    | { type: 'location'; latitude: number; longitude: number; name?: string; address?: string }
    | { type: 'contact'; contacts: { name?: string; phone?: string; org?: string }[] }
    | { type: 'reaction'; key: proto.IMessageKey; emoji: string }
    | { type: 'reply'; kind: string; id?: string; text?: string; params?: Record<string, unknown> }
    | { type: 'ai-rich'; submessages: number }
    | { type: 'unknown'; keys: string[] };

export declare const ADVANCED_MESSAGE_TYPES: readonly string[];
export declare const toMediaSource: (source: AdvancedMediaSource, where?: string) => Uint8Array | { url: string } | { stream: Readable };
export declare const buildAdvancedMessage: (spec: AdvancedMessageSpec, options?: { types?: Record<string, AdvancedTypeBuilder> }) => AdvancedMessagePlan;
export declare const createMessageCompat: (sock: {
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    relayMessage: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>;
    sendPreparedMessage?: (jid: string, message: proto.IMessage | WAMessage, options?: Partial<MessageRelayOptions>) => Promise<WAMessage>;
}, options?: { types?: Record<string, AdvancedTypeBuilder> }) => MessageCompat;
export declare const parseAdvancedMessage: (msg: WAMessage | proto.IWebMessageInfo | proto.IMessage) => ParsedAdvancedMessage;
