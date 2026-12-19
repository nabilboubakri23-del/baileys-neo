// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Upstream parity: the LID and retry fixes ported from WhiskeySockets/Baileys 7.2.0 and 7.2.1.
// Each block names the upstream pull request it guards. The send and receive paths run for real
// against the end-to-end harness (test/helpers/peer.mjs): a peer decrypts what the socket sends.
import assert from 'node:assert/strict'
import { generateWAMessageFromContent, getBinaryNodeChild, getBinaryNodeChildren, proto } from '../src/index.js'
import { LIDMappingStore } from '../src/Signal/lid-mapping.js'
import { parseAndInjectE2ESessions } from '../src/Utils/signal.js'
import { USyncBotProfileProtocol } from '../src/WAUSync/Protocols/UsyncBotProfileProtocol.js'
import { USyncQuery } from '../src/WAUSync/index.js'
import { createMockServer, ME, ME_LID, silentLogger } from './helpers/mock-server.mjs'
import { createE2EServer, GROUP, makePeer, PEER, PEER_LID } from './helpers/peer.mjs'

const ok = (name) => console.log(`ok - ${name}`)
const PEER_DEVICE = '212611111111:2@s.whatsapp.net'
const OWN_LID_DEVICE = `${ME_LID.split(':')[0]}:3@lid`
const text = (body) => ({ extendedTextMessage: { text: body } })
const messageStanzas = (server, from) => server.sent.slice(from).filter((node) => node.tag === 'message')
const encNodes = (stanza) => [
	...getBinaryNodeChildren(stanza, 'enc'),
	...getBinaryNodeChildren(getBinaryNodeChild(stanza, 'participants'), 'to').flatMap((to) => getBinaryNodeChildren(to, 'enc'))
]
const identityFetches = (server, from = 0) =>
	server.sent
		.slice(from)
		.filter((node) => node.attrs.xmlns === 'encrypt' && node.attrs.type === 'get')
		.flatMap((node) => getBinaryNodeChildren(getBinaryNodeChild(node, 'key'), 'user'))
		.filter((user) => user.attrs.reason === 'identity')
		.map((user) => user.attrs.jid)

// 1 #3082: a 1:1 retry resend is encrypted once (a second <enc> made the server answer 479)
{
	const e2e = createE2EServer()
	const from = e2e.sent.length
	await e2e.sock.relayMessage(PEER, text('retry once'), { messageId: 'RETRY1', participant: { jid: PEER_DEVICE, count: 1 } })
	await e2e.flush()
	const [stanza] = messageStanzas(e2e, from)
	assert.ok(stanza, 'the resend is sent')
	assert.equal(getBinaryNodeChild(stanza, 'participants'), undefined, 'the requester is not added to a fan-out as well')
	const encs = encNodes(stanza)
	assert.equal(encs.length, 1, 'exactly one <enc>')
	assert.equal(encs[0].attrs.count, '1', 'the <enc> carries the retry count')
	assert.equal(stanza.attrs.to, PEER_DEVICE, 'addressed to the requesting device')
	assert.equal(stanza.attrs.device_fanout, 'false')
	const message = await e2e.peers.get(PEER).decrypt(encs[0])
	assert.equal(message.extendedTextMessage.text, 'retry once', 'the requester decrypts the single <enc>')
	await e2e.close()
	ok('#3082 1:1 retry resend carries one <enc> the requester decrypts')
}

// 2 #3082: a group retry resend is encrypted once as well
{
	const e2e = createE2EServer()
	const from = e2e.sent.length
	await e2e.sock.relayMessage(GROUP, text('group retry'), { messageId: 'RETRY2', participant: { jid: PEER_DEVICE, count: 2 } })
	await e2e.flush()
	const [stanza] = messageStanzas(e2e, from)
	assert.equal(getBinaryNodeChild(stanza, 'participants'), undefined)
	const encs = encNodes(stanza)
	assert.equal(encs.length, 1, 'exactly one <enc>')
	assert.deepEqual([stanza.attrs.to, stanza.attrs.participant], [GROUP, PEER_DEVICE], 'sent in the group, to the requester only')
	assert.equal(stanza.attrs.device_fanout, undefined, 'device_fanout is a 1:1 attribute')
	const message = await e2e.peers.get(PEER).decrypt(encs[0])
	assert.equal(message.extendedTextMessage.text, 'group retry')
	await e2e.close()
	ok('#3082 group retry resend carries one <enc>')
}

// 3 #3025: a retry from one of the account's own LID devices names the chat as recipient and
// carries the deviceSentMessage wrapper
{
	const e2e = createE2EServer()
	e2e.peers.set('own-lid', makePeer(ME.replace(':7', ''), ME_LID.replace(':7', '')))
	const from = e2e.sent.length
	await e2e.sock.relayMessage(PEER, text('to my own device'), { messageId: 'RETRY3', participant: { jid: OWN_LID_DEVICE, count: 1 } })
	await e2e.flush()
	const [stanza] = messageStanzas(e2e, from)
	assert.deepEqual([stanza.attrs.to, stanza.attrs.recipient], [OWN_LID_DEVICE, PEER], 'own LID device learns the chat from recipient')
	const encs = encNodes(stanza)
	assert.equal(encs.length, 1)
	const message = await e2e.peers.get('own-lid').decrypt(encs[0])
	assert.equal(message.deviceSentMessage?.destinationJid, PEER, 'own devices get the deviceSentMessage wrapper')
	assert.equal(message.deviceSentMessage.message.extendedTextMessage.text, 'to my own device')
	await e2e.close()
	ok('#3025 retry to an own LID device: recipient and deviceSentMessage')
}

// 4 #3084 + #3082 end to end: a retry receipt is charged once per id, so maxMsgRetryCount: 1 allows
// exactly one resend (it allowed none), and that resend has one <enc>
{
	const stored = new Map([['RCPT1', text('resend me')], ['RCPT2', text('resend me too')]])
	const e2e = createE2EServer({ config: { maxMsgRetryCount: 1, getMessage: async (key) => stored.get(key.id) } })
	const retryReceipt = (id, extra = []) => ({
		tag: 'receipt',
		attrs: { from: PEER_DEVICE, id, type: 'retry', t: String(Math.floor(Date.now() / 1000)) },
		// a batched receipt lists its other ids in the first child, as handleReceipt reads them
		content: [
			...(extra.length ? [{ tag: 'list', attrs: {}, content: extra.map((item) => ({ tag: 'item', attrs: { id: item } })) }] : []),
			{ tag: 'retry', attrs: { count: '1', id, t: '1700000000', v: '1' } }
		]
	})
	const resends = async (receipt) => {
		const from = e2e.sent.length
		e2e.sock.ws.emit('CB:receipt', receipt)
		await new Promise((resolve) => setTimeout(resolve, 300))
		await e2e.flush()
		return messageStanzas(e2e, from)
	}
	const first = await resends(retryReceipt('RCPT1'))
	assert.equal(first.length, 1, 'a limit of 1 allows one resend')
	assert.equal(first[0].attrs.id, 'RCPT1')
	assert.equal(encNodes(first[0]).length, 1, 'the resend has one <enc>')
	const decrypted = await e2e.peers.get(PEER).decrypt(encNodes(first[0])[0])
	assert.equal(decrypted.extendedTextMessage.text, 'resend me')
	assert.equal((await resends(retryReceipt('RCPT1'))).length, 0, 'the budget of RCPT1 is spent')
	// a batched receipt whose first id is exhausted still resends the others
	const batched = await resends(retryReceipt('RCPT1', ['RCPT2']))
	assert.deepEqual(batched.map((node) => node.attrs.id), ['RCPT2'], 'each id of a batched receipt has its own budget')
	await e2e.close()
	ok('#3084 retry budget charged once per id; batched receipts checked per id')
}

// 5 #3067: device lookups force a new session only for newly mapped LIDs
{
	const e2e = createE2EServer()
	const { sock } = e2e
	const meUser = ME.split(':')[0]
	await sock.sendMessage(PEER, { text: 'first' })
	assert.deepEqual(identityFetches(e2e), [PEER_LID], 'a new LID mapping forces one session refresh')
	const from = e2e.sent.length
	for (const user of [PEER.split('@')[0], meUser]) await sock.userDevicesCache.del(user) // the next send misses the device cache
	await sock.sendMessage(PEER, { text: 'second' })
	await e2e.flush()
	assert.ok(e2e.sent.slice(from).some((node) => node.attrs.xmlns === 'usync'), 'the second send looked the devices up again')
	assert.deepEqual(identityFetches(e2e, from), [], 'a known mapping keeps its open session')
	const delivered = await e2e.delivered(from)
	assert.equal(delivered.at(-1).message.extendedTextMessage?.text ?? delivered.at(-1).message.conversation, 'second', 'the peer still decrypts')
	await e2e.close()
	ok('#3067 only newly mapped LIDs get a forced session refresh')
}

// 6 #2904/#3067: a local-only LID lookup never asks the server
{
	const store = {}
	const keys = {
		get: async (type, ids) => Object.fromEntries(ids.filter((id) => store[`${type}-${id}`]).map((id) => [id, store[`${type}-${id}`]])),
		set: async (data) => {
			for (const type in data) for (const id in data[type]) store[`${type}-${id}`] = data[type][id]
		},
		transaction: async (work) => work()
	}
	let usyncCalls = 0
	const mapping = new LIDMappingStore(keys, silentLogger, async (pns) => {
		usyncCalls++
		return pns.map((pn) => ({ pn, lid: '100000000099@lid' }))
	})
	assert.equal(await mapping.getLIDsForPNs(['212699999999@s.whatsapp.net'], { useUSync: false }), null)
	assert.equal(await mapping.getLIDForPN('212699999999@s.whatsapp.net', { useUSync: false }), null)
	assert.equal(usyncCalls, 0, 'useUSync: false stays local')
	assert.equal(await mapping.getLIDForPN('212699999999@s.whatsapp.net'), '100000000099@lid', 'the default still asks the server')
	assert.equal(usyncCalls, 1)
	assert.equal(await mapping.getLIDForPN('212699999999@s.whatsapp.net', { useUSync: false }), '100000000099@lid', 'and a local lookup then finds it')
	mapping.close()
	ok('#3067 getLIDsForPNs({ useUSync: false }) reads the store only')
}

// 7 #3089: a refused pre-key for one device no longer stops the others from getting a session
{
	const good = makePeer(PEER, PEER_LID)
	const injected = []
	const repository = { injectE2ESession: async ({ jid }) => injected.push(jid) }
	const refusedDevice = '212611111111:5@s.whatsapp.net'
	const reply = {
		tag: 'iq',
		attrs: { type: 'result' },
		content: [
			{
				tag: 'list',
				attrs: {},
				content: [
					{ tag: 'user', attrs: { jid: refusedDevice }, content: [{ tag: 'error', attrs: { code: '404', text: 'item-not-found' } }] },
					await good.bundle()
				]
			}
		]
	}
	await assert.rejects(parseAndInjectE2ESessions(reply, repository), (err) => err?.data?.code === 404 || err?.statusCode === 404 || /item-not-found/.test(String(err?.message)), 'the refusal is still reported')
	assert.deepEqual(injected, [PEER], 'the reachable device got its session before the error was thrown')
	ok('#3089 refused pre-keys: other devices still get their sessions')
}

// 8 #3089: a 1:1 send goes out to the devices that have a session when the server refuses the
// keys of another one (a removed companion still in the device cache)
{
	const e2e = createE2EServer()
	const { sock } = e2e
	const peerUser = PEER.split('@')[0]
	await sock.userDevicesCache.set(peerUser, [
		{ user: peerUser, device: 0, server: 's.whatsapp.net' },
		{ user: peerUser, device: 5, server: 's.whatsapp.net' }
	])
	await sock.userDevicesCache.set(ME.split(':')[0], [])
	const reply = e2e.server.reply
	e2e.server.reply = (node, answer) => {
		if (node.attrs.xmlns === 'encrypt' && answer?.tag === 'list') {
			answer = {
				...answer,
				content: answer.content.map((user) =>
					/:5@/.test(user.attrs.jid) ? { tag: 'user', attrs: { jid: user.attrs.jid }, content: [{ tag: 'error', attrs: { code: '406', text: 'not-acceptable' } }] } : user
				)
			}
		}
		return reply(node, answer)
	}
	const from = e2e.sent.length
	await sock.relayMessage(PEER, text('reachable only'), { messageId: 'PARTIAL1' })
	await e2e.flush()
	const [stanza] = messageStanzas(e2e, from)
	const targets = getBinaryNodeChildren(getBinaryNodeChild(stanza, 'participants'), 'to').map((to) => to.attrs.jid)
	assert.deepEqual(targets, [PEER], 'only the reachable device is in the fan-out')
	const delivered = await e2e.delivered(from)
	assert.equal(delivered[0].message.extendedTextMessage.text, 'reachable only', 'and it decrypts the message')
	await e2e.close()
	ok('#3089 1:1 send reaches the devices that have a session')
}

// 9 #3091: a 1:1 reply quotes without remoteJid when the quoted key is the same chat by device or alias
{
	const quote = (key) =>
		generateWAMessageFromContent(PEER, text('reply'), { userJid: ME, quoted: { key: { id: 'Q1', fromMe: false, ...key }, message: { conversation: 'hi' } } }).message
			.extendedTextMessage.contextInfo
	assert.equal(quote({ remoteJid: PEER }).remoteJid, undefined, 'same chat')
	assert.equal(quote({ remoteJid: PEER_DEVICE }).remoteJid, undefined, 'a device suffix is the same chat')
	assert.equal(quote({ remoteJid: PEER_LID, remoteJidAlt: PEER }).remoteJid, undefined, 'the LID alias of the same chat')
	assert.equal(quote({ remoteJid: GROUP, participant: PEER }).remoteJid, GROUP, 'a group quoted in a private reply names the group')
	ok('#3091 quoted remoteJid only for another chat')
}

// 10 #3092: groupParticipantsUpdate returns the phone number next to the LID in LID groups
{
	const server = createMockServer({
		respond: (node) => {
			if (node.attrs.xmlns !== 'w:g2') return undefined
			const action = node.content[0]
			return { tag: action.tag, attrs: {}, content: [{ tag: 'participant', attrs: { jid: PEER_LID, phone_number: PEER } }, { tag: 'participant', attrs: { jid: '100000000022@lid', error: '403' } }] }
		}
	})
	const result = await server.sock.groupParticipantsUpdate(GROUP, [PEER_LID, '100000000022@lid'], 'add')
	assert.deepEqual(result.map(({ jid, status, phoneNumber }) => ({ jid, status, phoneNumber })), [
		{ jid: PEER_LID, status: '200', phoneNumber: PEER },
		{ jid: '100000000022@lid', status: '403', phoneNumber: undefined }
	])
	assert.equal('phoneNumber' in result[1], false, 'no phoneNumber key when the server names none')
	await server.close()
	ok('#3092 groupParticipantsUpdate returns phoneNumber')
}

// 11 #3066: the bot profile protocol reads its own <bot> node, and a bot without a public profile
// no longer fails the query
{
	const protocol = new USyncBotProfileProtocol()
	const bot = {
		tag: 'bot',
		attrs: {},
		content: [
			{
				tag: 'profile',
				attrs: { persona_id: 'P1' },
				content: [
					{ tag: 'name', attrs: {}, content: Buffer.from('Neo Bot') },
					{ tag: 'commands', attrs: {}, content: [{ tag: 'command', attrs: {}, content: [{ tag: 'name', attrs: {}, content: Buffer.from('/help') }, { tag: 'description', attrs: {}, content: Buffer.from('Help') }] }] }
				]
			}
		]
	}
	const profile = protocol.parser(bot)
	assert.equal(profile.name, 'Neo Bot')
	assert.equal(profile.personaId, 'P1')
	assert.deepEqual(profile.commands, [{ name: '/help', description: 'Help' }])
	assert.equal(protocol.parser({ tag: 'bot', attrs: {} }), null, 'an empty <bot/> gives null')
	const query = new USyncQuery().withBotProfileProtocol()
	const parsed = query.parseUSyncQueryResult({
		tag: 'iq',
		attrs: { type: 'result' },
		content: [{ tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {}, content: [{ tag: 'user', attrs: { jid: '867051314767696@bot' }, content: [{ tag: 'bot', attrs: {} }] }] }] }]
	})
	assert.deepEqual(parsed.list, [{ id: '867051314767696@bot' }], 'the user entry has no bot key')
	ok('#3066 bot profile protocol')
}

void proto
console.log('ALL PASS upstream-7-2-1')
