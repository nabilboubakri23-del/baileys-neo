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
import { readFileSync as readSource } from 'node:fs'
import { Button, detectMessageTypes, getMessageTypeEntry, MEDIA_KEYS, MESSAGE_ENTRY_POINTS, MESSAGE_MODIFIERS, MESSAGE_TYPES } from '../src/index.js'
import { MessageBuilders } from '../src/Socket/message-builders.js'
import { getMessageReportingToken } from '../src/Utils/reporting-utils.js'
import { renderMessageDocs } from '../scripts/generate-message-docs.mjs'
import { recordingLogger } from './helpers/mock-server.mjs'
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

// 3 the single send step (sendPreparedMessage) and the message type registry
{
	// AI rich helpers resolve to a WAMessage that keeps messageId; own events are emitted for them too
	const own = new Promise((resolve) => sock.ev.on('messages.upsert', (update) => update.type === 'append' && resolve(update)))
	const table = await sock.sendTable(PEER, 'Plans', ['Plan', 'Price'], [['Pro', '9']])
	assert.ok(table.key?.id && table.message?.botForwardedMessage, 'a WAMessage')
	assert.equal(table.messageId, table.key.id, 'messageId kept')
	// NABIL (NEO): preserve the enumerable id returned by the 2.x rich helpers, not just direct access.
	assert.equal(Object.keys(table).includes('messageId'), true, 'legacy messageId remains enumerable')
	assert.equal({ ...table }.messageId, table.key.id, 'object spread retains the legacy messageId')
	assert.equal(JSON.parse(JSON.stringify(table)).messageId, table.key.id, 'JSON retains the legacy messageId')
	const appended = await own
	assert.equal(appended.messages[0].key.id, table.key.id, 'own-message event for an AI rich helper')

	// sendPreparedMessage takes a proto message or a WAMessage
	let from = e2e.sent.length
	const prepared = await sock.sendPreparedMessage(PEER, { conversation: 'prepared' })
	const [delivered] = await e2e.delivered(from)
	assert.equal(delivered.message.conversation, 'prepared')
	assert.equal(delivered.node.attrs.id, prepared.key.id)
	from = e2e.sent.length
	const again = await sock.sendPreparedMessage(PEER, prepared)
	assert.equal(again, prepared, 'a WAMessage is relayed as given')
	assert.equal((await e2e.delivered(from))[0].node.attrs.id, prepared.key.id)
	await assert.rejects(sock.sendPreparedMessage(PEER, undefined), (error) => error.output?.statusCode === 400)

	// builders: through sendPreparedMessage on a socket, relayMessage on a bare client
	const relayed = []
	const bare = { waUploadToServer: sock.waUploadToServer, relayMessage: async (jid, message, options) => relayed.push({ jid, message, options }) }
	const viaBare = await new Button(bare).setBody('bare').addReply('Ok', '.ok').send(PEER)
	assert.equal(relayed.length, 1)
	assert.equal(relayed[0].options.messageId, viaBare.key.id, 'bare client relayed with the message id')
	assert.equal(relayed[0].options.additionalNodes[0].tag, 'biz', 'builder nodes kept')

	// Neo handlers relay through the step they are given
	const steps = []
	const handlers = new MessageBuilders(sock.waUploadToServer, async () => assert.fail('relayMessage used'), { logger: recordingLogger() }, sock, async (jid, msg) => (steps.push(jid), msg))
	await handlers.handlePollResult({ pollResultMessage: { name: 'R', pollVotes: [{ optionName: 'A', optionVoteCount: 1 }] } }, PEER)
	assert.deepEqual(steps, [PEER])

	// registry: detection order, ambiguity warning, coverage of the builders it describes
	assert.deepEqual(detectMessageTypes({ text: 'hi' }), ['text'])
	assert.deepEqual(detectMessageTypes({ text: 'hi', poll: { name: 'p', values: ['a'] } }), ['text', 'poll'])
	assert.deepEqual(detectMessageTypes({ video: Buffer.alloc(1), ptv: true }), ['ptv'])
	assert.deepEqual(detectMessageTypes({ album: [{ image: Buffer.alloc(1) }] }), ['albumArray'])
	assert.deepEqual(detectMessageTypes({ interactiveMessage: { carouselMessage: { cards: [] } } }), ['carousel'])
	assert.deepEqual(detectMessageTypes(null), [])
	const coreSource = readSource(new URL('../src/Utils/messages.js', import.meta.url), 'utf8')
	const builders = new MessageBuilders(null, null, {}, {})
	for (const entry of MESSAGE_TYPES) {
		if (entry.group === 'content' || entry.group === 'reply') {
			assert.ok(new RegExp(`Property\\(message, '${entry.key}'\\)`).test(coreSource), `${entry.type}: the core builder handles "${entry.key}"`)
		} else if (entry.group === 'media') {
			assert.ok(MEDIA_KEYS.includes(entry.key), `${entry.type}: a media key`)
		} else {
			const sample = entry.type === 'albumArray' ? { album: [] } : entry.type === 'carousel' ? { interactiveMessage: { carouselMessage: {} } } : { [entry.key]: {} }
			assert.ok(builders.detectType(sample), `${entry.type}: a Neo handler takes "${entry.key}"`)
		}
		assert.equal(getMessageTypeEntry(entry.type), entry)
	}
	for (const list of [MESSAGE_TYPES, MESSAGE_MODIFIERS, MESSAGE_ENTRY_POINTS]) {
		assert.ok(Object.isFrozen(list) && list.length > 0 && list.every((entry) => Object.isFrozen(entry) && entry.type && entry.key && entry.builds))
		for (const entry of list) assert.ok(renderMessageDocs().includes(entry.type), `${entry.type} is in docs/MESSAGES.md`)
	}
	assert.equal(readSource(new URL('../docs/MESSAGES.md', import.meta.url), 'utf8'), renderMessageDocs(), 'docs/MESSAGES.md is generated from the registry (node scripts/generate-message-docs.mjs)')

	const logger = recordingLogger()
	const warned = createE2EServer({ config: { logger } })
	await warned.sock.sendMessage(PEER, { text: 'two types', location: { degreesLatitude: 1, degreesLongitude: 1 } })
	await warned.sock.sendMessage(PEER, { text: 'Choose', interactiveButtons: [{ text: 'Ok', id: '.ok' }] })
	const warnings = logger.records.filter((record) => record.level === 'warn' && /several message types/.test(String(record.args[1] ?? '')))
	assert.equal(warnings.length, 1, 'one warning: core content with two types; none for a Neo handler')
	assert.deepEqual(warnings[0].args[0].types, ['text', 'location'])
	await warned.close()
	// reporting token (audit finding R1): attached to every eligible message, over the unpadded protobuf
	for (let round = 0; round < 8; round += 1) {
		const before = e2e.sent.length
		const sentText = await sock.sendMessage(PEER, { text: `report ${round}` })
		const [{ node, message }] = await e2e.delivered(before)
		const reporting = node.content.find((child) => child.tag === 'reporting')
		assert.ok(reporting, `round ${round}: reporting token attached`)
		const expected = await getMessageReportingToken(proto.Message.encode(message).finish(), message, { id: sentText.key.id, fromMe: true, remoteJid: PEER })
		assert.deepEqual(Buffer.from(reporting.content[0].content), Buffer.from(expected.content[0].content), `round ${round}: token matches the delivered message`)
	}
	const reactionFrom = e2e.sent.length
	await sock.sendMessage(PEER, { react: { key: prepared.key, text: '👍' } })
	assert.equal((await e2e.delivered(reactionFrom))[0].node.content.some((child) => child.tag === 'reporting'), false, 'no token on a reaction')

	ok('single send step: WAMessage results (messageId kept), own events, proto or WAMessage input, builders and handlers; registry order, coverage, docs and ambiguity warning')
}

// 4 every send path as delivered
{
	const describeReturn = (value) => {
		if (value && typeof value === 'object' && value.key && value.message) return 'WAMessage'
		if (value && typeof value === 'object' && 'messageId' in value) return '{ message, messageId }'
		return typeof value
	}
	const plain = (message) => proto.Message.toObject(message, { longs: Number, enums: Number })
	// transport nodes
	const transport = ['participants', 'enc', 'device-identity', 'plaintext']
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
