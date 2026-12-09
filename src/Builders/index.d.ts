// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from 'protococktail';
import type { MessageGenerationOptionsFromContent, MessageRelayOptions, NativeFlowButtonIcon, WAMediaUpload, WAMediaUploadFunction, WAMessage } from '../Types/index.js';
import type { CodeBlockToken, UnifiedCodeBlockToken } from '../Utils/rich-messages.js';
/** Version of the chainable builder API. */
export declare const BUILDER_VERSION = "4.5";
/**
 * The socket members the builders use. A `WASocket` fits: builders then send through its
 * `sendPreparedMessage`; a client with only `relayMessage` is relayed to directly.
 */
export type BuilderSocket = {
    waUploadToServer: WAMediaUploadFunction;
    relayMessage: (jid: string, message: proto.IMessage, options: MessageRelayOptions) => Promise<string>;
    sendPreparedMessage?: (jid: string, message: proto.IMessage | WAMessage, options?: Partial<MessageRelayOptions>) => Promise<WAMessage>;
};
/** Options for `build` / `send` of the message builders (generation and relay options). */
export type BuilderSendOptions = Partial<MessageGenerationOptionsFromContent> & Partial<MessageRelayOptions>;
export type InlineEntityType = 'hyperlink' | 'citation' | 'latex';
export type ExtractedInlineEntity = {
    type: 'hyperlink';
    ie: {
        key: string;
        text: string;
        url: string;
    };
} | {
    type: 'citation';
    ie: {
        reference_id: number;
        key: string;
        text: string;
        url: string;
    };
} | {
    type: 'latex';
    ie: {
        key: string;
        text: string;
        url: string;
        width: string | null;
        height: string | null;
        font_height: string | null;
        padding: string | null;
    };
};
export type ExtractIEOptions = {
    /** Set false to return the text untouched. Default true */
    extract?: boolean;
    /** `[text](url)` links. Default true */
    hyperlink?: boolean;
    /** `[](url)` citations. Default true */
    citation?: boolean;
    /** `[text|width|height|font_height|padding]<url>` LaTeX images. Default true */
    latex?: boolean;
};
/** Extract inline entities (links, citations, LaTeX) from markdown-like text. */
export declare function extractIE(text: string, options?: ExtractIEOptions): {
    text: string;
    ie: ExtractedInlineEntity[];
};
export type ResizeFit = 'cover' | 'fill' | 'inside' | 'contain';
/** Base of the chainable builders: title, subtitle, body, footer, context info and extra payload. */
export declare class BaseBuilder {
    protected _title: string;
    protected _subtitle: string;
    protected _body: string;
    protected _footer: string;
    protected _contextInfo: proto.IContextInfo;
    protected _extraPayload: Record<string, unknown>;
    constructor();
    setTitle(title: string): this;
    setSubtitle(subtitle: string): this;
    setBody(body: string): this;
    setFooter(footer: string): this;
    setContextInfo(obj: proto.IContextInfo): this;
    /** Extra fields merged at the root of the generated message. */
    addPayload(obj: Record<string, unknown>): this;
    /** Resize an image to PNG with sharp, or @napi-rs/image when sharp is not installed. */
    static resize(buffer: Buffer, x: number, y: number, fit?: ResizeFit): Promise<Buffer>;
    /** Fetch a URL into a Buffer; with `{ silent: true }` a failure returns an empty Buffer. */
    static fetchBuffer(url: string | URL, options?: RequestInit, config?: {
        silent?: boolean;
    }): Promise<Buffer>;
}
/** Extra params merged into a button's `buttonParamsJson` (and `icon`, normalized upper-case). */
export type ButtonOptions = {
    icon?: NativeFlowButtonIcon;
    [param: string]: unknown;
};
/** Media options merged into `setImage` / `setVideo` / `setDocument` (e.g. `mimetype`, `fileName`). */
export type ButtonMediaOptions = {
    mimetype?: string;
    fileName?: string;
    caption?: string;
    [key: string]: unknown;
};
/** Shapes of `Button.paramsList`: the message params native flow buttons understand. */
export type ButtonParamsList = {
    limited_time_offer: {
        text: 'string';
        url: 'string';
        copy_code: 'string';
        expiration_time: 'number';
    };
    bottom_sheet: {
        in_thread_buttons_limit: 'number';
        divider_indices: ['number'];
        list_title: 'string';
        button_title: 'string';
    };
    tap_target_configuration: {
        title: 'string';
        description: 'string';
        canonical_url: 'string';
        domain: 'string';
        buttonIndex: 'number';
    };
};
/** A native flow card as `Button.toCard()` returns it (usable as a `Carousel` card). */
export type NativeFlowCard = proto.Message.IInteractiveMessage & {
    body: {
        text: string;
    };
    footer: {
        text: string;
    };
    header: proto.Message.InteractiveMessage.IHeader & {
        title: string;
        subtitle: string;
        hasMediaAttachment: boolean;
    };
    nativeFlowMessage: {
        messageParamsJson: string;
        buttons: {
            name: string;
            buttonParamsJson: string;
        }[];
    };
};
/** Native flow (interactive) message builder: replies, links, copy, call, lists and more. */
/** @deprecated Use `Rich.buttons / Rich.list` with `sock.sendMessage`; planned for removal in v4 (docs/MIGRATING-TO-RICH.md). */
export declare class Button extends BaseBuilder {
    #private;
    /** Message params understood by native flow (limited time offer, bottom sheet, tap target). */
    static paramsList: ButtonParamsList;
    protected _buttons: {
        name: string;
        buttonParamsJson: string;
        icon?: NativeFlowButtonIcon;
    }[];
    protected _data: Record<string, unknown> | undefined;
    protected _params: Record<string, unknown>;
    constructor(client: BuilderSocket);
    /** Header video: a URL or a Buffer. */
    setVideo(path: string | Buffer, options?: ButtonMediaOptions): this;
    /** Header image: a URL or a Buffer. */
    setImage(path: string | Buffer, options?: ButtonMediaOptions): this;
    /** Header document: a URL or a Buffer. */
    setDocument(path: string | Buffer, options?: ButtonMediaOptions): this;
    /** Raw header media content, e.g. `{ image: { url } }`. */
    setMedia(obj: {
        image?: WAMediaUpload;
        video?: WAMediaUpload;
        document?: WAMediaUpload;
        [key: string]: unknown;
    }): this;
    clearButtons(): this;
    /** `messageParamsJson` of the native flow message (see `Button.paramsList`). */
    setParams(obj: Record<string, unknown>): this;
    /** Any native flow button by name; params may be an object or a JSON string. */
    addButton(name: string, params: string | Record<string, unknown>): this;
    /** Start a list menu (single_select). Follow with `makeSection` and `makeRow`. */
    addSelection(title: string, options?: ButtonOptions): this;
    /** Add a section to the current list menu. */
    makeSection(title?: string, highlight_label?: string): this;
    /** Add a row to the current section. */
    makeRow(header?: string, title?: string, description?: string, id?: string): this;
    addReply(display_text?: string, id?: string, options?: ButtonOptions): this;
    addCall(display_text?: string, id?: string, options?: ButtonOptions): this;
    addReminder(display_text?: string, id?: string, options?: ButtonOptions): this;
    addCancelReminder(display_text?: string, id?: string, options?: ButtonOptions): this;
    addAddress(display_text?: string, id?: string, options?: ButtonOptions): this;
    addLocation(options?: ButtonOptions): this;
    addUrl(display_text?: string, url?: string, webview_interaction?: boolean, options?: ButtonOptions): this;
    addCopy(display_text?: string, copy_code?: string, options?: ButtonOptions): this;
    /** The card (header media uploaded), e.g. for a `Carousel`. */
    toCard(): Promise<NativeFlowCard>;
    build(jid: string, options?: BuilderSendOptions): Promise<WAMessage>;
    /** Build and relay; resolves to the sent message. */
    send(jid: string, options?: BuilderSendOptions): Promise<WAMessage>;
}
/** A classic button (`buttonsMessage`). */
export type ClassicButton = proto.Message.ButtonsMessage.IButton;
/** Classic buttons message builder (`buttonsMessage`). */
/** @deprecated Use `Rich.buttons` with `sock.sendMessage`; planned for removal in v4 (docs/MIGRATING-TO-RICH.md). */
export declare class ButtonV2 extends BaseBuilder {
    #private;
    protected _image: string | Buffer | undefined;
    protected _data: Record<string, unknown> | undefined;
    protected _buttons: ClassicButton[];
    constructor(client: BuilderSocket);
    /** Add a reply button; the id defaults to a random UUID. */
    addButton(displayText?: string, buttonId?: string): this;
    addRawButton(obj: ClassicButton): this;
    /** Location header thumbnail: a URL or a Buffer (resized to 300x300). */
    setThumbnail(path: string | Buffer): this;
    /** Raw header fields merged into the buttons message (replaces the location header). */
    setMedia(obj: Partial<proto.Message.IButtonsMessage>): this;
    build(jid: string, options?: BuilderSendOptions): Promise<WAMessage>;
    /** Build and relay; resolves to the sent message. Needs at least one button. */
    send(jid: string, options?: BuilderSendOptions): Promise<WAMessage>;
}
/** A carousel card: an interactive message whose header has media. */
export type CarouselCard = proto.Message.IInteractiveMessage & {
    header: proto.Message.InteractiveMessage.IHeader & {
        hasMediaAttachment: boolean;
    };
};
/** Carousel (interactive message with cards) builder. */
/** @deprecated Use `Rich.carousel` with `sock.sendMessage`; planned for removal in v4 (docs/MIGRATING-TO-RICH.md). */
export declare class Carousel extends BaseBuilder {
    #private;
    protected _cards: CarouselCard[];
    constructor(client: BuilderSocket);
    /** Add one card or several; each needs media in its header (`hasMediaAttachment: true`). */
    addCard(card: CarouselCard | CarouselCard[]): this;
    build(jid: string, options?: BuilderSendOptions): WAMessage;
    /** Build and relay; resolves to the sent message. */
    send(jid: string, options?: BuilderSendOptions): Promise<WAMessage>;
}
/** Layout names of GenAI view models (`GenAI{name}LayoutViewModel`). */
export type AIRichLayoutName = 'Single' | 'HScroll' | 'ActionRow' | (string & {});
/** A GenAI primitive: `__typename` plus its fields. */
export type GenAIPrimitive = {
    __typename: string;
    [field: string]: unknown;
};
export type AIRichLayout<T extends GenAIPrimitive | GenAIPrimitive[] = GenAIPrimitive | GenAIPrimitive[]> = {
    view_model: (T extends unknown[] ? {
        primitives: T;
    } : {
        primitive: T;
    }) & {
        __typename: string;
    };
};
export type AIRichTextOptions = {
    hyperlink?: boolean;
    citation?: boolean;
    latex?: boolean;
};
export type AIRichSource = {
    url?: string;
    source_url?: string;
    title?: string;
    source_title?: string;
    display_name?: string;
    subtitle?: string;
    source_subtitle?: string;
    source_type?: string;
    favicon?: string;
    faviconCDNURL?: string;
};
export type AIRichReel = {
    username?: string;
    title?: string;
    reels_title?: string;
    profileIconUrl?: string;
    profile_url?: string;
    thumbnailUrl?: string;
    thumbnail?: string;
    videoUrl?: string;
    url?: string;
    likes_count?: number;
    like?: number;
    shares_count?: number;
    share?: number;
    view_count?: number;
    view?: number;
    reel_source?: string;
    source?: string;
    is_verified?: boolean;
    verified?: boolean;
};
export type AIRichProduct = {
    title?: string;
    brand?: string;
    price?: string;
    sale_price?: string;
    product_url?: string;
    url?: string;
    image_url?: string;
    image?: string;
    icon_url?: string;
    icon?: string;
};
export type AIRichPost = {
    title?: string;
    subtitle?: string;
    username?: string;
    profile_picture_url?: string;
    profile_url?: string;
    is_verified?: boolean;
    verified?: boolean;
    thumbnail_url?: string;
    thumbnail?: string;
    post_caption?: string;
    caption?: string;
    likes_count?: number;
    like?: number;
    comments_count?: number;
    comment?: number;
    shares_count?: number;
    share?: number;
    post_url?: string;
    url?: string;
    post_deeplink?: string;
    deeplink?: string;
    source_app?: string;
    source?: string;
    footer_label?: string;
    footer?: string;
    footer_icon?: string;
    icon?: string;
    orientation?: 'LANDSCAPE' | 'PORTRAIT' | (string & {});
    post_type?: 'VIDEO' | 'IMAGE' | (string & {});
};
export type AIRichBuildOptions = {
    /** Mark as forwarded from an AI bot. Default true */
    forwarded?: boolean;
    /** Include the base64 unified response. Default true */
    includesUnifiedResponse?: boolean;
    /** Include the submessages. Default true */
    includesSubmessages?: boolean;
    /** Message (or raw message content) to quote */
    quoted?: WAMessage | proto.IMessage;
    quotedParticipant?: string;
};
export type AIRichTableMetadata = {
    title: string;
    rows: {
        items: string[];
        isHeading?: true;
    }[];
    unified_rows: {
        is_header: boolean;
        cells: string[];
    }[];
};
/** AI rich response builder (`botForwardedMessage` styled like Meta AI replies). */
/** @deprecated Use `Rich.ai` with `sock.sendMessage`; planned for removal in v4 (docs/MIGRATING-TO-RICH.md). */
export declare class AIRich extends BaseBuilder {
    #private;
    protected _submessages: proto.IAIRichResponseSubMessage[];
    protected _sections: AIRichLayout[];
    protected _richResponseSources: Record<string, unknown>[];
    constructor(client: BuilderSocket);
    /** Build a `GenAI{name}LayoutViewModel`: one primitive (object) or several (array). */
    static newLayout<T extends GenAIPrimitive | GenAIPrimitive[]>(name: AIRichLayoutName, data: T): AIRichLayout<T>;
    /** Tokenize code for `unified_codeBlock` / `codeBlock`. */
    static tokenizer(code: string, lang?: string): {
        codeBlock: CodeBlockToken[];
        unified_codeBlock: UnifiedCodeBlockToken[];
    };
    /** Convert a nested string array (header row first) into table metadata. */
    static toTableMetadata(arr: string[][]): AIRichTableMetadata;
    addSubmessage(submessage: proto.IAIRichResponseSubMessage | proto.IAIRichResponseSubMessage[]): this;
    addSection(section: AIRichLayout | AIRichLayout[]): this;
    /** Markdown text with `[text](url)` links, `[](url)` citations and LaTeX. */
    addText(text: string, options?: AIRichTextOptions): this;
    addCode(code: string, language?: string): this;
    /** Table from a nested string array, header row first. */
    addTable(table: string[][]): this;
    addSource(sources?: AIRichSource | AIRichSource[]): this;
    addReels(reelsItems?: AIRichReel | AIRichReel[]): this;
    addImage(imageUrl: string | string[]): this;
    /** Video URL(s), optionally `url|durationSeconds`. */
    addVideo(videoUrl: string | string[]): this;
    addProduct(data?: AIRichProduct | AIRichProduct[]): this;
    addPost(data?: AIRichPost | AIRichPost[]): this;
    addTip(text: string): this;
    addSuggest(suggestion: string | string[]): this;
    /** The message content (not yet sent). */
    build(options?: AIRichBuildOptions): proto.IMessage;
    /** Build and relay; resolves to the message id. */
    send(jid: string, options?: AIRichBuildOptions & Partial<MessageRelayOptions>): Promise<string>;
}
declare const _default: {
    BUILDER_VERSION: typeof BUILDER_VERSION;
    BaseBuilder: typeof BaseBuilder;
    Button: typeof Button;
    ButtonV2: typeof ButtonV2;
    Carousel: typeof Carousel;
    AIRich: typeof AIRich;
    extractIE: typeof extractIE;
};
export default _default;
