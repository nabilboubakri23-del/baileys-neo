// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { AdvancedTypeBuilder } from '../Utils/message-compat.js';
import type { HtmlOptions, CodeBlockOptions, CodeBlockV2Options, LatexOptions, LinkOptions, LinkV2Options, RichLink, RichMessageResult, RichQuotedMessage, RichSubMessage, TableOptions, TableV2Options } from '../Utils/rich-messages.js';
/** The fields of each AI rich response kind. */
export interface AiRichKinds {
    table: { title: string; headers: string[]; rows: unknown[][]; options?: TableOptions };
    tableV2: { table: string[]; options?: TableV2Options };
    list: { title: string; items: (unknown | unknown[])[]; options?: TableOptions };
    code: { code: string; options?: CodeBlockOptions };
    codeV2: { code: string; options?: CodeBlockV2Options };
    link: { text: string; links: RichLink[]; options?: LinkOptions };
    linkV2: { text: string; links: RichLink[]; options?: LinkV2Options };
    latex: { options: LatexOptions };
    response: { submessages: RichSubMessage[] };
}
export type AiRichKind = keyof AiRichKinds;
/** One AI rich response: exactly one kind with its fields. */
export type AiRichSpec = { [K in AiRichKind]: { [P in K]: AiRichKinds[K] } }[AiRichKind];
/** `sendMessage` content for an AI rich response, as `Rich.ai` returns it. */
export type AiRichContent = { aiRich: AiRichSpec };
export declare const AI_RICH_KINDS: readonly AiRichKind[];
/** Builds the response for `aiRich` content with the quoted message; 400 for an unknown kind. */
export declare const buildAiRichMessage: (aiRich: AiRichSpec, quoted?: RichQuotedMessage) => RichMessageResult;
/** `Rich.ai`: AI rich response content. */
export declare const ai: Readonly<{
    table: (title: string, headers: (string | number)[], rows: unknown[][], options?: TableOptions) => AiRichContent;
    tableV2: (table: string[], options?: TableV2Options) => AiRichContent;
    list: (title: string, items: (unknown | unknown[])[], options?: TableOptions) => AiRichContent;
    code: (code: string, options?: CodeBlockOptions) => AiRichContent;
    codeV2: (code: string, options?: CodeBlockV2Options) => AiRichContent;
    link: (text: string, links: RichLink[], options?: LinkOptions) => AiRichContent;
    linkV2: (text: string, links: RichLink[], options?: LinkV2Options) => AiRichContent;
    latex: (options: LatexOptions) => AiRichContent;
    /** An HTML page in the bubble; `title` is the heading above it. */
    html: (html: string, options?: HtmlOptions & { title?: string }) => AiRichContent;
    response: (submessages: RichSubMessage[]) => AiRichContent;
}>;
/** Spec builders for `sendAdvancedMessage` html, table and code. */
export declare const AI_SPECS: Readonly<Record<'html' | 'table' | 'code', AdvancedTypeBuilder>>;
