// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// The send and receive pipelines end to end, against peers with their own Signal repositories:
// 1 Signal round trip: pre-key message, then a regular message, 1:1 and in a group (sender keys).
// 2 Receive pipeline: a peer encrypts to the account; the stanza becomes `messages.upsert`.
// 3 Every send path (test/protocol/send-paths.mjs) as delivered: the decrypted message shape, the
//   stanza around it and the return value, compared with test/protocol/send-paths.json.
//
//   npm run protocol:update   records send-paths.json too, after a deliberate payload change
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { proto } from '../src/index.js'
import { getBinaryNodeChild, getBinaryNodeChildren } from '../src/WABinary/index.js'
import { createE2EServer, GROUP, OTHER, PEER } from './helpers/peer.mjs'
import { shapeOf } from './protocol/payloads.mjs'
import { SEND_PATHS } from './protocol/send-paths.mjs'

const ok = (label) => console.log(`ok ${label}`)
const update = process.env.UPDATE_PROTOCOL_SNAPSHOTS === '1'
const snapshotFile = new URL('./protocol/send-paths.json', import.meta.url)
const e2e = createE2EServer()
const { sock } = e2e

// 1 Signal round trip
{
	let from = e2e.sent.length
	await sock.sendMessage(PEER, { text: 'first' })
	const [first] = await e2e.delivered(from)
	const firstEnc = getBinaryNodeChild(getBinaryNodeChild(getBinaryNodeChild(first.node, 'participants'), 'to'), 'enc')
	assert.equal(firstEnc.attrs.type, 'pkmsg', 'the first message opens the session with a pre-key message')
	assert.equal(first.message.extendedTextMessage.text, 'first')

	from = e2e.sent.length
	await sock.sendMessage(PEER, { text: 'second' })
	const [second] = await e2e.delivered(from)
	const secondEnc = getBinaryNodeChild(getBinaryNodeChild(getBinaryNodeChild(second.node, 'participants'), 'to'), 'enc')
	assert.ok(['pkmsg', 'msg'].includes(secondEnc.attrs.type))
	assert.equal(second.message.extendedTextMessage.text, 'second', 'the ratchet keeps decrypting')

	from = e2e.sent.length
	await sock.sendMessage(GROUP, { text: 'to the group' })
	await e2e.server.flush()
	const groupNode = e2e.sent.slice(from).find((node) => node.tag === 'message')
	const skmsg = getBinaryNodeChildren(groupNode, 'enc').find((enc) => enc.attrs.type === 'skmsg')
	assert.ok(skmsg, 'group messages travel as one sender-key message')
	const recipients = getBinaryNodeChildren(getBinaryNodeChild(groupNode, 'participants'), 'to')
	assert.equal(recipients.length, 2, 'every participant device gets the sender key')
	for (const recipient of recipients) {
		const peer = [...e2e.peers.values()].find((p) => recipient.attrs.jid.startsWith(p.lid.split('@')[0]) || recipient.attrs.jid.startsWith(p.jid.split('@')[0]))
		const distribution = await peer.decrypt(getBinaryNodeChild(recipient, 'enc'))
		assert.ok(distribution.senderKeyDistributionMessage?.groupId === GROUP, `${peer.jid} receives the group sender key`)
		const message = await peer.decrypt(skmsg, { group: GROUP })
		assert.equal(message.extendedTextMessage.text, 'to the group', `${peer.jid} decrypts the group message`)
	}
	ok('Signal round trip: pre-key then regular messages 1:1, sender keys in a group, decrypted by every peer')
}

// 2 receive pipeline
{
	const first = await e2e.receive({ conversation: 'hello Neo' }, { id: 'RECEIVE0001' })
	assert.equal(first.type, 'notify')
	const [received] = first.messages
	assert.deepEqual({ remoteJid: received.key.remoteJid, fromMe: received.key.fromMe, id: received.key.id }, { remoteJid: PEER, fromMe: false, id: 'RECEIVE0001' })
	assert.equal(received.message.conversation, 'hello Neo')
	assert.equal(received.pushName, 'Peer')

	const second = await e2e.receive({ extendedTextMessage: { text: 'a reply', contextInfo: { stanzaId: 'RECEIVE0001', participant: PEER, quotedMessage: { conversation: 'hello Neo' } } } }, { id: 'RECEIVE0002' })
	assert.equal(second.messages[0].message.extendedTextMessage.contextInfo.stanzaId, 'RECEIVE0001', 'quoted context survives decryption')

	const fromOther = await e2e.receive({ conversation: 'another peer' }, { from: OTHER, id: 'RECEIVE0003' })
	assert.equal(fromOther.messages[0].key.remoteJid, OTHER)
	ok('receive pipeline: encrypted stanza → decrypt → messages.upsert (pre-key and regular messages, quoted context, two peers)')
}

// 3 every send path as delivered
{
	const describeReturn = (value) => {
		if (value && typeof value === 'object' && value.key && value.message) return 'WAMessage'
		if (value && typeof value === 'object' && 'messageId' in value) return '{ message, messageId }'
		return typeof value
	}
	const plain = (message) => proto.Message.toObject(message, { longs: Number, enums: Number })
	// transport nodes, and `reporting`, which today depends on the random padding (audit finding R1)
	const transport = ['participants', 'enc', 'device-identity', 'plaintext', 'reporting']
	const stanzaTags = (node) => (Array.isArray(node.content) ? node.content.map((child) => child.tag) : []).filter((tag) => !transport.includes(tag)).sort()
	const current = {}
	for (const [name, path] of Object.entries(SEND_PATHS)) {
		const from = e2e.sent.length
		const returned = await path.send(sock)
		const delivered = await e2e.delivered(from)
		assert.ok(delivered.length > 0, `${name}: nothing was delivered`)
		current[name] = {
			via: path.via,
			returns: describeReturn(returned),
			delivered: delivered.map(({ to, node, message }) => ({
				to: to === path.to ? 'target' : to.split('@')[1],
				stanza: { type: node.attrs.type, children: stanzaTags(node) },
				shape: [...shapeOf(plain(message))].sort()
			}))
		}
	}
	if (update) {
		writeFileSync(snapshotFile, JSON.stringify(current, null, '\t') + '\n')
		ok(`send paths recorded: ${Object.keys(current).length}`)
	} else {
		const recorded = JSON.parse(readFileSync(snapshotFile, 'utf8'))
		const missing = Object.keys(current).filter((name) => !recorded[name])
		assert.deepEqual(missing, [], `send paths without a snapshot (run npm run protocol:update): ${missing.join(', ')}`)
		for (const [name, snap] of Object.entries(recorded)) {
			assert.ok(current[name], `${name}: snapshot without a catalog entry`)
			assert.equal(current[name].returns, snap.returns, `${name}: return value changed`)
			assert.equal(current[name].delivered.length, snap.delivered.length, `${name}: number of delivered messages changed`)
			current[name].delivered.forEach((got, i) => {
				const want = snap.delivered[i]
				assert.equal(got.to, want.to, `${name}[${i}]: destination changed`)
				assert.deepEqual(got.stanza, want.stanza, `${name}[${i}]: stanza changed`)
				const added = got.shape.filter((line) => !want.shape.includes(line))
				const removed = want.shape.filter((line) => !got.shape.includes(line))
				assert.deepEqual({ added, removed }, { added: [], removed: [] }, `${name}[${i}]: payload shape changed (run npm run protocol:update if intended)`)
			})
		}
		ok(`${Object.keys(recorded).length} send paths deliver the recorded payloads, stanzas and return values`)
	}
}

await e2e.close()
console.log('ALL PASS message-pipeline')
process.exit(0)
