// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.6: keep the documented Baileys-Neo runtime API compatible with its pinned upstream.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as baileys from '@whiskeysockets/baileys'
import * as neo from 'baileys-neo'

const root = new URL('../', import.meta.url)
const neoPackage = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const upstreamPackage = JSON.parse(readFileSync(new URL('node_modules/@whiskeysockets/baileys/package.json', root), 'utf8'))

assert.equal(
	neoPackage.devDependencies['@whiskeysockets/baileys'],
	upstreamPackage.version,
	'upstream compatibility fixture is pinned to an exact Baileys release'
)

const upstreamExports = Object.keys(baileys).sort()
const neoExports = new Set(Object.keys(neo))
const missing = upstreamExports.filter((name) => !neoExports.has(name))
assert.deepEqual(missing, [], `Baileys-Neo must retain the public runtime exports of Baileys ${upstreamPackage.version}`)

const changedKinds = upstreamExports.filter((name) => typeof neo[name] !== typeof baileys[name])
assert.deepEqual(changedKinds, [], 'shared Baileys exports keep their runtime value kinds')

assert.ok(upstreamExports.length >= 250, 'compatibility check covers the broad upstream public surface')

const requiredPublicApi = [
	'initAuthCreds',
	'generateWAMessageContent',
	'generateWAMessageFromContent',
	'buildAdvancedMessage',
	'prepareWAMessageMedia',
	'collectLidPnPairs',
	'getGroupMetadataLidPnPairs',
	'getGroupNotificationLidPnPairs',
	'makeEventBuffer',
	'Curve',
	'Rift',
	'getAudioDuration',
	'createConsoleLogger',
	'createWinstonLogger',
	'ensureCrypto'
]
for (const name of requiredPublicApi) {
	assert.ok(name in neo, `public entry exports ${name}`)
}

// Exercise representative implementations through the public entry point.
assert.throws(() => neo.Curve.generateKeyPair(), (error) => {
	assert.equal(error.name, 'Rift')
	assert.equal(error.code, 'CRYPTO_NOT_INITIALIZED')
	assert.match(error.message, /await ensureCrypto\(\)/)
	return true
})
await neo.ensureCrypto()
const keyPair = neo.Curve.generateKeyPair()
assert.equal(keyPair.public.length, 32, 'vendored Signal/WASM curve operation is available')

const textContent = await neo.generateWAMessageContent({ text: 'Phase 5 public-entry smoke test' }, {})
assert.equal(textContent.extendedTextMessage.text, 'Phase 5 public-entry smoke test')

const richPlan = neo.buildAdvancedMessage({ type: 'table', title: 'Scores', headers: ['Name'], rows: [['NEO']] })
assert.equal(richPlan.kind, 'rich', 'rich-message builder is available from the public entry')

const media = await neo.prepareWAMessageMedia(
	{ document: Buffer.from('phase 5'), mimetype: 'text/plain', fileName: 'phase5.txt' },
	{ upload: async () => ({ mediaUrl: 'https://example.invalid/file.enc', directPath: '/v/t62.7119-24/phase5' }) }
)
assert.equal(media.documentMessage.fileName, 'phase5.txt', 'media preparation uses the real encryption and builder path')

const lidPairs = neo.collectLidPnPairs([{ lid: '123:4@lid', pn: '456:2@s.whatsapp.net' }])
assert.deepEqual(lidPairs, [{ lid: '123@lid', pn: '456@s.whatsapp.net' }])

const rift = new neo.Rift('INVALID_ARGUMENT', 'invalid compatibility input', { statusCode: 400 })
assert.equal(rift.name, 'Rift')
assert.equal(rift.toJSON().code, 'INVALID_ARGUMENT')

console.log(`ALL PASS baileys-compat (${upstreamExports.length} exports; upstream ${upstreamPackage.version}; public-entry smoke)`)
