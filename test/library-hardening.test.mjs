// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 1 guarantees: Rift errors only (Boom-compatible), no silent catch blocks, one internal protobuf source,
// and a package `exports` map that keeps the documented import paths working.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createRequire } from 'node:module'
import { Boom } from '@hapi/boom'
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
assert.deepEqual(offenders(/new Boom\(|boomify\(/), [], 'no Boom is created; Rift is the library error')
const plainClasses = sources.filter((file) => {
	const text = readFileSync(file, 'utf8')
	return /extends Error\b/.test(text) && !file.includes('/src/Rift/')
}).map((file) => relative(root, file))
assert.deepEqual(plainClasses, [], 'error classes extend Rift')
// Baileys-Neo (NABIL): no built-in error types either (Phase 2 review)
assert.deepEqual(offenders(/throw new (TypeError|RangeError|SyntaxError)\(/), [], 'no TypeError, RangeError or SyntaxError thrown')
ok('errors: Rift only')

// 1b every Rift names the problem: a catalog code or a status code (the default 500 says nothing)
const statusless = sources.flatMap((file) => {
	const text = readFileSync(file, 'utf8')
	const found = []
	for (const match of text.matchAll(/new Rift\(|super\('[A-Z_]+'/g)) {
		let depth = 0
		let end = match.index + match[0].length - 1
		for (; end < text.length; end++) {
			if (text[end] === '(') depth++
			else if (text[end] === ')' && --depth === 0) break
		}
		const call = text.slice(match.index, end)
		if (!call.includes('statusCode') && !/(new Rift|super)\('[A-Z][A-Z0-9_]+'|code: '[A-Z]/.test(call)) found.push(`${relative(root, file)}:${text.slice(0, match.index).split('\n').length}`)
	}
	return found
})
assert.deepEqual(statusless, [], 'every Rift has a code or a status code')
ok('errors: every Rift has a code or a status code')

// 2 no catch block swallows an error without a trace
assert.deepEqual(offenders(/catch\s*(\([^)]*\))?\s*\{\s*\}/), [], 'no empty catch blocks')
ok('errors: no empty catch blocks')

// 3 library code takes protobufs from protococktail only; WAProto/ stays for consumers
assert.deepEqual(offenders(/from '(\.\.\/)+WAProto\//), [], 'no internal WAProto imports')
ok('protobuf: one internal source')

// 4 the error classes stay recognisable and are Rift errors (still Boom-compatible)
const { AuthDecryptError, LTHashMismatchError, AuthFileCorruptError } = await import('../src/Utils/index.js')
for (const [ErrorClass, args, name, code] of [
	[AuthDecryptError, ['wrong key', 'creds'], 'AuthDecryptError', 'DECRYPTION_FAILED'],
	[LTHashMismatchError, ['regular', 3], 'LTHashMismatchError', 'APP_STATE_MISMATCH'],
	[AuthFileCorruptError, ['/tmp/x.json', new Error('bad json')], 'AuthFileCorruptError', 'AUTH_STATE_CORRUPT']
]) {
	const error = new ErrorClass(...args)
	assert.ok(error instanceof ErrorClass && error instanceof Rift && error instanceof Boom && error instanceof Error && error.isBoom)
	assert.equal(error.code, code)
	assert.equal(error.name, name)
	assert.equal(error.output.statusCode, 422)
}
ok('error classes: Rift with their own names and codes')

// 5 thrown errors carry a status code that says what went wrong
const { makeStickerPack } = await import('../src/Utils/index.js')
await assert.rejects(async () => makeStickerPack({ stickers: [] }), (error) => error.isBoom && error.output.statusCode === 400)
const { decodeBinaryNode } = await import('../src/WABinary/index.js')
await assert.rejects(async () => decodeBinaryNode(Buffer.from([248])), (error) => error.isBoom && error.output.statusCode === 422)
ok('status codes: 400 for bad input, 422 for malformed protocol data')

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
