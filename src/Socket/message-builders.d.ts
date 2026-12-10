// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { AnyMessageContent, GroupMetadata, InteractiveButtonsMessageContent, MessageRelayOptions, NeoCarouselInteractiveMessage, NeoMessageContent, NeoNativeFlowInteractiveMessage, SocketConfig, StatusMentionContent, StatusMentionOptions, WAMediaUploadFunction, WAMessage } from '../Types/index.js';
/** Content types `sendMessage` hands to the message builders. */
export type MessageBuilderType = 'PAYMENT' | 'PRODUCT' | 'INTERACTIVE_BUTTONS' | 'CAROUSEL' | 'INTERACTIVE' | 'ALBUM' | 'EVENT' | 'POLL_RESULT' | 'GROUP_STORY' | 'AI_RICH';
/** The socket members the builders call. */
export type MessageBuildersSocket = {
    authState: {
        creds: {
            me?: {
                id: string;
            } | null;
        };
    };
    groupMetadata: (jid: string) => Promise<GroupMetadata>;
};
type Quoted = WAMessage | undefined;
type ContentOf<K extends PropertyKey> = Extract<NeoMessageContent, Record<K, unknown>>;
/**
 * Builds the interactive, carousel, product, payment, album, event, poll result and group story
 * messages `sendMessage` detects, and posts statuses that mention users and groups.
 * One instance lives on the socket as `sock.messageBuilders`.
 */
export declare class MessageBuilders {
    relayMessage: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>;
    /** The socket's single send step; the handlers relay through it when it is set. */
    sendPreparedMessage?: (jid: string, message: proto.IMessage | WAMessage, options?: Partial<MessageRelayOptions>) => Promise<WAMessage>;
    waUploadToServer: WAMediaUploadFunction;
    config: SocketConfig;
    sock: MessageBuildersSocket;
    constructor(waUploadToServer: WAMediaUploadFunction, relayMessageFn: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>, config: SocketConfig, sock: MessageBuildersSocket, sendPreparedMessageFn?: (jid: string, message: proto.IMessage | WAMessage, options?: Partial<MessageRelayOptions>) => Promise<WAMessage>);
    /** Relay a built WAMessage through `sendPreparedMessage` (or `relayMessage`) and resolve to it. */
    relay(jid: string, msg: WAMessage, options?: Partial<MessageRelayOptions>): Promise<WAMessage>;
    /** Which builder handles the content, or `null` for the regular send path. */
    detectType(content: AnyMessageContent | Record<string, unknown>): MessageBuilderType | null;
    handlePayment(content: ContentOf<'requestPaymentMessage'>, quoted?: Quoted): Promise<proto.IMessage>;
    handleProduct(content: ContentOf<'productMessage'>, jid?: string, quoted?: Quoted): Promise<proto.IMessage>;
    handleInteractive(content: {
        interactiveMessage: NeoNativeFlowInteractiveMessage;
    }, jid?: string, quoted?: Quoted): Promise<proto.IMessage>;
    handleInteractiveButtons(content: InteractiveButtonsMessageContent, jid?: string, quoted?: Quoted): Promise<proto.IMessage>;
    handleCarousel(content: {
        interactiveMessage: NeoCarouselInteractiveMessage;
    }, jid?: string, quoted?: Quoted): Promise<proto.IMessage>;
    /** Sends the album parent and every item; returns the parent message. */
    handleAlbum(content: ContentOf<'albumMessage'> | ContentOf<'album'>, jid: string, quoted?: Quoted): Promise<WAMessage>;
    handleEvent(content: ContentOf<'eventMessage'>, jid: string, quoted?: Quoted): Promise<WAMessage>;
    handlePollResult(content: ContentOf<'pollResultMessage'>, jid: string, quoted?: Quoted): Promise<WAMessage>;
    /** Posts a group status; resolves to the relayed message id. */
    /** Resolves to the message id (a WAMessage in v3). */
    /** `Rich.ai` content, built with the quoted message and sent in one step. */
    handleAiRich(content: ContentOf<'aiRich'>, jid: string, quoted?: Quoted): Promise<WAMessage>;
    handleGroupStory(content: ContentOf<'groupStatusMessage'>, jid: string, quoted?: Quoted, options?: Record<string, unknown>): Promise<string>;
    /**
     * Post a status and mention users (PN or LID) and groups in it.
     * Group members come from `cachedGroupMetadata` when it is set.
     */
    sendStatusWhatsApp(content: StatusMentionContent, jids?: string[], options?: StatusMentionOptions): Promise<WAMessage>;
}
export {};
