// Author: NABIL (NEO). Phase 4 standalone consumer contract.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import makeWASocket, { Curve, ensureCrypto, generateWAMessageContent, getAudioDuration, initAuthCreds, makeEventBuffer, proto as publicProto, useMultiFileAuthState } from 'baileys-neo'
import { proto as waProto } from 'baileys-neo/WAProto'
import { proto as explicitWaProto } from 'baileys-neo/WAProto/index.js'
import * as sourceSubpath from 'baileys-neo/src/index.js'

const require = createRequire(import.meta.url)
const installedPackage = require('baileys-neo/package.json')
assert.equal(installedPackage.name, 'baileys-neo', 'consumer resolves the intended published package')
assert.equal(installedPackage.version, process.env.BAILEYS_NEO_EXPECTED_VERSION, 'installed version matches the tested checkout')
assert.equal(typeof makeWASocket, 'function', 'default socket factory resolves from the package root')
assert.equal(typeof useMultiFileAuthState, 'function', 'auth helper resolves from the package root')
assert.equal(typeof publicProto.WebMessageInfo.encode, 'function', 'protobuf API resolves from the package root')
assert.equal(typeof waProto.WebMessageInfo.decode, 'function', 'WAProto export resolves from its public subpath')
assert.equal(typeof explicitWaProto.WebMessageInfo.decode, 'function', 'explicit WAProto/index.js export resolves')
assert.equal(typeof sourceSubpath.makeWASocket, 'function', 'documented src wildcard export resolves')
assert.ok(!installedPackage.dependencies || Object.keys(installedPackage.dependencies).length === 0, 'the installed package has no mandatory dependencies')
await ensureCrypto()
const keyPair = Curve.generateKeyPair()
assert.equal(keyPair.public.length, 32, 'Curve.generateKeyPair loads WASM from the installed package')
assert.equal(keyPair.private.length, 32, 'WASM-backed key generation returns its private key')

const socket = makeWASocket({
	auth: {
		creds: initAuthCreds(),
		keys: { get: async () => ({}), set: async () => {} }
	},
	autoConnect: false,
	globalPlugins: false
})
assert.equal(typeof socket.sendMessage, 'function', 'socket initializes from the installed package')
assert.equal(typeof socket.ev.on, 'function', 'initialized socket exposes its event interface')

const messageContent = await generateWAMessageContent({ text: 'Installed package smoke test' }, {})
assert.equal(messageContent.extendedTextMessage.text, 'Installed package smoke test', 'text builder executes from the package root')

const logger = { trace() {}, debug() {}, warn() {} }
const events = makeEventBuffer(logger)
let received
events.process((eventMap) => { received = eventMap })
events.emit('connection.update', { connection: 'open' })
assert.deepEqual(received, { 'connection.update': { connection: 'open' } }, 'event delivery works from the installed package')

assert.throws(() => require.resolve('music-metadata'), { code: 'MODULE_NOT_FOUND' }, 'optional audio metadata peer is absent')
await assert.rejects(
	getAudioDuration(Buffer.alloc(0)),
	(error) => error.code === 'DEPENDENCY_MISSING' &&
		error.operation === 'getAudioDuration' &&
		error.message === 'Install music-metadata to use audio metadata:\nnpm install music-metadata'
)

console.log('Consumer runtime passed: package root, metadata, WAProto, src wildcard, socket init, text builder, events, WASM, and missing optional audio peer')
