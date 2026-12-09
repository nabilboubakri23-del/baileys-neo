// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// The three code tokenizers are now profiles of one implementation (src/Utils/code-tokenizer.js).
// This suite pins every one of them against a baseline captured from the code before the
// unification, so a shared scanner can never quietly change what a public tokenizer returns.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AIRich, CodeHighlightType, tokenizeCode, tokenizeCodeV2 } from '../src/index.js'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
const baseline = JSON.parse(readFileSync(new URL('./fixtures/code-tokenizer-baseline.json', import.meta.url), 'utf8'))
const name = (testCase) => `${testCase.language ?? 'default language'} / ${testCase.snippet}`

// 1 every baseline case, on all three tokenizers
for (const testCase of baseline.cases) {
	const language = testCase.language === null ? undefined : testCase.language
	assert.deepEqual(tokenizeCode(testCase.code, language), testCase.legacy, `tokenizeCode output changed: ${name(testCase)}`)
	assert.deepEqual(tokenizeCodeV2(testCase.code, language), testCase.v2, `tokenizeCodeV2 output changed: ${name(testCase)}`)
	assert.deepEqual(AIRich.tokenizer(testCase.code, language), testCase.builder, `AIRich.tokenizer output changed: ${name(testCase)}`)
}
ok(`${baseline.cases.length} baseline cases match on all three tokenizers`)

// 2 the two public tokenizers keep their 400 and name the argument
assert.throws(
	() => tokenizeCode(42),
	(error) => statusOf(error) === 400 && /tokenizeCode: code must be a string/.test(error.message),
	'tokenizeCode rejects a non-string with a 400 naming the argument'
)
assert.throws(
	() => tokenizeCodeV2(undefined),
	(error) => statusOf(error) === 400 && /tokenizeCodeV2: code must be a string/.test(error.message),
	'tokenizeCodeV2 rejects a non-string with a 400 naming the argument'
)
ok('both public tokenizers keep their 400')

// 3 AIRich.tokenizer keeps its old tolerance: a non-string still scans as empty, it never threw
assert.deepEqual(AIRich.tokenizer(42), { codeBlock: [], unified_codeBlock: [] }, 'AIRich.tokenizer keeps its previous tolerance')
ok('AIRich.tokenizer keeps its previous tolerance')

// 4 the highlight values and the stream return shape are unchanged
assert.deepEqual(CodeHighlightType, { DEFAULT: 0, KEYWORD: 1, METHOD: 2, STRING: 3, NUMBER: 4, COMMENT: 5 })
assert.deepEqual(Object.keys(tokenizeCodeV2('a', 'javascript')), ['codeBlock', 'unified_codeBlock'])
assert.deepEqual(tokenizeCodeV2('const a = 1', 'javascript').unified_codeBlock, [
	{ content: 'const', type: 'KEYWORD' },
	{ content: ' a = ', type: 'DEFAULT' },
	{ content: '1', type: 'NUMBER' }
])
ok('highlight values and return shape')

// 5 the profiles stay distinct where they always were: `#` is a comment for the line scanner in
// every language, and for the stream scanner only in the languages that use it
assert.equal(tokenizeCode('# note\nx', 'javascript')[0].highlightType, CodeHighlightType.COMMENT)
assert.equal(tokenizeCodeV2('# note\nx', 'javascript').unified_codeBlock[0].type, 'DEFAULT')
assert.equal(tokenizeCodeV2('# note\nx', 'python').unified_codeBlock[0].type, 'COMMENT')
// block comments are stream-only, and the AIRich profile never had them
assert.equal(tokenizeCodeV2('/* c */ x', 'javascript').unified_codeBlock[0].type, 'COMMENT')
assert.equal(AIRich.tokenizer('/* c */ x', 'javascript').unified_codeBlock[0].type, 'DEFAULT')
// the AIRich profile only knows JavaScript keywords
assert.equal(AIRich.tokenizer('def f()', 'python').unified_codeBlock[0].type, 'DEFAULT')
assert.equal(tokenizeCodeV2('def f()', 'python').unified_codeBlock[0].type, 'KEYWORD')
ok('per-profile behaviour is preserved')

console.log('ALL PASS code-tokenizer-parity')
