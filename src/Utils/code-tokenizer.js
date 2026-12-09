// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// One code tokenizer for every rich-response path. The three tokenizers that used to live in
// Utils/rich-messages.js and Builders/index.js (tokenizeCode, tokenizeCodeV2 and AIRich.tokenizer)
// are now profiles of this module: they share the keyword tables, the highlight values, the token
// merge rule and the argument checks, and differ only in the switch a caller picks.
//
//   legacy  line scanner, the original tokenizeCode output
//   v2      stream scanner, the tokenizeCodeV2 output
//   builder stream scanner tuned for AIRich.tokenizer (no block comments, JavaScript keywords only)
//
// The scanner rules are kept exactly as they were per version, because both tokenizers are public
// API and their output is asserted value by value in test/code-tokenizer-parity.test.mjs.
import { Rift } from '../Rift/index.js';

const JS_KEYWORDS = new Set([
	'import', 'export', 'from', 'default', 'as', 'const', 'let', 'var',
	'function', 'class', 'extends', 'new', 'return', 'if', 'else', 'for',
	'while', 'do', 'switch', 'case', 'break', 'continue', 'try', 'catch',
	'finally', 'throw', 'async', 'await', 'yield', 'typeof', 'instanceof',
	'in', 'of', 'delete', 'void', 'true', 'false', 'null', 'undefined',
	'NaN', 'Infinity', 'this', 'super', 'static', 'get', 'set', 'debugger', 'with'
]);

const PYTHON_KEYWORDS = new Set([
	'import', 'from', 'as', 'def', 'class', 'return', 'if', 'elif', 'else',
	'for', 'while', 'break', 'continue', 'try', 'except', 'finally', 'raise',
	'with', 'yield', 'lambda', 'pass', 'del', 'global', 'nonlocal', 'assert',
	'True', 'False', 'None', 'and', 'or', 'not', 'in', 'is', 'async', 'await', 'self', 'print'
]);

const GO_KEYWORDS = new Set([
	'func', 'package', 'import', 'return', 'if', 'else', 'for', 'switch',
	'case', 'break', 'continue', 'type', 'struct', 'interface', 'map', 'chan',
	'go', 'defer', 'const', 'var', 'range', 'true', 'false', 'nil', 'select',
	'default', 'fallthrough'
]);

const LUA_KEYWORDS = new Set([
	'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
	'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
	'then', 'true', 'until', 'while'
]);

const BASH_KEYWORDS = new Set([
	'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'do', 'done',
	'case', 'esac', 'function', 'return', 'exit', 'source', '.', 'export',
	'local', 'readonly', 'unset', 'declare', 'typeset', 'alias', 'unalias',
	'trap', 'break', 'continue', 'shift', 'wait', 'eval', 'exec', 'let',
	'select', 'in', 'until', 'time', '[[', ']]'
]);

const LANGUAGE_KEYWORDS = {
	javascript: JS_KEYWORDS, typescript: JS_KEYWORDS, js: JS_KEYWORDS, ts: JS_KEYWORDS,
	python: PYTHON_KEYWORDS, py: PYTHON_KEYWORDS,
	go: GO_KEYWORDS, golang: GO_KEYWORDS,
	lua: LUA_KEYWORDS,
	bash: BASH_KEYWORDS, sh: BASH_KEYWORDS, shell: BASH_KEYWORDS
};

const NO_KEYWORDS = new Set();

const CodeHighlightType = { DEFAULT: 0, KEYWORD: 1, METHOD: 2, STRING: 3, NUMBER: 4, COMMENT: 5 };
const HIGHLIGHT_TYPE_NAME = { 0: 'DEFAULT', 1: 'KEYWORD', 2: 'METHOD', 3: 'STR', 4: 'NUMBER', 5: 'COMMENT' };

// Baileys-Neo (NABIL): the same 400 the generators raise, so a wrong call names the argument
const fail = (fn, message) => {
	throw new Rift('INVALID_ARGUMENT', `${fn}: ${message}`, { operation: fn });
};
const assertText = (fn, name, value) => {
	if (typeof value !== 'string') fail(fn, `${name} must be a string`);
};

const pushToken = (tokens, codeContent, highlightType) => {
	if (!codeContent) return;
	const last = tokens[tokens.length - 1];
	if (last && last.highlightType === highlightType) last.codeContent += codeContent;
	else tokens.push({ codeContent, highlightType });
};

// legacy: the original line scanner, kept byte for byte because tokenizeCode is public API
const scanLines = (codeStr, language) => {
	const keywords = LANGUAGE_KEYWORDS[language] || JS_KEYWORDS;
	const blocks = [];
	const lines = codeStr.split('\n');
	for (let li = 0; li < lines.length; li++) {
		const line = lines[li];
		const isLast = li === lines.length - 1;
		const nl = isLast ? '' : '\n';
		if (!line.trim()) {
			blocks.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: line + nl });
			continue;
		}
		if (line.trim().startsWith('//') || line.trim().startsWith('#')) {
			blocks.push({ highlightType: CodeHighlightType.COMMENT, codeContent: line + nl });
			continue;
		}
		const regex = /(\/\/.*$|#.*$)|(["'`](?:[^"'`\\]|\\.)*["'`])|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_$][\w$]*\b)|([^\s\w$"'`]+)|(\s+)/g;
		let match;
		const tokens = [];
		while ((match = regex.exec(line)) !== null) {
			const val = match[0];
			if (match[1]) tokens.push({ highlightType: CodeHighlightType.COMMENT, codeContent: val });
			else if (match[2]) tokens.push({ highlightType: CodeHighlightType.STRING, codeContent: val });
			else if (match[3]) tokens.push({ highlightType: CodeHighlightType.NUMBER, codeContent: val });
			else if (match[4]) {
				if (keywords.has(val)) tokens.push({ highlightType: CodeHighlightType.KEYWORD, codeContent: val });
				else {
					const after = line.slice(regex.lastIndex).trimStart();
					if (after.startsWith('(')) tokens.push({ highlightType: CodeHighlightType.METHOD, codeContent: val });
					else tokens.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: val });
				}
			} else tokens.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: val });
		}
		if (tokens.length === 0) { blocks.push({ highlightType: CodeHighlightType.DEFAULT, codeContent: line + nl }); continue; }
		const merged = [];
		for (const t of tokens) {
			const prev = merged.length > 0 ? merged[merged.length - 1] : undefined;
			if (prev && prev.highlightType === t.highlightType) { prev.codeContent += t.codeContent; }
			else merged.push({ ...t });
		}
		if (merged.length > 0) merged[merged.length - 1].codeContent += nl;
		blocks.push(...merged);
	}
	return blocks;
};

// stream: one scanner, two profiles; the flags are the only thing that differs between the
// tokenizeCodeV2 and AIRich.tokenizer outputs
const STREAM_PROFILES = {
	v2: {
		blockComments: true,
		hashCommentLanguages: new Set(['python', 'py', 'bash', 'sh', 'shell']),
		numberCharacters: /[0-9.xXa-fA-FeEbBoO_]/,
		keywordsFor: (language) => LANGUAGE_KEYWORDS[language] || JS_KEYWORDS,
		validates: 'tokenizeCodeV2'
	},
	builder: {
		blockComments: false,
		hashCommentLanguages: null,
		numberCharacters: /[0-9.]/,
		keywordsFor: (language) => (language === 'javascript' ? JS_KEYWORDS : NO_KEYWORDS),
		// AIRich.tokenizer never checked its argument and callers may rely on that; a number or
		// undefined still scans as empty instead of throwing, exactly as before this module existed
		validates: null
	}
};

const scanStream = (code, language, profile) => {
	const keywords = profile.keywordsFor(language);
	const tokens = [];
	let i = 0;
	const n = code.length;
	const isWordStart = (c) => /[a-zA-Z_$]/.test(c);
	const isWord = (c) => /[a-zA-Z0-9_$]/.test(c);
	while (i < n) {
		const c = code[i];
		if (/\s/.test(c)) {
			const s = i;
			while (i < n && /\s/.test(code[i])) i++;
			pushToken(tokens, code.slice(s, i), CodeHighlightType.DEFAULT);
			continue;
		}
		if (c === '/' && code[i + 1] === '/') {
			const s = i;
			i += 2;
			while (i < n && code[i] !== '\n') i++;
			pushToken(tokens, code.slice(s, i), CodeHighlightType.COMMENT);
			continue;
		}
		if (profile.blockComments && c === '/' && code[i + 1] === '*') {
			const s = i;
			i += 2;
			while (i < n - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
			i += 2;
			pushToken(tokens, code.slice(s, i), CodeHighlightType.COMMENT);
			continue;
		}
		if (c === '#' && profile.hashCommentLanguages?.has(language)) {
			const s = i;
			i++;
			while (i < n && code[i] !== '\n') i++;
			pushToken(tokens, code.slice(s, i), CodeHighlightType.COMMENT);
			continue;
		}
		if (c === '"' || c === "'" || c === '`') {
			const s = i;
			const quote = c;
			i++;
			while (i < n) {
				if (code[i] === '\\' && i + 1 < n) i += 2;
				else if (code[i] === quote) { i++; break; }
				else i++;
			}
			pushToken(tokens, code.slice(s, i), CodeHighlightType.STRING);
			continue;
		}
		if (/[0-9]/.test(c)) {
			const s = i;
			while (i < n && profile.numberCharacters.test(code[i])) i++;
			pushToken(tokens, code.slice(s, i), CodeHighlightType.NUMBER);
			continue;
		}
		if (isWordStart(c)) {
			const s = i;
			while (i < n && isWord(code[i])) i++;
			const word = code.slice(s, i);
			let type = CodeHighlightType.DEFAULT;
			if (keywords.has(word)) type = CodeHighlightType.KEYWORD;
			else {
				let j = i;
				while (j < n && /\s/.test(code[j])) j++;
				if (code[j] === '(') type = CodeHighlightType.METHOD;
			}
			pushToken(tokens, word, type);
			continue;
		}
		pushToken(tokens, c, CodeHighlightType.DEFAULT);
		i++;
	}
	return tokens;
};

/**
 * Tokenize code with the tokenizer a caller asks for.
 *
 * `legacy` returns the flat block list of `tokenizeCode`; `v2` and `builder` return the
 * `{ codeBlock, unified_codeBlock }` pair of `tokenizeCodeV2` and `AIRich.tokenizer`.
 */
const tokenizeCodeCore = (codeStr, language = 'javascript', version = 'legacy') => {
	if (version === 'legacy') {
		assertText('tokenizeCode', 'code', codeStr);
		return scanLines(codeStr, language);
	}
	const profile = STREAM_PROFILES[version];
	if (!profile) fail('tokenizeCodeCore', `unknown tokenizer version ${version}`);
	if (profile.validates) assertText(profile.validates, 'code', codeStr);
	const codeBlock = scanStream(codeStr, language, profile);
	return {
		codeBlock,
		unified_codeBlock: codeBlock.map((token) => ({
			content: token.codeContent,
			type: HIGHLIGHT_TYPE_NAME[token.highlightType] || 'DEFAULT'
		}))
	};
};

export {
	tokenizeCodeCore,
	CodeHighlightType,
	JS_KEYWORDS,
	PYTHON_KEYWORDS,
	GO_KEYWORDS,
	LUA_KEYWORDS,
	BASH_KEYWORDS,
	LANGUAGE_KEYWORDS
};
