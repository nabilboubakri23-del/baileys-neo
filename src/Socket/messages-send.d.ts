// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeNewsletterSocket } from './newsletter.js';
import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import type { LRUCache } from 'lru-cache';
import { proto } from 'protococktail';
import type { AnyMessageContent, MessageReceiptType, MessageRelayOptions, MiscMessageGenerationOptions, SocketConfig, WAMessage, WAMessageKey } from '../Types/index.js';
import { MessageRetryManager } from '../Utils/index.js';
import type { MessageCompat } from '../Utils/message-compat.js';
import { type BinaryNode, type JidWithDevice } from '../WABinary/index.js';
import { USyncQuery } from '../WAUSync/index.js';
import type { NeoGroupStatusContent, NeoMessageOptions, StatusMentionContent, StatusMentionOptions } from '../Types/index.js';
import type { CapturedUnifiedResponse, CodeBlockOptions, CodeBlockV2Options, LatexOptions, LatexUploadFunction, LinkOptions, LinkV2Options, RenderLatexToPng, RichLink, RichMessageResult, RichQuotedMessage, RichSubMessage, TableOptions, TableV2Options, captureUnifiedResponse } from '../Utils/rich-messages.js';
import type { MessageBuilders } from './message-builders.js';
export type PendingNewsletterAck = {
    mutation: boolean;
    result: Promise<BinaryNode | Boom>;
    finish: (ack?: BinaryNode | Boom) => void;
    cancelExpiry?: () => void;
    /** Callers currently waiting for this ACK. Retention does not end the entry while one is waiting. */
    waiters?: number;
    /** Retention ran out while someone was waiting; the last waiter to leave ends the entry. */
    expired?: boolean;
};
export declare const newsletterAckKey: (jid: string, id: string) => string;
export declare const messageAckKey: (jid: string, id: string) => string;
/* ---- Baileys-Neo: members the socket adds on top of the Baileys messages socket ---- */
/**
 * Baileys-Neo `sendMessage`: everything Baileys sends, plus the Neo message options, the
 * interactive / rich content handled by the message builders, a group status (resolves to the
 * message id in 2.x, a WAMessage in v3) and a status that mentions an array of chats.
 */
export type NeoSendMessage = {
    (jid: string, content: NeoGroupStatusContent & NeoMessageOptions, options?: MiscMessageGenerationOptions): Promise<string>;
    (jids: string[], content: StatusMentionContent, options?: MiscMessageGenerationOptions): Promise<WAMessage>;
    (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions): Promise<WAMessage | undefined>;
};
/**
 * What the AI rich helpers resolve to: the sent WAMessage. `messageId` (the same as `key.id`) is
 * kept from the earlier `{ message, messageId }` result.
 */
export type RichSendResult = WAMessage & {
    /** @deprecated Use `key.id`. */
    readonly messageId: string;
};
/** Options of `sendPreparedMessage`. */
export type SendPreparedMessageOptions = Partial<MessageRelayOptions> & {
    /** Message id when `message` is a proto message (generated otherwise) */
    messageId?: string;
    /** Message to quote when `message` is a proto message */
    quoted?: WAMessage;
    /** The sendMessage content it came from; its labels (`ai`, `secureMetaServiceLabel`) become stanza nodes */
    content?: AnyMessageContent;
};
export interface NeoMessagesSendExtensions {
    sendMessage: NeoSendMessage;
    /**
     * Relay a message that is already built, through the same step `sendMessage` ends with: label
     * nodes, the own-message event (`emitOwnEvents`) and a WAMessage result. `message` is a proto
     * message or a WAMessage. The Neo handlers, the AI rich helpers, the builders and
     * `sendAdvancedMessage` all send through it.
     */
    sendPreparedMessage: (jid: string, message: proto.IMessage | WAMessage, options?: SendPreparedMessageOptions) => Promise<WAMessage>;
    /** Message builders used by `sendMessage` (also `sendStatusWhatsApp`). */
    /** @deprecated Internal; removed from the socket in v3. Send `Rich` content with `sendMessage`. */
    messageBuilders: MessageBuilders;
    /** Post a status that mentions users (PN or LID) and groups. */
    sendStatusMentions: (content: StatusMentionContent, jids: string[], options?: StatusMentionOptions) => Promise<WAMessage>;
    /** AI rich table: a header row, then rows. */
    sendTable: (jid: string, title: string, headers: string[], rows: unknown[][], quoted?: RichQuotedMessage, options?: TableOptions) => Promise<RichSendResult>;
    /** AI rich table through the unified response (see `generateTableContentV2` for the input). */
    sendTableV2: (jid: string, table: string[], quoted?: RichQuotedMessage, options?: TableV2Options) => Promise<RichSendResult>;
    sendList: (jid: string, title: string, items: (unknown | unknown[])[], quoted?: RichQuotedMessage, options?: TableOptions) => Promise<RichSendResult>;
    sendCodeBlock: (jid: string, code: string, quoted?: RichQuotedMessage, options?: CodeBlockOptions) => Promise<RichSendResult>;
    sendCodeBlockV2: (jid: string, code: string, quoted?: RichQuotedMessage, options?: CodeBlockV2Options) => Promise<RichSendResult>;
    sendLink: (jid: string, text: string, links: RichLink[], quoted?: RichQuotedMessage, options?: LinkOptions) => Promise<RichSendResult>;
    sendLinkV2: (jid: string, text: string, links: RichLink[], quoted?: RichQuotedMessage, options?: LinkV2Options) => Promise<RichSendResult>;
    sendLatex: (jid: string, quoted: RichQuotedMessage | undefined, options: LatexOptions) => Promise<RichSendResult>;
    sendLatexImage: (jid: string, quoted: RichQuotedMessage | undefined, options: LatexOptions, renderLatexToPng: RenderLatexToPng, uploadFn: LatexUploadFunction) => Promise<RichSendResult>;
    sendLatexInlineImage: (jid: string, quoted: RichQuotedMessage | undefined, options: LatexOptions, renderLatexToPng: RenderLatexToPng, uploadFn: LatexUploadFunction) => Promise<RichSendResult>;
    sendRichMessage: (jid: string, submessages: RichSubMessage[], quoted?: RichQuotedMessage) => Promise<RichSendResult>;
    /** Resend a unified response captured with `captureUnifiedResponse`. */
    sendUnifiedResponse: (jid: string, quoted: RichQuotedMessage | undefined, captured: CapturedUnifiedResponse) => Promise<RichSendResult>;
    captureUnifiedResponse: typeof captureUnifiedResponse;
    /** Send any message from one spec: { type: 'interactive' | 'list' | 'carousel' | 'poll' | 'image' | ... }. */
    /** @deprecated Build the content with `Rich` and send it with `sendMessage`; planned for removal in v4. */
    sendAdvancedMessage: MessageCompat['send'];
    /** The compatibility layer behind sendAdvancedMessage: build without sending, register custom types. */
    /** @deprecated Build the content with `Rich` and send it with `sendMessage`; planned for removal in v4. */
    messageCompat: MessageCompat;
}
export declare const makeMessagesSocket: (config: SocketConfig, pendingMessageAcks?: Map<string, PendingNewsletterAck>, newsletterServerIds?: LRUCache<string, string>) => Omit<ReturnType<typeof makeNewsletterSocket>, 'refreshMediaConn' | 'getMediaHost' | 'fetchPrivacySettings'> & {
    userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | NodeCache<JidWithDevice[]>;
    devicesMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<BinaryNode>;
    assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
    relayMessage: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>;
    sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: MessageReceiptType) => Promise<void>;
    sendReceipts: (keys: WAMessageKey[], type: MessageReceiptType) => Promise<void>;
    readMessages: (keys: WAMessageKey[]) => Promise<void>;
    refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
    getMediaHost: () => string;
    /** Build a media URL using the socket's current `media_conn` host. */
    getMediaUrl: (directPath: string) => string;
    /**
     * Download a media message via the per-socket `media_conn` host. Same
     * signature as the standalone utility; pass `options.host` to
     * override the auto-injected default.
     */
    downloadMediaMessage: <Type extends "buffer" | "stream">(message: WAMessage, type: Type, options: import("../index.js").MediaDownloadOptions, ctx?: {
        reuploadRequest: (msg: WAMessage) => Promise<WAMessage>;
        logger: import("../Utils/logger.js").ILogger;
    } | undefined) => Promise<Type extends "buffer" ? Buffer<ArrayBufferLike> : import("stream").Transform>;
    /**
     * Lower-level helper if you already have a `DownloadableMessage`
     * (e.g. extracted from a quoted message). Auto-injects the
     * socket's `mediaHost`.
     */
    downloadContentFromMessage: ({ mediaKey, directPath, url }: import("../index.js").DownloadableMessage, type: import("../index.js").MediaType, opts?: import("../index.js").MediaDownloadOptions) => Promise<import("stream").Transform>;
    waUploadToServer: import("../index.js").WAMediaUploadFunction;
    fetchPrivacySettings: (force?: boolean) => Promise<{
        [_: string]: string;
    }>;
    sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
    createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: BinaryNode["attrs"], dsmMessage?: proto.IMessage) => Promise<{
        nodes: BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
        failures?: undefined;
    } | {
        nodes: BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
        failures: {
            jid: string;
            cause: unknown;
        }[];
    }>;
    getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(JidWithDevice & {
        jid: string;
    })[]>;
    messageRetryManager: MessageRetryManager | null;
    updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
    updateMediaMessage: (message: WAMessage) => Promise<WAMessage>;
} & NeoMessagesSendExtensions;
