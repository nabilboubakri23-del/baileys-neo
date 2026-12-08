// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 12: the Advanced category. The compatibility layer and the inspector have their
// own suites (message-compat, message-inspector); this suite covers the rest of
// docs/api/advanced.md: business catalog and profile, call links, bots, USync, raw stanzas,
// inspector helpers and the LT hash.
import assert from 'node:assert/strict'
import {
	ADVANCED_MESSAGE_TYPES,
	LT_HASH_ANTI_TAMPERING,
	USyncQuery,
	USyncUser,
	buildAdvancedMessage,
	createMessageCompat,
	inspectContextInfo,
	inspectMedia
} from '../src/index.js'
import { encodeBinaryNode } from '../src/WABinary/index.js'
import { createMockServer, roundTrip } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const throwsWith = (fn, statusCode, pattern) =>
	assert.throws(fn, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const BUSINESS = '212611111111@s.whatsapp.net'
const text = (value) => Buffer.from(value)
const productNode = (id, name, price) => ({
	tag: 'product',
	attrs: { is_hidden: 'false' },
	content: [
		{ tag: 'id', attrs: {}, content: text(id) },
		{ tag: 'name', attrs: {}, content: text(name) },
		{ tag: 'price', attrs: {}, content: text(String(price)) },
		{ tag: 'currency', attrs: {}, content: text('MAD') },
		{ tag: 'media', attrs: {}, content: [{ tag: 'image', attrs: {}, content: [{ tag: 'request_image_url', attrs: {}, content: text('https://example.com/p.jpg') }, { tag: 'original_image_url', attrs: {}, content: text('https://example.com/p-full.jpg') }] }] }
	]
})

// 1 business catalog and profile
{
	const server = createMockServer({
		respond: (node) => {
			if (node.tag !== 'iq') return undefined
			const child = node.content?.[0]
			switch (child?.tag) {
				case 'product_catalog':
					return { tag: 'product_catalog', attrs: {}, content: [productNode('P1', 'Tea', 20), { tag: 'paging', attrs: {}, content: [{ tag: 'after', attrs: {}, content: text('CURSOR2') }] }] }
				case 'collections':
					return { tag: 'collections', attrs: {}, content: [{ tag: 'collection', attrs: {}, content: [{ tag: 'id', attrs: {}, content: text('C1') }, { tag: 'name', attrs: {}, content: text('Drinks') }, productNode('P1', 'Tea', 20)] }] }
				case 'order':
					return { tag: 'order', attrs: {}, content: [{ tag: 'price', attrs: {}, content: [{ tag: 'total', attrs: {}, content: text('40') }, { tag: 'currency', attrs: {}, content: text('MAD') }] }, { tag: 'product', attrs: {}, content: [{ tag: 'id', attrs: {}, content: text('P1') }, { tag: 'name', attrs: {}, content: text('Tea') }, { tag: 'price', attrs: {}, content: text('20') }, { tag: 'currency', attrs: {}, content: text('MAD') }, { tag: 'quantity', attrs: {}, content: text('2') }] }] }
				case 'product_catalog_add':
				case 'product_catalog_edit': {
					const sent = child.content[0]
					const name = Buffer.from(sent.content.find((part) => part.tag === 'name')?.content ?? 'Tea').toString()
					return { tag: child.tag, attrs: {}, content: [productNode('P9', name, 25)] }
				}
				case 'product_catalog_delete':
					return { tag: 'product_catalog_delete', attrs: { deleted_count: String(child.content.length) } }
				default:
					return null
			}
		}
	})
	const { sock } = server
	const catalog = await sock.getCatalog({ jid: BUSINESS, limit: 5 })
	assert.deepEqual([catalog.products[0].id, catalog.products[0].name, catalog.products[0].price, catalog.nextPageCursor], ['P1', 'Tea', 20, 'CURSOR2'])
	const catalogQuery = server.sent.at(-1).content[0]
	assert.equal(catalogQuery.attrs.jid, BUSINESS)
	assert.equal(Buffer.from(catalogQuery.content[0].content).toString(), '5')
	await sock.getCatalog({ jid: BUSINESS, cursor: 'CURSOR2' })
	assert.equal(Buffer.from(server.sent.at(-1).content[0].content.at(-1).content).toString(), 'CURSOR2')
	await sock.getCatalog()
	assert.equal(server.sent.at(-1).content[0].attrs.jid, '212600000001@s.whatsapp.net', 'no jid: your own catalog')

	const { collections } = await sock.getCollections(BUSINESS)
	assert.deepEqual([collections[0].id, collections[0].name, collections[0].products.length], ['C1', 'Drinks', 1])
	const order = await sock.getOrderDetails('ORDER1', 'dG9rZW4=')
	assert.deepEqual(order, { price: { total: 40, currency: 'MAD' }, products: [{ id: 'P1', name: 'Tea', imageUrl: undefined, price: 20, currency: 'MAD', quantity: 2 }] })
	await rejectsWith(sock.getOrderDetails('ORDER1'), 400, /token/)

	const draft = { name: 'Mint tea', price: 25, currency: 'MAD', images: [{ url: 'https://mmg.whatsapp.net/p.jpg' }] }
	const created = await sock.productCreate(draft)
	assert.equal(created.id, 'P9')
	assert.equal(draft.isHidden, undefined, "the caller's object is not changed")
	assert.equal(server.sent.at(-1).content[0].content[0].attrs.is_hidden, 'false')
	await rejectsWith(sock.productCreate({ price: 1 }), 400, /at least a name/)
	const updated = await sock.productUpdate('P9', { price: 30 })
	assert.equal(updated.id, 'P9', 'an update without images works')
	await rejectsWith(sock.productUpdate('P9'), 400)
	assert.deepEqual(await sock.productDelete(['P1', 'P9']), { deleted: 2 })
	await rejectsWith(sock.productDelete([]), 400, /non-empty array/)

	const [, profile] = await roundTrip(server, () => sock.updateBussinesProfile({ description: 'Fresh tea', email: 'hi@tea.example', websites: ['https://tea.example'], hours: { timezone: 'Africa/Casablanca', days: [{ day: 'mon', mode: 'specific_hours', openTimeInMinutes: 540, closeTimeInMinutes: 1080 }] } }))
	const fields = profile.content[0].content
	assert.deepEqual(fields.map((field) => field.tag), ['email', 'description', 'website', 'business_hours'])
	assert.deepEqual(fields[3].content[0].attrs, { day_of_week: 'mon', mode: 'specific_hours', open_time: '540', close_time: '1080' })
	await rejectsWith(sock.updateBussinesProfile({ websites: 'https://tea.example' }), 400, /websites must be an array/)
	await rejectsWith(sock.updateBussinesProfile({ hours: { days: [] } }), 400, /hours must be/)
	const [, removed] = await roundTrip(server, () => sock.removeCoverPhoto(123))
	assert.deepEqual(removed.content[0].content[0].attrs, { op: 'delete', id: '123' })
	await rejectsWith(sock.removeCoverPhoto(), 400)
	await rejectsWith(sock.updateCoverPhoto(), 400)
	await server.close()
	ok('getCatalog, getCollections, getOrderDetails, productCreate, productUpdate (no images), productDelete, updateBussinesProfile, updateCoverPhoto, removeCoverPhoto')
}

// 2 call links, bots, USync, raw stanzas
{
	const server = createMockServer({
		respond: (node) => {
			if (node.tag === 'call') return { tag: 'link_create', attrs: { token: 'CALLTOKEN' } }
			if (node.attrs.xmlns === 'bot') return { tag: 'bot', attrs: {}, content: [{ tag: 'section', attrs: { type: 'all' }, content: [{ tag: 'bot', attrs: { jid: '867051314767696@bot', persona_id: 'P1' } }] }] }
			if (node.attrs.xmlns === 'usync') return { tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {}, content: [{ tag: 'user', attrs: { jid: BUSINESS }, content: [{ tag: 'status', attrs: { t: '1700000000' }, content: text('Open') }] }] }] }
			if (node.attrs.xmlns === 'w:p') return null
			return undefined
		}
	})
	const { sock } = server
	assert.equal(await sock.createCallLink('video'), 'CALLTOKEN')
	assert.deepEqual(server.sent.at(-1).content[0].attrs, { media: 'video' })
	await sock.createCallLink('audio', { startTime: 1_800_000_000 })
	assert.equal(server.sent.at(-1).content[0].content[0].attrs.start_time, '1800000000')
	await rejectsWith(sock.createCallLink('screen'), 400, /'audio' or 'video'/)
	assert.deepEqual(await sock.getBotListV2(), [{ jid: '867051314767696@bot', personaId: 'P1' }])

	const result = await sock.executeUSyncQuery(new USyncQuery().withStatusProtocol().withUser(new USyncUser().withId(BUSINESS)))
	assert.equal(result.list[0].status.status, 'Open')
	await rejectsWith(sock.executeUSyncQuery(new USyncQuery()), 400, /at least one protocol/)
	await rejectsWith(sock.executeUSyncQuery({}), 400, /needs a USyncQuery/)

	const [answer, ping] = await roundTrip(server, () => sock.query({ tag: 'iq', attrs: { to: '@s.whatsapp.net', type: 'get', xmlns: 'w:p' }, content: [{ tag: 'ping', attrs: {} }] }))
	assert.equal(answer.attrs.type, 'result')
	assert.ok(ping.attrs.id, 'query adds an id')
	const next = server.next()
	await sock.sendNode({ tag: 'presence', attrs: { type: 'available', name: 'Neo' } })
	assert.equal((await next).tag, 'presence', 'sendNode sends without waiting for an answer')
	const raw = server.next()
	await sock.sendRawMessage(encodeBinaryNode({ tag: 'presence', attrs: { type: 'unavailable' } }))
	assert.equal((await raw).attrs.type, 'unavailable', 'sendRawMessage frames and sends encoded bytes')
	sock.ws.socket.readyState = 3
	await rejectsWith(sock.sendRawMessage(encodeBinaryNode({ tag: 'presence', attrs: {} })), 428, /Connection Closed/)
	await server.close()

	const unpaired = createMockServer({ registered: false })
	await rejectsWith(unpaired.sock.sendPeerDataOperationMessage({}), 428, /Not authenticated/)
	await unpaired.close()
	ok('createCallLink, getBotListV2, executeUSyncQuery, query, sendNode, sendRawMessage, sendPeerDataOperationMessage')
}

// 3 compatibility layer, inspector helpers, LT hash
{
	assert.ok(ADVANCED_MESSAGE_TYPES.includes('interactive') && ADVANCED_MESSAGE_TYPES.includes('text'))
	assert.deepEqual(buildAdvancedMessage({ type: 'text', text: 'Hello' }), { type: 'text', kind: 'content', content: { text: 'Hello' } })
	assert.equal(buildAdvancedMessage({ type: 'table', title: 'T', headers: ['A'], rows: [['1']] }).kind, 'rich')
	throwsWith(() => buildAdvancedMessage({ type: 'hologram' }), 400, /Unknown message type/)
	throwsWith(() => createMessageCompat({}), 400, /needs a socket/)
	const sent = []
	const compat = createMessageCompat({ sendMessage: async (jid, content) => (sent.push(content), { key: { id: 'X' } }), relayMessage: async () => 'X' })
	await compat.send(BUSINESS, { type: 'text', text: 'Hi' })
	assert.equal(sent.length, 1)

	const context = inspectContextInfo({ stanzaId: 'Q1', participant: BUSINESS, mentionedJid: [BUSINESS], forwardingScore: 3, isForwarded: true })
	assert.equal(context.quoted.id, 'Q1')
	assert.deepEqual(context.mentions, [BUSINESS])
	assert.equal(context.forwarded.score, 3)
	assert.equal(inspectContextInfo(undefined), undefined)
	const media = inspectMedia('imageMessage', { imageMessage: { mimetype: 'image/jpeg', fileLength: 1024, width: 10, height: 20, directPath: '/v/x', mediaKey: Buffer.alloc(32) } })
	assert.equal(media.mimetype, 'image/jpeg')
	assert.equal(media.fileLength, 1024)

	const base = new Uint8Array(128)
	const value = new Uint8Array(32).fill(7)
	const added = LT_HASH_ANTI_TAMPERING.subtractThenAdd(base, [], [value])
	const back = LT_HASH_ANTI_TAMPERING.subtractThenAdd(added, [value], [])
	assert.deepEqual([...back], [...base], 'adding then removing a value returns the same hash')
	assert.notDeepEqual([...added], [...base])
	ok('ADVANCED_MESSAGE_TYPES, buildAdvancedMessage, createMessageCompat (400), inspectContextInfo, inspectMedia, LT_HASH_ANTI_TAMPERING')
}

console.log('ALL PASS advanced-api')
