// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { proto } from '#vendor/protococktail';
import type { WAMessage } from '../Types/index.js';

/** Wrappers that hold another message in `.message`. */
export declare const MESSAGE_WRAPPERS: readonly string[];

export type MessageCategory =
    | 'text' | 'text-link' | 'media' | 'interactive' | 'interactive-response' | 'ai-rich'
    | 'reaction' | 'protocol' | 'poll' | 'location' | 'contact' | 'event' | 'album'
    | 'sticker-pack' | 'commerce' | 'payment' | 'newsletter' | 'group-invite' | 'call'
    | 'other' | 'unknown';

export type MessageWrapperStep = { name: string; path: string };

export type InspectedSender = {
    chat?: string;
    chatType?: 'user-pn' | 'user-lid' | 'group' | 'newsletter' | 'broadcast' | 'status' | 'bot' | 'other';
    fromMe: boolean;
    /** Sender jid, or 'me' for own messages. */
    sender?: string;
    senderType?: InspectedSender['chatType'];
    senderAlt?: string;
    lid?: string;
    pn?: string;
    addressingMode?: 'lid' | 'pn' | string;
    user?: string;
    deviceId?: number;
    device?: 'ios' | 'web' | 'android' | 'desktop' | 'unknown';
    pushName?: string;
    verifiedBizName?: string;
    isBot?: true;
};

export type InspectedContextInfo = {
    quoted?: { id?: string; participant?: string; remoteJid?: string; type?: string };
    mentions?: string[];
    groupMentions?: { jid?: string; subject?: string }[];
    forwarded?: { score?: number; origin?: number };
    expiration?: number;
    ephemeralSettingTimestamp?: number;
    externalAdReply?: { title?: string; body?: string; sourceUrl?: string; mediaType?: string | number; showAdAttribution?: true; renderLargerThumbnail?: true; hasThumbnail?: true };
    forwardedNewsletter?: { jid?: string; name?: string; serverMessageId?: number };
    aiBot?: { botJid?: string; botName?: string };
    businessOwner?: string;
    isSpoiler?: true;
    /** Every field set on the context info. */
    fields?: string[];
};

export type InspectedMessageContextInfo = {
    hasMessageSecret?: true;
    association?: { type?: string | number; parentId?: string };
    botMetadata?: string[];
    deviceListMetadataVersion?: number;
    limitSharing?: true;
    fields?: string[];
};

/** A parsed JSON field; text that is not JSON comes back as `{ invalidJson }`. */
export type InspectedJson = string | number | boolean | null | InspectedJson[] | { [key: string]: InspectedJson };
export type InspectedNativeFlowButton = { name?: string; params?: InspectedJson };
/** A button of a buttons or template message. */
export type InspectedButton = {
    id?: string;
    text?: string;
    type?: string;
    nativeFlow?: InspectedNativeFlowButton;
    quickReply?: { id?: string; text?: string };
    url?: { url?: string; text?: string };
    call?: { phone?: string; text?: string };
};
/** Native flow buttons sent with an interactive message (or its carousel cards). */
export type InspectedNativeFlowMessage = {
    version?: number;
    messageParams?: InspectedJson;
    buttons?: InspectedNativeFlowButton[];
    cards?: InspectedNativeFlowMessage[];
};
/** Either the buttons a bot sent, or the native flow reply a user tapped. */
export type InspectedNativeFlow = InspectedNativeFlowMessage | InspectedResponse;

export type InspectedInteractive = {
    kind: 'interactive' | 'native-flow' | 'carousel' | 'shop' | 'collection' | 'buttons' | 'list' | 'template' | string;
    /** The header of an interactive message, or the header type of a buttons message */
    header?: string | { title?: string; subtitle?: string; hasMediaAttachment?: boolean; mediaType?: string };
    body?: string;
    footer?: string;
    cards?: InspectedInteractive[];
    buttons?: (InspectedButton | InspectedNativeFlowButton)[];
    sections?: { title?: string; rows?: { id?: string; title?: string; description?: string }[] }[];
    [field: string]: unknown;
};

export type InspectedResponse = {
    kind: 'native-flow-response' | 'buttons-response' | 'list-response' | 'template-response';
    selectedId?: string;
    selectedText?: string;
    name?: string;
    version?: number;
    params?: InspectedJson;
    body?: string;
    title?: string;
    description?: string;
    index?: number;
};

export type InspectedUnifiedSection = {
    layout?: string;
    primitives?: { type?: string; text?: string; rows?: number; items?: number }[];
};
export type DecodedUnifiedResponse = {
    responseId?: string;
    sections?: InspectedUnifiedSection[];
    sectionCount?: number;
    topLevelKeys?: string[];
    decodeError?: string;
};
export type InspectedRichResponse = {
    messageType?: number;
    submessages?: { type?: string | number; fields?: string[] }[];
    unified?: DecodedUnifiedResponse;
};

export type InspectedMedia = {
    type: 'image' | 'video' | 'audio' | 'sticker' | 'document' | 'ptv';
    mimetype?: string;
    fileLength?: number;
    fileName?: string;
    caption?: string;
    seconds?: number;
    width?: number;
    height?: number;
    pageCount?: number;
    ptt?: true;
    gifPlayback?: true;
    isAnimated?: true;
    isAvatar?: true;
    isLottie?: true;
    viewOnce?: true;
    hasThumbnail?: true;
    hasWaveform?: true;
    directPath?: string;
    host?: string;
    mediaKeyTimestamp?: number;
    fileSha256?: string;
    fileEncSha256?: string;
    hasMediaKey?: true;
};

export type InspectedProtocol = {
    type?: string | number;
    targetId?: string;
    targetChat?: string;
    ephemeralExpiration?: number;
    edited?: { type?: string; category?: MessageCategory; text?: string; wrappers?: string[] };
};

export type MessageInspection = {
    id?: string;
    timestamp?: number;
    type?: string;
    category: MessageCategory;
    path: string;
    wrappers: MessageWrapperStep[];
    text?: string;
    sender?: InspectedSender;
    contextInfo?: InspectedContextInfo;
    messageContextInfo?: InspectedMessageContextInfo;
    interactive?: InspectedInteractive;
    response?: InspectedResponse;
    nativeFlow?: InspectedNativeFlow;
    unifiedResponse?: InspectedRichResponse;
    media?: InspectedMedia;
    protocol?: InspectedProtocol;
    otherKeys?: string[];
    /** JSON-safe dump of the message, with `raw: true`. */
    raw?: unknown;
};

export type InspectMessageOptions = { raw?: boolean };

export declare const unwrapMessage: (message: proto.IMessage) => { content: proto.IMessage; wrappers: MessageWrapperStep[]; path: string };
export declare const inspectContextInfo: (contextInfo: proto.IContextInfo | null | undefined) => InspectedContextInfo | undefined;
export declare const inspectMedia: (type: string, content: proto.IMessage) => InspectedMedia | undefined;
export declare const decodeUnifiedResponse: (data: string | Uint8Array | null | undefined) => DecodedUnifiedResponse | undefined;
export declare const inspectMessage: (msg: WAMessage | proto.IWebMessageInfo | proto.IMessage, options?: InspectMessageOptions) => MessageInspection;
export declare const formatInspection: (report: MessageInspection) => string;
