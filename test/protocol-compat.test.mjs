// Protocol compatibility (NABIL): every catalogued feature builds the same payload shape as the
// recorded snapshot, and no field is dropped by the bundled WAProto.
//
//   npm run protocol:update   record new snapshots after a deliberate payload change
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { DEFAULT_CONNECTION_CONFIG } from '../src/index.js'
import { describePayload, PAYLOADS } from './protocol/payloads.mjs'

const file = new URL('./protocol/snapshots.json', import.meta.url)
const update = process.env.UPDATE_PROTOCOL_SNAPSHOTS === '1'
const waWebVersion = DEFAULT_CONNECTION_CONFIG.version.join('.')

const current = {}
for (const name of Object.keys(PAYLOADS)) {
	const { type, shape, dropped } = await describePayload(name)
	assert.deepEqual(dropped, [], `${name}: fields unknown to the bundled WAProto: ${dropped.join(', ')}`)
	current[name] = { type, shape }
}
console.log('ok', `${Object.keys(current).length} payloads build and round-trip with no dropped fields`)

if (update) {
	writeFileSync(file, JSON.stringify({ waWebVersion, payloads: current }, null, '\t') + '\n')
	console.log('ok snapshots written for WhatsApp Web', waWebVersion)
}
else {
	const recorded = JSON.parse(readFileSync(file, 'utf8'))
	const missing = Object.keys(current).filter(name => !recorded.payloads[name])
	assert.deepEqual(missing, [], `payloads without a snapshot (run npm run protocol:update): ${missing.join(', ')}`)
	for (const [name, snap] of Object.entries(recorded.payloads)) {
		assert.ok(current[name], `${name}: snapshot without a catalog entry`)
		assert.equal(current[name].type, snap.type, `${name}: message type changed`)
		const added = current[name].shape.filter(line => !snap.shape.includes(line))
		const removed = snap.shape.filter(line => !current[name].shape.includes(line))
		assert.deepEqual({ added, removed }, { added: [], removed: [] }, `${name}: payload shape changed (run npm run protocol:update if intended)`)
	}
	console.log('ok', `shapes match the snapshots recorded for WhatsApp Web ${recorded.waWebVersion}`)
	if (recorded.waWebVersion !== waWebVersion) console.log(`note: snapshots were recorded for ${recorded.waWebVersion}; the bundled version is ${waWebVersion}`)
}
// stanza attributes that travel with a payload
{
	const { buildKeepInChatMessage, getKeepInChatEditAttribute } = await import('../src/index.js')
	const own = { remoteJid: '212600000000@s.whatsapp.net', fromMe: true, id: 'OWN' }
	const theirs = { ...own, fromMe: false, id: 'THEIRS' }
	assert.equal(getKeepInChatEditAttribute(buildKeepInChatMessage(own)), undefined, 'a keep carries no edit attribute')
	assert.equal(getKeepInChatEditAttribute(buildKeepInChatMessage(own, { undo: true })), '7', 'releasing a keep on an own message is a sender revoke')
	assert.equal(getKeepInChatEditAttribute(buildKeepInChatMessage(theirs, { undo: true })), undefined)
	assert.equal(getKeepInChatEditAttribute({ conversation: 'x' }), undefined)
	console.log('ok stanza attributes: keep in chat edit attribute matches WhatsApp Web')
}
console.log('ALL PASS protocol-compat')
