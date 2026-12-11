// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 1: the Connection category. Every API in docs/api/connection.md is exercised
// here against the mock WhatsApp server, with its normal behaviour and its errors.
import assert from 'node:assert/strict'
import { Rift } from '../src/Rift/index.js'
import makeWASocket, {
	Browsers,
	DisconnectReason,
	bindWaitForConnectionUpdate,
	bindWaitForEvent,
	defaultReconnectPolicy,
	fetchLatestBaileysVersion,
	fetchLatestWaWebVersion,
	initAuthCreds
} from '../src/index.js'
import { createMockServer, recordingLogger, roundTrip, silentLogger } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.statusCode
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const usyncContacts = (entries) => ({
	tag: 'usync',
	attrs: {},
	content: [
		{
			tag: 'list',
			attrs: {},
			content: entries.map(([jid, type]) => ({ tag: 'user', attrs: { jid }, content: [{ tag: 'contact', attrs: { type } }] }))
		}
	]
})

// 1 makeWASocket: an idle socket with the documented surface
{
	const server = createMockServer()
	const { sock } = server
	for (const name of ['connect', 'disconnect', 'destroy', 'end', 'logout', 'getStatus', 'requestPairingCode', 'onWhatsApp', 'waitForConnectionUpdate', 'waitForMessage', 'waitForSocketOpen', 'registerConnectionEndHandler', 'registerSocketEndHandler', 'onUnexpectedError']) {
		assert.equal(typeof sock[name], 'function', `sock.${name} is a function`)
	}
	assert.equal(typeof sock.ev.on, 'function')
	assert.equal(sock.getStatus(), 'idle', 'autoConnect: false starts idle')
	assert.equal(sock.ws.isOpen, true, 'the mock transport is open')
	await server.close()
	ok('makeWASocket: idle socket with the connection surface')
}

// 2 onWhatsApp: numbers and jids, accounts only, LIDs skipped, bad input refused
{
	const logger = recordingLogger()
	const server = createMockServer({ config: { logger } })
	const { sock } = server
	const [result, node] = await roundTrip(
		server,
		() => sock.onWhatsApp('+212 611-111-111', '212622222222@s.whatsapp.net', '100000000009@lid'),
		usyncContacts([
			['212611111111@s.whatsapp.net', 'in'],
			['212622222222@s.whatsapp.net', 'out']
		])
	)
	assert.equal(node.attrs.xmlns, 'usync')
	const phones = node.content[0].content[1].content.map((user) => Buffer.from(user.content[0].content).toString())
	assert.deepEqual(phones, ['+212611111111', '+212622222222'], 'numbers are normalised; the LID is not queried')
	assert.deepEqual(result, [{ jid: '212611111111@s.whatsapp.net', exists: true }], 'a number without an account is left out')
	assert.ok(logger.records.some((record) => record.level === 'warn' && /LIDs are not supported/.test(record.args.join(' '))))
	assert.deepEqual(await sock.onWhatsApp('100000000009@lid'), [], 'only LIDs: no query, empty result')
	assert.deepEqual(await sock.onWhatsApp(), [], 'no numbers: empty result')
	await rejectsWith(sock.onWhatsApp('not-a-number'), 400, /phone numbers/)
	await rejectsWith(sock.onWhatsApp(undefined), 400, /strings/)
	const [none] = await roundTrip(server, () => sock.onWhatsApp('212633333333'), { tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {} }] })
	assert.deepEqual(none, [], 'an empty list answers []')
	await server.close()
	ok('onWhatsApp: normalised numbers, LIDs skipped, empty results, 400 for bad input')
}

// 2b findUserId: phone number and LID from the local mapping, 400 for other jids
{
	const server = createMockServer()
	const { sock } = server
	await sock.signalRepository.lidMapping.storeLIDPNMappings([{ lid: '123456@lid', pn: '212633333333@s.whatsapp.net' }])
	assert.deepEqual(await sock.findUserId('212633333333@s.whatsapp.net'), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' })
	assert.deepEqual(await sock.findUserId('123456@lid'), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' })
	await rejectsWith(sock.findUserId('120363000000@g.us'), 400, /phone number or LID/)
	const [formattedNumber] = await roundTrip(server, () => sock.findUserId('+212 644-444-444'), usyncContacts([]))
	assert.deepEqual(formattedNumber, { phoneNumber: '212644444444@s.whatsapp.net', lid: undefined }, 'formatted international number is normalized without guessing a country code')
	const mentionMessage = {
		key: { remoteJid: '120363000000000@g.us', participant: '212644444444@s.whatsapp.net' },
		message: { extendedTextMessage: { text: 'inspect @target', contextInfo: { mentionedJid: ['123456@lid'] } } }
	}
	assert.deepEqual(await sock.findUserId('@target', mentionMessage), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' }, 'a WhatsApp mention resolves through its actual mentioned JID')
	const quotedMessage = {
		key: { remoteJid: '120363000000000@g.us', participant: '212644444444@s.whatsapp.net' },
		message: { extendedTextMessage: { text: 'command', contextInfo: { participant: '123456@lid', participantAlt: '212633333333@s.whatsapp.net', quotedMessage: { conversation: 'target' } } } }
	}
	assert.deepEqual(await sock.findUserId(quotedMessage), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' }, 'a quoted sender uses its own LID mapping, never the command sender PN')
	const quotedIdentity = await sock.resolveIdentity(quotedMessage)
	assert.equal(quotedIdentity.phoneNumber, '212633333333@s.whatsapp.net')
	assert.equal(quotedIdentity.source, 'quoted')
	assert.deepEqual(await sock.findUserId({ key: { remoteJid: '120363000000000@g.us', participant: '123456@lid' } }), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' }, 'a message object resolves its author')
	assert.deepEqual(await sock.findUserId({ lid: '123456@lid' }), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' }, 'contact-like objects accept a known LID')
	const usernameMessage = { key: { participant: '123456@lid', participantUsername: 'neo_user' }, pushName: 'Neo User' }
	assert.deepEqual(await sock.findUserId('@neo_user', usernameMessage), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' }, 'a username already attached to a WhatsApp message resolves through its associated JID')
	const identity = await sock.resolveIdentity('@neo_user', usernameMessage)
	const freshUsernameMessage = {
		key: { participant: '777777@lid', participantAlt: '212677777777@s.whatsapp.net', participantUsername: 'fresh_user' },
		pushName: 'Fresh User'
	}
	const freshUsernameIdentity = await sock.resolveIdentity('@fresh_user', freshUsernameMessage)
	assert.equal(freshUsernameIdentity.phoneNumber, '212677777777@s.whatsapp.net', 'a username-matched message author reuses its explicit alternate PN without waiting for a stored mapping')
	assert.equal(freshUsernameIdentity.name, 'Fresh User')
	const numericMention = await sock.resolveIdentity('@212633333333', usernameMessage)
	assert.equal(numericMention.phoneNumber, '212633333333@s.whatsapp.net', 'a numeric @target is normalized as an international phone number')
	assert.equal(numericMention.username, undefined, 'an unrelated message username is not attached to an explicit phone target')
	await sock.signalRepository.lidMapping.storeLIDPNMappings([{ lid: '654321@lid', pn: '212644444444@s.whatsapp.net' }])
	const unrelatedMentionMessage = {
		key: { remoteJid: '120363000000000@g.us', participant: '212644444444@s.whatsapp.net' },
		message: { extendedTextMessage: { text: 'inspect @target', contextInfo: { mentionedJid: ['123456@lid'] } } }
	}
	const explicitOtherNumber = await sock.resolveIdentity('@212644444444', unrelatedMentionMessage)
	assert.equal(explicitOtherNumber.phoneNumber, '212644444444@s.whatsapp.net', 'an explicit number is never replaced by an unrelated single mention')
	assert.equal(explicitOtherNumber.lid, '654321@lid', 'the explicit number keeps its own stored LID rather than the mentioned user LID')
	const authorIdentity = await sock.resolveIdentity({
		key: {
			remoteJid: '120363000000000@g.us',
			participant: '123456@lid',
			participantAlt: '212633333333@s.whatsapp.net'
		},
		pushName: 'Alice'
	})
	assert.equal(authorIdentity.id, '123456@lid', 'the original LID remains the primary message identity')
	assert.equal(authorIdentity.phoneNumber, '212633333333@s.whatsapp.net')
	assert.equal(authorIdentity.name, 'Alice')
	const unknownIdentity = await sock.resolveIdentity('999999@lid')
	assert.equal(unknownIdentity.lid, '999999@lid')
	assert.equal(unknownIdentity.phoneNumber, undefined, 'an unknown LID never fabricates a phone number')
	assert.equal(unknownIdentity.resolved, true, 'a known LID is a valid partial identity')
	assert.deepEqual({
		id: identity.id, jid: identity.jid, phoneNumber: identity.phoneNumber, lid: identity.lid,
		username: identity.username, mention: identity.mention, mentionJid: identity.mentionJid,
		name: identity.name, source: identity.source, resolved: identity.resolved
	}, {
		id: '123456@lid', jid: '123456@lid', phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid',
		username: 'neo_user', mention: '@212633333333', mentionJid: '212633333333@s.whatsapp.net',
		name: 'Neo User', source: 'username', resolved: true
	}, 'rich resolver returns identifiers, mention data, username, display name and resolution provenance')
	const contactIdentity = await sock.resolveIdentity({
		id: '123456@lid', username: 'neo_user', name: 'Neo Contact',
		notify: 'Neo Notify', verifiedName: 'Neo Verified', imgUrl: null, status: 'Available'
	})
	assert.equal(contactIdentity.phoneNumber, '212633333333@s.whatsapp.net')
	assert.equal(contactIdentity.name, 'Neo Contact')
	assert.equal(contactIdentity.notify, 'Neo Notify')
	assert.equal(contactIdentity.verifiedName, 'Neo Verified')
	assert.equal(contactIdentity.username, 'neo_user')
	assert.equal(contactIdentity.imgUrl, null)
	assert.equal(contactIdentity.status, 'Available')
	await server.close()
	ok('findUserId: both directions, 400 for a group jid')
}

// 2c Linked Identity: username lookup and batch username fetch through USync
{
    const usernameJid = '100000000099@lid'
    const server = createMockServer({
        respond: (node) => {
            if (node.attrs.xmlns !== 'usync') return undefined
            const usync = node.content?.find(child => child.tag === 'usync')
            const queryNode = usync?.content?.find(child => child.tag === 'query')
            const protocol = queryNode?.content?.[0]?.tag
            const listNode = usync?.content?.find(child => child.tag === 'list')
            const requested = listNode?.content?.[0]
            if (protocol === 'contact') {
                return [{
                    tag: 'usync', attrs: {}, content: [{
                        tag: 'list', attrs: {}, content: [{
                            tag: 'user', attrs: { jid: usernameJid }, content: [
                                { tag: 'contact', attrs: { type: 'in' } }
                            ]
                        }]
                    }]
                }]
            }
            if (protocol === 'username') {
                return [{
                    tag: 'usync', attrs: {}, content: [{
                        tag: 'list', attrs: {}, content: [{
                            tag: 'user', attrs: { jid: requested?.attrs?.jid || usernameJid }, content: [
                                { tag: 'username', attrs: {}, content: 'neo_123' }
                            ]
                        }]
                    }]
                }]
            }
            return undefined
        }
    })
    const { sock } = server
    const identity = await sock.resolveIdentity('@neo_123')
    assert.equal(identity.id, usernameJid)
    assert.equal(identity.lid, usernameJid)
    assert.equal(identity.phoneNumber, undefined)
    assert.equal(identity.username, 'neo_123')
    assert.equal(identity.isContact, true)
    assert.equal(identity.source, 'username')
    assert.equal(identity.resolved, true)
    assert.deepEqual(await sock.findUserByUsername('neo_123'), { jid: usernameJid, contact: true })
    const usernames = await sock.fetchContactUsernames(usernameJid)
    assert.equal(usernames[0]?.id, usernameJid)
    assert.equal(usernames[0]?.username, 'neo_123')
    await server.close()
    ok('Linked Identity: username-to-JID lookup and batched username fetch')
}

// 3 requestPairingCode: validated input, companion_hello stanza, creds updated
{
	const server = createMockServer({ registered: false, config: { browser: Browsers.ubuntu('Chrome') } })
	const { sock } = server
	const updates = []
	sock.ev.on('creds.update', (update) => updates.push(update))
	await rejectsWith(sock.requestPairingCode('abc'), 400, /international format/)
	await rejectsWith(sock.requestPairingCode('0612'), 400)
	await rejectsWith(sock.requestPairingCode('212600000000', 'SHORT'), 400, /exactly 8 chars/)
	await rejectsWith(sock.requestPairingCode('212600000000', 'ABCD-EFG'), 400, /exactly 8 chars/)
	assert.equal(server.creds.me, undefined, 'a refused request leaves the credentials untouched')
	// companion_hello is an RPC: the mock server answers it with an empty result
	const [code, node] = await roundTrip(server, () => sock.requestPairingCode('+212 600-000-000', 'NEOCODE1'), null)
	assert.equal(code, 'NEOCODE1')
	assert.equal(server.creds.pairingCode, 'NEOCODE1')
	assert.equal(server.creds.me.id, '212600000000@s.whatsapp.net')
	assert.equal(updates.length, 1, 'creds.update emitted once')
	const reg = node.content[0]
	assert.equal(reg.tag, 'link_code_companion_reg')
	assert.equal(reg.attrs.stage, 'companion_hello')
	assert.equal(reg.attrs.jid, '212600000000@s.whatsapp.net')
	assert.equal(Buffer.from(reg.content.find((child) => child.tag === 'companion_platform_display').content).toString(), 'Chrome (Ubuntu)')
	const [generated] = await roundTrip(server, () => sock.requestPairingCode('212600000000'), null)
	assert.match(generated, /^[0-9A-Z]{8}$/, 'a generated code is 8 Crockford characters')
	await server.close()

	// a refused companion_hello rejects instead of handing back a code that can never link,
	// and leaves the credentials untouched so the next connection can pair again
	{
		const refused = createMockServer({ registered: false })
		const nextNode = refused.next()
		const pending = refused.sock.requestPairingCode('212600000000', 'NEOCODE2')
		const refusedNode = await nextNode
		refused.replyError(refusedNode, 429, 'rate-overlimit')
		await rejectsWith(pending, 429)
		assert.equal(refused.creds.me, undefined, 'a refused hello leaves the credentials untouched')
		assert.equal(refused.creds.pairingCode, undefined, 'a refused hello leaves no pairing code behind')
		await refused.close()
	}

	const paired = createMockServer()
	await rejectsWith(paired.sock.requestPairingCode('212600000000'), 409, /already paired/)
	assert.equal(paired.creds.me.id, '212600000001:7@s.whatsapp.net', 'a paired session keeps its identity')
	await paired.close()
	ok('requestPairingCode: 400 for bad number or code, 409 when paired, companion_hello sent')
}

// 4 query plumbing: waitForMessage, waitForSocketOpen
{
	const server = createMockServer()
	const { sock } = server
	await sock.waitForSocketOpen()
	const waiting = sock.waitForMessage('neo-tag-1', 1_000)
	await rejectsWith(sock.waitForMessage('neo-tag-1', 1_000), 409, /duplicate in-flight/)
	sock.ws.emit('TAG:neo-tag-1', { tag: 'iq', attrs: { id: 'neo-tag-1', type: 'result' } })
	assert.equal((await waiting).attrs.id, 'neo-tag-1')
	await rejectsWith(sock.waitForMessage('neo-tag-2', 20), DisconnectReason.timedOut, /Timed out waiting for response/)
	sock.ws.socket.readyState = 3
	await rejectsWith(sock.waitForSocketOpen(), DisconnectReason.connectionClosed)
	await server.close()
	ok('waitForMessage and waitForSocketOpen: response, 409 duplicate tag, 408 timeout, 428 closed')
}

// 5 waitForConnectionUpdate, bindWaitForConnectionUpdate, bindWaitForEvent
{
	const server = createMockServer()
	const { sock } = server
	const opened = sock.waitForConnectionUpdate(async (update) => update.connection === 'open', 1_000)
	sock.ev.emit('connection.update', { connection: 'connecting' })
	sock.ev.emit('connection.update', { connection: 'open' })
	await opened
	await rejectsWith(sock.waitForConnectionUpdate(async () => false, 20), DisconnectReason.timedOut)
	const waitForCreds = bindWaitForEvent(sock.ev, 'creds.update')
	const credsSeen = waitForCreds(async (update) => update.registered === true, 1_000)
	sock.ev.emit('creds.update', { registered: true })
	await credsSeen
	const waitForUpdate = bindWaitForConnectionUpdate(sock.ev)
	const pending = waitForUpdate(async (update) => update.connection === 'open', 1_000)
	const closeError = Rift.disconnect(DisconnectReason.connectionLost, 'closed by test')
	sock.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: closeError, date: new Date() } })
	await assert.rejects(pending, (error) => error === closeError)
	await server.close()
	ok('waitForConnectionUpdate and bindWaitForEvent: resolve on match, 408 on timeout, close error on close')
}

// 6 lifecycle: end handlers, onUnexpectedError, logout, getStatus
{
	const logger = recordingLogger()
	const server = createMockServer({ config: { logger } })
	const { sock } = server
	const order = []
	sock.registerConnectionEndHandler((error) => order.push(['connection', statusOf(error)]))
	sock.registerSocketEndHandler((error) => order.push(['socket', statusOf(error)]))
	sock.onUnexpectedError(new Error('boom in handler'), 'test handler')
	assert.ok(logger.records.some((record) => record.level === 'error' && /unexpected error in 'test handler'/.test(record.args.join(' '))))
	const nextNode = server.next()
	await sock.logout('done here')
	const node = await nextNode
	assert.equal(node.content[0].tag, 'remove-companion-device')
	assert.equal(node.content[0].attrs.jid, '212600000001:7@s.whatsapp.net')
	assert.equal(node.content[0].attrs.reason, 'user_initiated')
	await server.close()
	assert.equal(sock.getStatus(), 'destroyed')
	assert.deepEqual(
		order.map(([kind]) => kind).filter((kind, index, all) => all.indexOf(kind) === index),
		['socket'],
		'an idle socket that never opened runs only its socket end handlers'
	)
	ok('logout, end handlers, onUnexpectedError, getStatus')
}

// 7 connect, disconnect, destroy on a socket that never reaches WhatsApp
{
	const server = createMockServer()
	const { sock } = server
	await sock.disconnect()
	assert.notEqual(sock.getStatus(), 'destroyed', 'disconnect keeps the socket')
	await sock.destroy()
	assert.equal(sock.getStatus(), 'destroyed')
	await rejectsWith(sock.connect(), DisconnectReason.connectionClosed, /destroyed/)
	await sock.destroy()
	ok('disconnect keeps the socket, destroy releases it, connect after destroy is 428')
}

// 8 defaultReconnectPolicy
{
	const base = { initiatedBy: 'transport', attempt: 1, isLoggedIn: true }
	assert.equal(defaultReconnectPolicy({ ...base, statusCode: DisconnectReason.restartRequired }), 0)
	for (const statusCode of [DisconnectReason.loggedOut, DisconnectReason.forbidden, DisconnectReason.connectionReplaced, DisconnectReason.multideviceMismatch]) {
		assert.equal(defaultReconnectPolicy({ ...base, statusCode }), false, `stops on ${statusCode}`)
	}
	assert.equal(defaultReconnectPolicy({ ...base, statusCode: DisconnectReason.connectionLost, initiatedBy: 'local' }), false)
	assert.equal(defaultReconnectPolicy({ ...base, statusCode: DisconnectReason.connectionLost, isLoggedIn: false }), false)
	const delays = [1, 2, 3, 7, 20].map((attempt) => defaultReconnectPolicy({ ...base, statusCode: DisconnectReason.connectionLost, attempt }))
	const floors = [1_000, 2_000, 4_000, 30_000, 30_000]
	delays.forEach((delay, index) => assert.ok(delay >= floors[index] && delay < floors[index] + 250, `attempt backoff ${delay}`))
	ok('defaultReconnectPolicy: restart at once, stop on fatal or local, exponential backoff capped at 30 s')
}

// 9 fetchLatestBaileysVersion and fetchLatestWaWebVersion never throw
{
	const realFetch = globalThis.fetch
	try {
		globalThis.fetch = async () => new Response('// header\n\nexport const version = [2, 3000, 1234567890]\n', { status: 200 })
		assert.deepEqual(await fetchLatestBaileysVersion(), { version: [2, 3000, 1234567890], isLatest: true }, 'found anywhere in the file')
		globalThis.fetch = async () => new Response('nothing here', { status: 200 })
		let result = await fetchLatestBaileysVersion()
		assert.equal(result.isLatest, false)
		assert.equal(result.error.code, 'UNEXPECTED_RESPONSE')
		globalThis.fetch = async () => new Response('', { status: 503, statusText: 'Service Unavailable' })
		result = await fetchLatestBaileysVersion()
		assert.equal(statusOf(result.error), 503)
		globalThis.fetch = async () => new Response('self.__x={"client_revision":1029384756}', { status: 200 })
		assert.deepEqual(await fetchLatestWaWebVersion(), { version: [2, 3000, 1029384756], isLatest: true })
		globalThis.fetch = async () => new Response('no revision', { status: 200 })
		result = await fetchLatestWaWebVersion()
		assert.equal(result.isLatest, false)
		assert.equal(statusOf(result.error), 422)
		globalThis.fetch = async () => {
			throw new TypeError('network down')
		}
		result = await fetchLatestWaWebVersion()
		assert.equal(result.isLatest, false)
		assert.match(result.error.message, /network down/)
		assert.equal(result.version.length, 3, 'falls back to the bundled version')
	} finally {
		globalThis.fetch = realFetch
	}
	ok('fetchLatestBaileysVersion and fetchLatestWaWebVersion: parsed, or bundled version with the error')
}

// 10 Browsers
{
	assert.deepEqual(Browsers.ubuntu('Chrome'), ['Ubuntu', 'Chrome', '22.04.4'])
	assert.deepEqual(Browsers.macOS('Desktop'), ['Mac OS', 'Desktop', '14.4.1'])
	assert.equal(Browsers.appropriate('Chrome').length, 3)
	const sock = makeWASocket({ auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } }, autoConnect: false, logger: silentLogger, browser: Browsers.windows('Edge') })
	assert.equal(sock.getStatus(), 'idle')
	await sock.destroy()
	ok('Browsers: tuples for every platform')
}

console.log('ALL PASS connection-api')
