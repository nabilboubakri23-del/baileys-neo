// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { WAMessageKey } from '../Types/index.js';
/** Highlight types of a code block token. */
export declare const CodeHighlightType: {
    readonly DEFAULT: 0;
    readonly KEYWORD: 1;
    readonly METHOD: 2;
    readonly STRING: 3;
    readonly NUMBER: 4;
    readonly COMMENT: 5;
};
export type CodeHighlightTypeValue = (typeof CodeHighlightType)[keyof typeof CodeHighlightType];
/** Submessage types of an AI rich response. */
export declare const RichSubMessageType: {
    readonly UNKNOWN: 0;
    readonly GRID_IMAGE: 1;
    readonly TEXT: 2;
    readonly INLINE_IMAGE: 3;
    readonly TABLE: 4;
    readonly CODE: 5;
    readonly DYNAMIC: 6;
    readonly MAP: 7;
    readonly LATEX: 8;
    readonly CONTENT_ITEMS: 9;
};
export declare const JS_KEYWORDS: Set<string>;
export declare const PYTHON_KEYWORDS: Set<string>;
export declare const GO_KEYWORDS: Set<string>;
export declare const LUA_KEYWORDS: Set<string>;
export declare const BASH_KEYWORDS: Set<string>;
/** Keyword sets by language name and alias (javascript/js/ts, python/py, go/golang, lua, bash/sh/shell). */
export declare const LANGUAGE_KEYWORDS: Record<string, Set<string>>;
/** Languages with keyword highlighting; any other name falls back to JavaScript keywords. */
export type RichCodeLanguage = 'javascript' | 'typescript' | 'js' | 'ts' | 'python' | 'py' | 'go' | 'golang' | 'lua' | 'bash' | 'sh' | 'shell' | (string & {});
export type CodeBlockToken = {
    highlightType: CodeHighlightTypeValue;
    codeContent: string;
};
export type UnifiedCodeBlockToken = {
    content: string;
    type: 'DEFAULT' | 'KEYWORD' | 'METHOD' | 'STR' | 'NUMBER' | 'COMMENT';
};
/** The message a rich response is quoting. A `WAMessage` fits. */
export type RichQuotedMessage = {
    key?: WAMessageKey | proto.IMessageKey | null;
    message?: proto.IMessage | null;
    sender?: string;
};
/** A generated rich message and the id to relay it with. */
export type RichMessageResult = {
    message: proto.IMessage;
    messageId: string;
};
export type RichSubMessage = proto.IAIRichResponseSubMessage;
export type TableOptions = {
    headerText?: string;
    footer?: string;
};
export type TableV2Options = TableOptions & {
    title?: string;
    text?: string;
};
export type CodeBlockOptions = {
    title?: string;
    footer?: string;
    language?: RichCodeLanguage;
};
export type CodeBlockV2Options = Omit<CodeBlockOptions, 'title'> & {
    title?: string;
    text?: string;
};
/** A link: a URL, or a URL with a display name (and V2 source info). */
export type RichLink = string | {
    url: string;
    displayName?: string;
    sourceDisplayName?: string;
    sourceSubtitle?: string;
};
export type LinkCitation = {
    sourceTitle?: string;
    sourceQuery?: string;
    faviconCdnUrl?: string;
    citationNumber?: number;
};
export type LinkProof = {
    version?: number;
    useCase?: number;
    signature?: string | Uint8Array;
    certificateChain?: (string | Uint8Array)[];
};
export type LinkOptions = {
    footer?: string;
    botJid?: string;
    forwardingScore?: number;
    citations?: LinkCitation[];
    proofs?: LinkProof[];
};
export type LinkV2Options = {
    footer?: string;
    /** Search engine label, default `'MAME'` */
    searchEngine?: string;
};
export type LatexExpression = {
    latexExpression: string;
    url?: string;
    width?: number;
    height?: number;
    fontHeight?: number;
    imageTopPadding?: number;
    imageLeadingPadding?: number;
    imageBottomPadding?: number;
    imageTrailingPadding?: number;
};
export type LatexOptions = {
    text?: string;
    expressions: LatexExpression[];
    headerText?: string;
    footer?: string;
};
/** Renders one LaTeX expression to a PNG. */
export type RenderLatexToPng = (latexExpression: string) => Promise<{
    buffer: Buffer;
    width: number;
    height: number;
}>;
/** Uploads the rendered PNG and returns where it lives. */
export type LatexUploadFunction = (buffer: Buffer, mediaType: 'image') => Promise<{
    url?: string;
    directPath?: string;
}>;
/** A unified response captured from a received AI message, ready to resend. */
export type CapturedUnifiedResponse = {
    unifiedResponse: {
        data: string;
    };
    submessages: RichSubMessage[];
    contextInfo: proto.IContextInfo;
};
export type TableMetadataV2 = {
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
export declare const tokenizeCode: (codeStr: string, language?: RichCodeLanguage) => CodeBlockToken[];
export declare const tokenizeCodeV2: (code: string, language?: RichCodeLanguage) => {
    codeBlock: CodeBlockToken[];
    unified_codeBlock: UnifiedCodeBlockToken[];
};
export declare const buildRichContextInfo: (quoted?: RichQuotedMessage) => proto.IContextInfo;
export declare const buildBotForwardedMessage: (submessages: RichSubMessage[], contextInfo: proto.IContextInfo, unifiedResponse?: {
    data: string;
}) => proto.IMessage;
export declare const generateTableContent: (title: string, headers: string[], rows: unknown[][], quoted?: RichQuotedMessage, options?: TableOptions) => RichMessageResult;
/**
 * @param table `[title, 'h1|h2', 'a|b;;c|d', ...]`: title, header row, then rows (`|` or `,` between cells, `;;` between rows)
 */
export declare const generateTableContentV2: (table: string[], quoted?: RichQuotedMessage, options?: TableV2Options) => RichMessageResult;
export declare const generateListContent: (title: string, items: (unknown | unknown[])[], quoted?: RichQuotedMessage, options?: TableOptions) => RichMessageResult;
export declare const generateCodeBlockContent: (code: string, quoted?: RichQuotedMessage, options?: CodeBlockOptions) => RichMessageResult;
export declare const generateCodeBlockContentV2: (code: string, quoted?: RichQuotedMessage, options?: CodeBlockV2Options) => RichMessageResult;
export declare const generateLinkContent: (text: string, links: RichLink[], quoted?: RichQuotedMessage, options?: LinkOptions) => RichMessageResult;
export declare const generateLinkContentV2: (text: string, links: RichLink[], quoted?: RichQuotedMessage, options?: LinkV2Options) => RichMessageResult;
/** Options of `generateHtmlContent`: a heading above the page, a footer under it, and the https origins the page may load from. */
export type HtmlOptions = { footer?: string; headerText?: string; trustedSources?: string[] };
/** A rich response whose section is an HTML page; `title` becomes the heading submessage. */
export declare const generateHtmlContent: (html: string, title?: string, quoted?: RichQuotedMessage, options?: HtmlOptions) => RichMessageResult;
export declare const generateRichMessageContent: (submessages: RichSubMessage[], quoted?: RichQuotedMessage) => RichMessageResult;
export declare const generateUnifiedResponseContent: (quoted: RichQuotedMessage | undefined, captured: CapturedUnifiedResponse) => RichMessageResult;
/** Pull the unified response out of a received AI rich message; `null` when it has none. */
export declare const captureUnifiedResponse: (msg: proto.IMessage | null | undefined) => CapturedUnifiedResponse | null;
export declare const generateLatexContent: (quoted: RichQuotedMessage | undefined, options: LatexOptions) => RichMessageResult;
export declare const generateLatexImageContent: (quoted: RichQuotedMessage | undefined, options: LatexOptions, uploadFn: LatexUploadFunction, renderLatexToPng: RenderLatexToPng) => Promise<RichMessageResult>;
export declare const generateLatexInlineImageContent: (quoted: RichQuotedMessage | undefined, options: LatexOptions, uploadFn: LatexUploadFunction, renderLatexToPng: RenderLatexToPng) => Promise<RichMessageResult>;
export declare const toTableMetadataV2: (arr: string[]) => TableMetadataV2;
