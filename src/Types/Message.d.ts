// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { StickerPackContent } from '../Utils/sticker-pack.js';
import type { InvoiceContent, PaymentInviteContent } from '../Utils/payment-messages.js';
import type { FlowReplySpec } from '../Utils/flow-replies.js';
import type { MessageAliasContent } from '../Utils/message-aliases.js';
import type { AiRichContent } from '../Rich/rich-response.js';
import { proto } from '#vendor/protococktail';
import type { Readable } from 'stream';
import type { URL } from 'url';
import type { MediaType } from '../Defaults/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { GroupMetadata } from './GroupMetadata.js';
import type { WAMessageAssociationType } from './MessageAssociation.js';
import type { CacheStore } from './Socket.js';
export { proto as WAProto };
export type { WAMessageAssociationType } from './MessageAssociation.js';
export type WAMessage = proto.IWebMessageInfo & {
    key: WAMessageKey;
    messageStubParameters?: string[] | null;
    category?: string;
    retryCount?: number;
};
export type WAMessageContent = proto.IMessage;
export type WAContactMessage = proto.Message.IContactMessage;
export type WAContactsArrayMessage = proto.Message.IContactsArrayMessage;
export type WAMessageKey = proto.IMessageKey & {
    remoteJidAlt?: string;
    remoteJidUsername?: string;
    participantAlt?: string;
    participantUsername?: string;
    server_id?: string;
    addressingMode?: string;
    isViewOnce?: boolean;
};
export type WATextMessage = proto.Message.IExtendedTextMessage;
export type WAContextInfo = proto.IContextInfo;
export type WALocationMessage = proto.Message.ILocationMessage;
export type WAGenericMediaMessage = proto.Message.IVideoMessage | proto.Message.IImageMessage | proto.Message.IAudioMessage | proto.Message.IDocumentMessage | proto.Message.IStickerMessage;
export declare const WAMessageStubType: typeof proto.WebMessageInfo.StubType;
export declare const WAMessageStatus: typeof proto.WebMessageInfo.Status;
import type { ILogger } from '../Utils/logger.js';
export type WAMediaPayloadURL = {
    url: URL | string;
};
export type WAMediaPayloadStream = {
    stream: Readable;
};
export type WAMediaUpload = Buffer | WAMediaPayloadStream | WAMediaPayloadURL;
/** Set of message types that are supported by the library */
export type MessageType = keyof proto.Message;
export declare enum WAMessageAddressingMode {
    PN = "pn",
    LID = "lid"
}
export type MessageWithContextInfo = 'imageMessage' | 'contactMessage' | 'locationMessage' | 'extendedTextMessage' | 'documentMessage' | 'audioMessage' | 'videoMessage' | 'call' | 'contactsArrayMessage' | 'liveLocationMessage' | 'templateMessage' | 'stickerMessage' | 'groupInviteMessage' | 'templateButtonReplyMessage' | 'productMessage' | 'listMessage' | 'orderMessage' | 'listResponseMessage' | 'buttonsMessage' | 'buttonsResponseMessage' | 'interactiveMessage' | 'interactiveResponseMessage' | 'pollCreationMessage' | 'requestPhoneNumberMessage' | 'messageHistoryBundle' | 'eventMessage' | 'newsletterAdminInviteMessage' | 'albumMessage' | 'stickerPackMessage' | 'pollResultSnapshotMessage' | 'messageHistoryNotice';
export type DownloadableMessage = {
    mediaKey?: Uint8Array | null;
    directPath?: string | null;
    url?: string | null;
};
export type MessageReceiptType = 'read' | 'read-self' | 'hist_sync' | 'peer_msg' | 'sender' | 'inactive' | 'played' | undefined;
export type MediaConnInfo = {
    auth: string;
    ttl: number;
    hosts: {
        hostname: string;
        maxContentLengthBytes: number;
    }[];
    fetchDate: Date;
};
export interface WAUrlInfo {
    'canonical-url': string;
    'matched-text': string;
    title: string;
    description?: string;
    jpegThumbnail?: Buffer;
    highQualityThumbnail?: proto.Message.IImageMessage;
    originalThumbnailUrl?: string;
}
type Mentionable = {
    /** list of jids that are mentioned in the accompanying text */
    mentions?: string[];
    /** mention all */
    mentionAll?: boolean;
};
type Contextable = {
    /** add contextInfo to the message */
    contextInfo?: proto.IContextInfo;
};
type ViewOnce = {
    viewOnce?: boolean;
};
type Editable = {
    edit?: WAMessageKey;
};
type WithDimensions = {
    width?: number;
    height?: number;
};
export type PollMessageOptions = {
    name: string;
    selectableCount?: number;
    values: string[];
    /**
     * Poll option type. Defaults to text options.
     * `'IMAGE'` makes an image poll: pass `optionImageHashes`, then send each option image
     * with a `MEDIA_POLL` association to the poll.
     */
    contentType?: 'TEXT' | 'IMAGE';
    /** Required when `contentType` is `'IMAGE'`. SHA-256 digest of each option image, in the same order as values. WhatsApp Web uses these to match the images to their options. */
    optionImageHashes?: Uint8Array[];
    /** 32 byte message secret to encrypt poll selections */
    messageSecret?: Uint8Array;
    toAnnouncementGroup?: boolean;
};
export type EventMessageOptions = {
    name: string;
    description?: string;
    startDate: Date;
    endDate?: Date;
    location?: WALocationMessage;
    call?: 'audio' | 'video';
    isCancelled?: boolean;
    isScheduleCall?: boolean;
    extraGuestsAllowed?: boolean;
    messageSecret?: Uint8Array<ArrayBufferLike>;
};
export type AlbumMessageOptions = {
    /** Number of images expected in the album */
    expectedImageCount?: number;
    /** Number of videos expected in the album */
    expectedVideoCount?: number;
};
type SharePhoneNumber = {
    sharePhoneNumber: boolean;
};
type RequestPhoneNumber = {
    requestPhoneNumber: boolean;
};
type AssociableMessage = {
    /** Link this message to a previously sent message by passing that message or its key. */
    association?: {
        type: WAMessageAssociationType;
        parent: WAMessageKey | WAMessage;
    };
};
export type AnyMediaMessageContent = (({
    image: WAMediaUpload;
    caption?: string;
    jpegThumbnail?: string;
} & Mentionable & Contextable & WithDimensions) | ({
    video: WAMediaUpload;
    caption?: string;
    gifPlayback?: boolean;
    jpegThumbnail?: string;
    /** if set to true, will send as a `video note` */
    ptv?: boolean;
} & Mentionable & Contextable & WithDimensions) | {
    audio: WAMediaUpload;
    /** if set to true, will send as a `voice note` */
    ptt?: boolean;
    /** optionally tell the duration of the audio */
    seconds?: number;
} | ({
    sticker: WAMediaUpload;
    isAnimated?: boolean;
} & WithDimensions) | ({
    document: WAMediaUpload;
    mimetype: string;
    fileName?: string;
    caption?: string;
} & Contextable)) & {
    mimetype?: string;
} & Editable & AssociableMessage & {
    /** @deprecated Use `association: { type: 'MEDIA_ALBUM', parent: albumParentKey }` instead. */
    albumParentKey?: WAMessageKey;
};
export type ButtonReplyInfo = {
    displayText: string;
    id: string;
    index: number;
};
export type GroupInviteInfo = {
    inviteCode: string;
    inviteExpiration: number;
    text: string;
    jid: string;
    subject: string;
};
export type WASendableProduct = Omit<proto.Message.ProductMessage.IProductSnapshot, 'productImage'> & {
    productImage: WAMediaUpload;
};
export type AnyRegularMessageContent = (({
    text: string;
    linkPreview?: WAUrlInfo | null;
} & Mentionable & Contextable & Editable) | AnyMediaMessageContent | {
    event: EventMessageOptions;
} | ({
    poll: PollMessageOptions;
} & Mentionable & Contextable & Editable) | ({
    album: AlbumMessageOptions;
} & Contextable & Mentionable) | {
    contacts: {
        displayName?: string;
        contacts: proto.Message.IContactMessage[];
    };
} | {
    location: WALocationMessage;
} | {
    react: proto.Message.IReactionMessage;
} | {
    buttonReply: ButtonReplyInfo;
    type: 'template' | 'plain';
} | {
    groupInvite: GroupInviteInfo;
} | {
    listReply: Omit<proto.Message.IListResponseMessage, 'contextInfo'>;
} | {
    pin: WAMessageKey;
    type: proto.PinInChat.Type;
    /**
     * 24 hours, 7 days, 30 days
     */
    time?: 86400 | 604800 | 2592000;
} | {
    product: WASendableProduct;
    businessOwnerJid?: string;
    body?: string;
    footer?: string;
} | SharePhoneNumber | RequestPhoneNumber) & ViewOnce & AssociableMessage;
export type AnyMessageContent = (AnyRegularMessageContent | ({
    forward: WAMessage;
    force?: boolean;
} & AssociableMessage) | {
    /** Delete your message or anyone's message in a group (admin required) */
    delete: WAMessageKey;
} | {
    disappearingMessagesInChat: boolean | number;
} | {
    limitSharing: boolean;
} | NeoMessageContent) & NeoMessageOptions;
export type GroupMetadataParticipants = Pick<GroupMetadata, 'participants'>;
type MinimalRelayOptions = {
    /** override the message ID with a custom provided string */
    messageId?: string;
    /** should we use group metadata cache, or fetch afresh from the server; default assumed to be "true" */
    useCachedGroupMetadata?: boolean;
    /** Mark a newsletter post as subscriber-only. Omit for ordinary posts. */
    newsletterSubscriberOnly?: boolean;
};
export type MessageRelayOptions = MinimalRelayOptions & {
    /** only send to a specific participant; used when a message decryption fails for a single user */
    participant?: {
        jid: string;
        count: number;
    };
    /** additional attributes to add to the WA binary node */
    additionalAttributes?: {
        [_: string]: string;
    };
    additionalNodes?: BinaryNode[];
    /** should we use the devices cache, or fetch afresh from the server; default assumed to be "true" */
    useUserDevicesCache?: boolean;
    /** jid list of participants for status@broadcast */
    statusJidList?: string[];
};
export type MiscMessageGenerationOptions = MinimalRelayOptions & {
    /** optional, if you want to manually set the timestamp of the message */
    timestamp?: Date;
    /** the message you want to quote */
    quoted?: WAMessage;
    /** disappearing messages settings */
    ephemeralExpiration?: number | string;
    /** timeout for media upload to WA server */
    mediaUploadTimeoutMs?: number;
    /** jid list of participants for status@broadcast */
    statusJidList?: string[];
    /** backgroundcolor for status */
    backgroundColor?: string;
    /** font type for status */
    font?: number;
    /** if it is broadcast */
    broadcast?: boolean;
    /** Baileys-Neo: pause between status mention notices when `sendMessage` gets an array of chats, in ms (default 2000) */
    delayMs?: number;
};
export type MessageGenerationOptionsFromContent = MiscMessageGenerationOptions & {
    userJid: string;
    /** Your LID: quoting your own message in a LID chat attributes it to this id */
    userLid?: string;
};
export type WAMediaUploadFunction = (encFilePath: string, opts: {
    fileEncSha256B64: string;
    mediaType: MediaType;
    timeoutMs?: number;
    newsletter?: boolean;
}) => Promise<{
    mediaUrl: string;
    directPath: string;
    meta_hmac?: string;
    ts?: number;
    fbid?: number;
    handle?: string;
    /** Baileys-Neo: server-generated thumbnail (newsletter uploads) */
    thumbnailDirectPath?: string;
    /** Baileys-Neo: hash of the server-generated thumbnail */
    thumbnailSha256?: string;
}>;
export type MediaGenerationOptions = {
    logger?: ILogger;
    mediaTypeOverride?: MediaType;
    upload: WAMediaUploadFunction;
    /** cache media so it does not have to be uploaded again */
    mediaCache?: CacheStore;
    mediaUploadTimeoutMs?: number;
    options?: RequestInit;
    backgroundColor?: string;
    font?: number;
};
export type MessageContentGenerationOptions = MediaGenerationOptions & {
    getUrlInfo?: (text: string) => Promise<WAUrlInfo | undefined>;
    getProfilePicUrl?: (jid: string, type: 'image' | 'preview') => Promise<string | undefined>;
    getCallLink?: (type: 'audio' | 'video', event?: {
        startTime: number;
    }) => Promise<string | undefined>;
    jid?: string;
};
export type MessageGenerationOptions = MessageContentGenerationOptions & MessageGenerationOptionsFromContent;
/**
 * Type of message upsert
 * 1. notify => notify the user, this message was just received
 * 2. append => append the message to the chat history, no notification required
 */
export type MessageUpsertType = 'append' | 'notify';
export type MessageUserReceipt = proto.IUserReceipt;
export type WAMessageUpdate = {
    update: Partial<WAMessage>;
    key: WAMessageKey;
};
export type WAMessageCursor = {
    before: WAMessageKey | undefined;
} | {
    after: WAMessageKey | undefined;
};
export type MessageUserReceiptUpdate = {
    key: WAMessageKey;
    receipt: MessageUserReceipt;
};
export type MediaDecryptionKeyInfo = {
    iv: Uint8Array;
    cipherKey: Uint8Array;
    macKey?: Uint8Array;
};
export type MinimalMessage = Pick<WAMessage, 'key' | 'messageTimestamp'>;
/* ------------------------------------------------------------------------------------------
 * Baileys-Neo: message options and the interactive / rich content the send path accepts.
 * ---------------------------------------------------------------------------------------- */
/**
 * Baileys-Neo options that can be added to any `sendMessage` content and combined
 * (e.g. `spoiler` + `groupStatus`). Invalid combinations throw instead of sending.
 */
export type NeoMessageOptions = {
    /** Baileys-Neo (NABIL): wrap the message in `ephemeralMessage` */
    ephemeral?: boolean;
    /** Hide the content behind a spoiler until tapped */
    spoiler?: boolean;
    /** Post the message as a group status (send it to the group JID) */
    groupStatus?: boolean;
    /** Send a sticker as a Lottie (animated vector) sticker */
    isLottie?: boolean;
    /** View once through `viewOnceMessageV2` (image, video, audio) */
    viewOnceV2?: boolean;
    /** View once through `viewOnceMessageV2Extension` (image, video, audio) */
    viewOnceV2Extension?: boolean;
    /** Send an interactive message as `templateMessage.interactiveMessageTemplate` */
    interactiveAsTemplate?: boolean;
    /** Template id used with `interactiveAsTemplate` (a random UUID when omitted) */
    templateId?: string;
    /** Show the AI icon on the message. Private chats only, opt-in */
    ai?: boolean;
    /** Add the business node behind WhatsApp's secure service label */
    secureMetaServiceLabel?: boolean;
};
/** Button icon, sent upper-case in `buttonParamsJson` (e.g. `'DOCUMENT'`, `'PROMOTION'`, `'REVIEW'`). */
export type NativeFlowButtonIcon = 'DOCUMENT' | 'PROMOTION' | 'REVIEW' | 'document' | 'promotion' | 'review' | (string & {});
/** A native flow button as WhatsApp receives it. */
export type NativeFlowButton = {
    name: string;
    buttonParamsJson: string;
};
/** A raw native flow button; `buttonParamsJson` may be an object (it is stringified). */
export type RawNativeFlowButton = {
    name: string;
    buttonParamsJson?: string | Record<string, unknown>;
    icon?: NativeFlowButtonIcon;
};
type ShorthandButtonBase = {
    /** Button label (`buttonText` and `displayText` are accepted too) */
    text?: string;
    buttonText?: string;
    displayText?: string;
    icon?: NativeFlowButtonIcon;
};
/** Shorthand quick reply: `{ text, id }` */
export type QuickReplyButton = ShorthandButtonBase & {
    id: string;
};
/** Shorthand copy code: `{ text, copy }` */
export type CopyCodeButton = ShorthandButtonBase & {
    copy: string;
};
/** Shorthand link: `{ text, url, useWebview? }` */
export type UrlButton = ShorthandButtonBase & {
    url: string;
    useWebview?: boolean;
};
/** Shorthand call: `{ text, call }` */
export type CallButton = ShorthandButtonBase & {
    call: string;
};
export type SingleSelectRow = {
    title: string;
    id: string;
    description?: string;
    header?: string;
};
export type SingleSelectSection = {
    title?: string;
    highlight_label?: string;
    rows: SingleSelectRow[];
};
/** Shorthand list menu (single_select): `{ text, sections }` */
export type SingleSelectButton = ShorthandButtonBase & {
    sections: SingleSelectSection[];
};
/** A button for `interactiveButtons`: raw native flow, or one of the shorthands. */
export type InteractiveButton = RawNativeFlowButton | QuickReplyButton | CopyCodeButton | UrlButton | CallButton | SingleSelectButton;
/** Media given by URL string or by upload (Buffer, `{ url }`, `{ stream }`). */
export type NeoMediaInput = string | WAMediaUpload;
type NeoText = {
    text?: string;
};
/** Content with `interactiveButtons` (sent as a native flow interactive message). */
export type InteractiveButtonsMessageContent = {
    interactiveButtons: InteractiveButton[];
    text?: string;
    caption?: string;
    title?: string;
    subtitle?: string;
    footer?: string;
    /** Defaults to `true` when a media, location or product header is set */
    hasMediaAttachment?: boolean;
    image?: WAMediaUpload;
    video?: WAMediaUpload;
    document?: WAMediaUpload;
    mimetype?: string;
    /** Document thumbnail: Buffer, or a base64 string */
    jpegThumbnail?: string | Buffer;
    location?: {
        degreesLatitude?: number;
        degreesLongitude?: number;
        name?: string;
    };
    product?: Omit<proto.Message.ProductMessage.IProductSnapshot, 'productImage'> & {
        productImage?: WAMediaUpload;
    };
    businessOwnerJid?: string;
};
/** External ad reply as `interactiveMessage.externalAdReply` / `createExternalAdReply` take it. */
export type NeoExternalAdReply = Omit<proto.ContextInfo.IExternalAdReplyInfo, 'thumbnail'> & {
    thumbnail?: Uint8Array | null;
    [key: string]: unknown;
};
/** `interactiveMessage` content: header, body, media and native flow buttons. */
export type NeoNativeFlowInteractiveMessage = {
    /** Body text */
    title?: string;
    /** Body as the proto shape (`{ text }`) or a string; `title` wins when both are set */
    body?: NeoText | string;
    footer?: string | NeoText;
    /** Header title, or the proto header (`{ title, subtitle, hasMediaAttachment }`) */
    header?: string | proto.Message.InteractiveMessage.IHeader;
    /** Image URL for the header */
    thumbnail?: string;
    image?: WAMediaUpload;
    video?: WAMediaUpload;
    document?: WAMediaUpload;
    mimetype?: string;
    fileName?: string;
    jpegThumbnail?: Buffer | WAMediaPayloadURL;
    buttons?: NativeFlowButton[];
    nativeFlowMessage?: proto.Message.InteractiveMessage.INativeFlowMessage;
    contextInfo?: proto.IContextInfo;
    externalAdReply?: NeoExternalAdReply;
    carouselMessage?: undefined;
};
/** One carousel card. Header media may be a URL string or an upload. */
export type NeoCarouselCard = {
    body?: NeoText;
    footer?: NeoText;
    header?: {
        title?: string;
        imageMessage?: NeoMediaInput;
        videoMessage?: NeoMediaInput;
        documentMessage?: NeoMediaInput;
    };
    nativeFlowMessage?: proto.Message.InteractiveMessage.INativeFlowMessage;
};
/** `interactiveMessage` content with a carousel of cards. */
export type NeoCarouselInteractiveMessage = {
    body?: NeoText;
    footer?: NeoText;
    header?: proto.Message.InteractiveMessage.IHeader;
    contextInfo?: proto.IContextInfo;
    carouselMessage: {
        cards: NeoCarouselCard[];
        messageVersion?: number;
        carouselCardType?: number;
    };
};
/** Payment request (`requestPaymentMessage`) as Baileys-Neo builds it. */
export type NeoPaymentRequest = {
    /** Amount x 1000 */
    amount?: number;
    /** ISO 4217 code, default `'IDR'` */
    currency?: string;
    /** Requested from (JID), default `'0@s.whatsapp.net'` */
    from?: string;
    /** Expiry timestamp in seconds */
    expiry?: number;
    /** Note text */
    note?: string;
    /** Sticker note instead of text */
    sticker?: {
        stickerMessage: proto.Message.IStickerMessage;
    };
    background?: proto.IPaymentBackground;
    /** Proto name of `amount` */
    amount1000?: number;
    /** Proto name of `currency` */
    currencyCodeIso4217?: string;
    /** Proto name of `from` */
    requestFrom?: string;
    /** Proto name of `expiry` */
    expiryTimestamp?: number;
    /** Proto note (used when `note` and `sticker` are not set) */
    noteMessage?: proto.IMessage;
};
/** Product message (`productMessage`) with native flow buttons. */
export type NeoProductMessage = {
    title?: string;
    description?: string;
    thumbnail?: Buffer | WAMediaPayloadURL;
    productId?: string;
    retailerId?: string;
    url?: string;
    body?: string;
    footer?: string;
    buttons?: NativeFlowButton[];
    priceAmount1000?: number | null;
    currencyCode?: string;
};
/** One album item: an image or a video (with optional caption and context). */
export type NeoAlbumItem = Extract<AnyMediaMessageContent, {
    image: WAMediaUpload;
} | {
    video: WAMediaUpload;
}>;
/** Event message (`eventMessage`) as Baileys-Neo builds it. */
export type NeoEventMessage = {
    name: string;
    description?: string;
    location?: WALocationMessage;
    joinLink?: string;
    /** Start time (number or numeric string); default now */
    startTime?: number | string;
    /** End time (number or numeric string); default start + 1 hour */
    endTime?: number | string;
    isCanceled?: boolean;
    extraGuestsAllowed?: boolean;
};
/** Poll result snapshot (`pollResultMessage`). */
export type NeoPollResultMessage = {
    name: string;
    pollVotes: {
        optionName: string;
        optionVoteCount: number | string;
    }[];
};
/** Group status (`groupStatusMessage`): regular content, or a generated `{ message }`. */
export type NeoGroupStatusContent = {
    groupStatusMessage: AnyRegularMessageContent | {
        message: proto.IMessage;
    };
};
/** Content shapes handled by the Baileys-Neo message builders in `sendMessage`. */
export type NeoMessageContent = InteractiveButtonsMessageContent | {
    interactiveMessage: NeoNativeFlowInteractiveMessage | NeoCarouselInteractiveMessage;
} | ({
    requestPaymentMessage: NeoPaymentRequest;
    /** Participant used in the note's quote context */
    sender?: string;
}) | {
    productMessage: NeoProductMessage;
} | ({
    albumMessage: NeoAlbumItem[];
} & Contextable) | ({
    album: NeoAlbumItem[];
} & Contextable) | {
    eventMessage: NeoEventMessage;
} | {
    pollResultMessage: NeoPollResultMessage;
} | NeoGroupStatusContent | StickerPackContent | NeoCommerceAndReplyContent | AiRichContent;
/**
 * Baileys-Neo (NABIL): keep in chat, payment invitation, invoice and interactive replies.
 */
export type NeoCommerceAndReplyContent = {
    /** Keep the message with this key in a chat with disappearing messages. */
    keepInChat: WAMessageKey;
    /** Release a kept message instead. */
    undo?: boolean;
} | {
    paymentInvite: PaymentInviteContent;
} | {
    invoice: InvoiceContent;
} | {
    flowReply: FlowReplySpec;
} | MessageAliasContent;
/** Content for a status that mentions users and groups (`sendStatusMentions`). */
export type StatusMentionContent = AnyMessageContent & {
    /** Text status font (0-8; random when omitted) */
    font?: number;
    /** Text colour as hex (random when omitted) */
    textColor?: string;
    /** Background colour as hex (random when omitted) */
    backgroundColor?: string;
};
export type StatusMentionOptions = {
    /** Pause between mention notices, in ms (default 2000) */
    delayMs?: number;
};
