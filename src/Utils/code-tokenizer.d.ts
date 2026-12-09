// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Types for the single code tokenizer behind tokenizeCode, tokenizeCodeV2 and AIRich.tokenizer.
// The public tokenizers keep their own declarations; this module types the shared implementation.
import type { CodeBlockToken, CodeHighlightTypeValue, RichCodeLanguage, UnifiedCodeBlockToken } from './rich-messages.js';

/** The tokenizer a caller picks: the two public tokenizers and the AIRich builder profile. */
export type CodeTokenizerVersion = 'legacy' | 'v2' | 'builder';

/** The token pair returned by the stream profiles (`tokenizeCodeV2`, `AIRich.tokenizer`). */
export interface TokenizedCode {
    codeBlock: CodeBlockToken[];
    unified_codeBlock: UnifiedCodeBlockToken[];
}

export declare const JS_KEYWORDS: Set<string>;
export declare const PYTHON_KEYWORDS: Set<string>;
export declare const GO_KEYWORDS: Set<string>;
export declare const LUA_KEYWORDS: Set<string>;
export declare const BASH_KEYWORDS: Set<string>;
export declare const LANGUAGE_KEYWORDS: Record<string, Set<string>>;
export declare const CodeHighlightType: Record<'DEFAULT' | 'KEYWORD' | 'METHOD' | 'STRING' | 'NUMBER' | 'COMMENT', CodeHighlightTypeValue>;

/** Tokenize `code` with the `legacy` (line) profile: the `tokenizeCode` output. */
export declare function tokenizeCodeCore(code: string, language: RichCodeLanguage | undefined, version: 'legacy'): CodeBlockToken[];
/** Tokenize `code` with a stream profile: the `tokenizeCodeV2` and `AIRich.tokenizer` output. */
export declare function tokenizeCodeCore(code: string, language: RichCodeLanguage | undefined, version: 'v2' | 'builder'): TokenizedCode;
