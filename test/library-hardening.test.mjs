// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 1 guarantees: Rift errors only, no silent catch blocks, one internal protobuf source,
// and a package `exports` map that keeps the documented import paths working.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createRequire } from 'node:module'
import { Rift } from '../src/Rift/index.js'

const root = new URL('..', import.meta.url).pathname
const walk = (dir) => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name)
	return statSync(path).isDirectory() ? walk(path) : [path]
})
const sources = walk(join(root, 'src')).filter((file) => file.endsWith('.js') && !file.includes('/WAM/'))
const ok = (label) => console.log(`ok ${label}`)
const offenders = (pattern) => sources.flatMap((file) => readFileSync(file, 'utf8').split('\n')
	.map((line, index) => pattern.test(line) ? `${relative(root, file)}:${index + 1}` : null)
	.filter(Boolean))

// 1 every library error is a Rift error (stack capture with `new Error().stack` is not an error)
assert.deepEqual(offenders(/new Error\((?!\)\.stack)/), [], 'library code throws Rift errors')
// Baileys-Neo (NABIL): Rift replaced Boom inside the library
assert.deepEqual(offenders(/@hapi\/boom|new Boom\(|boomify\(/), [], 'no Boom anywhere; Rift is the library error')
const plainClasses = sources.filter((file) => {
	const text = readFileSync(file, 'utf8')
	return /extends Error\b/.test(text) && !file.includes('/src/Rift/')
}).map((file) => relative(root, file))
assert.deepEqual(plainClasses, [], 'error classes extend Rift')
// Baileys-Neo (NABIL): no built-in error types either (Phase 2 review)
assert.deepEqual(offenders(/throw new (TypeError|RangeError|SyntaxError)\(/), [], 'no TypeError, RangeError or SyntaxError thrown')
ok('errors: Rift only')

// 1b every Rift names its problem with a catalog code written at the call site
const { RIFT_CODES } = await import('../src/Rift/codes.js')
const uncoded = sources.filter((file) => !file.includes('/src/Rift/')).flatMap((file) => {
	const text = readFileSync(file, 'utf8')
	return [...text.matchAll(/new Rift\(([^,)]*)|super\(('[A-Z_]+')/g)]
		.filter((match) => {
			const literal = (match[1] ?? match[2]).trim().match(/^'([A-Z][A-Z0-9_]*)'$/)
			return !literal || !Object.hasOwn(RIFT_CODES, literal[1])
		})
		.map((match) => `${relative(root, file)}:${text.slice(0, match.index).split('\n').length}`)
})
assert.deepEqual(uncoded, [], 'every new Rift(...) starts with a catalog code')
ok('errors: every Rift starts with a catalog code')

// 2 no catch block swallows an error without a trace
assert.deepEqual(offenders(/catch\s*(\([^)]*\))?\s*\{\s*\}/), [], 'no empty catch blocks')
ok('errors: no empty catch blocks')

// 3a low-level protocol primitives are accessed through one private boundary
assert.deepEqual(offenders(/from ['\"]#vendor\/baileys-core['\"]/).filter(file => !file.startsWith('src/Internal/primitives.js:')), [], 'only the private runtime boundary imports the low-level primitive package')
const primitiveBoundary = readFileSync(join(root, 'src/Internal/primitives.js'), 'utf8')
assert.match(primitiveBoundary, /createRequire\(import\.meta\.url\)/, 'private runtime boundary uses Node synchronous loading')
assert.match(primitiveBoundary, /require\('\.\.\/\.\.\/vendor\/baileys-core\/dist\/index\.cjs'\)/, 'the bundled CommonJS core is loaded from the local vendor path')
assert.match(primitiveBoundary, /const lazyFunction =/, 'primitive functions initialize the core only when called')
ok('runtime: one private primitive boundary')

// 3 library code takes protobufs from #vendor/protococktail only; WAProto/ stays for consumers
assert.deepEqual(offenders(/from '(\.\.\/)+WAProto\//), [], 'no internal WAProto imports')
ok('protobuf: one internal source')

// 4 the error classes stay recognisable and are Rift errors
const { AuthDecryptError, LTHashMismatchError, AuthFileCorruptError } = await import('../src/Utils/index.js')
for (const [ErrorClass, args, name, code] of [
	[AuthDecryptError, ['wrong key', 'creds'], 'AuthDecryptError', 'DECRYPTION_FAILED'],
	[LTHashMismatchError, ['regular', 3], 'LTHashMismatchError', 'APP_STATE_MISMATCH'],
	[AuthFileCorruptError, ['/tmp/x.json', new Error('bad json')], 'AuthFileCorruptError', 'AUTH_STATE_CORRUPT']
]) {
	const error = new ErrorClass(...args)
	assert.ok(error instanceof ErrorClass && error instanceof Rift && error instanceof Error)
	assert.equal(error.code, code)
	assert.equal(error.name, name)
	assert.equal(error.statusCode, 422)
}
ok('error classes: Rift with their own names and codes')

// 5 thrown errors carry a status code that says what went wrong
const { makeStickerPack } = await import('../src/Utils/index.js')
await assert.rejects(async () => makeStickerPack({ stickers: [] }), (error) => error instanceof Rift && error.code === 'INVALID_ARGUMENT' && error.statusCode === 400)
const { decodeBinaryNode } = await import('../src/WABinary/index.js')
await assert.rejects(async () => decodeBinaryNode(Buffer.from([248])), (error) => error instanceof Rift && error.code === 'BINARY_DECODE_FAILED' && error.statusCode === 422)
ok('codes: INVALID_ARGUMENT for bad input, BINARY_DECODE_FAILED for malformed protocol data')

// 6 the exports map serves the entry point, WAProto and deep src imports
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
for (const key of ['.', './WAProto', './WAProto/index.js', './src/*', './package.json']) assert.ok(pkg.exports[key], `exports has ${key}`)
const self = await import('baileys-neo')
assert.equal(typeof self.makeWASocket, 'function')
const deep = await import('baileys-neo/src/Utils/index.js')
assert.equal(typeof deep.getInteractiveBizType, 'function')
const waproto = await import('baileys-neo/WAProto/index.js')
assert.equal(waproto.proto, self.proto, 'WAProto re-exports the same protobuf bindings')
assert.equal(createRequire(import.meta.url)('baileys-neo/package.json').name, 'baileys-neo')
ok('exports: entry, WAProto, deep src imports, package.json')

console.log('ALL PASS library-hardening')
