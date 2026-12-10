// Live integration check against real WhatsApp servers (NABIL).
//
// Payload tests prove a message is built correctly; this script proves WhatsApp accepts it,
// delivers it and, with a second account, that it arrives as the expected message type.
//
//   NEO_LIVE_SESSION=./sender.json            single-file auth state of a paired sender account
//   NEO_LIVE_KEY=<key>                         its encryption key (optional, recommended)
//   NEO_LIVE_RECEIVER_SESSION=./receiver.json  paired receiver account (optional, enables receive checks)
//   NEO_LIVE_RECEIVER_KEY=<key>                its encryption key (optional)
//   NEO_LIVE_JID=2126xxxxxxxx@s.whatsapp.net   target chat (defaults to the receiver account)
//   NEO_LIVE_PAYMENTS=1                        also send payment invitation and invoice
//   NEO_LIVE_KEEP_JID=...                      chat with disappearing messages for Keep in Chat
//   NEO_LIVE_REPORT=./live-report.json         write the results as JSON
//   NEO_LIVE_GROUP_JID=1203...@g.us            also send the priority features to a test group
//   NEO_LIVE_ONLY=carousel,keep in chat        run only these checks (names as in the report)
//
//   npm run test:live
//
// Statuses: received (the receiver got it as the expected message type), delivered (delivery receipt),
// server ack, sent (no acknowledgement in time), fail (sendMessage threw or the wrong type arrived).
// Acceptance is automatic; how a message is displayed is not. Priority features (AI rich responses,
// native flow, carousel, payments, Keep in Chat, interactive as template) are marked `visual` in the
// report: confirm them on the receiving phone before recording them in COMPATIBILITY.md.
// Use dedicated test numbers: automated traffic can get a number restricted.
import { ensureCrypto } from '../../src/index.js'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import makeWASocket, { Browsers, DisconnectReason, getContentType, inspectMessage, jidNormalizedUser, useSingleFileAuthState, WAMessageStatus } from '../../src/index.js'

await ensureCrypto()


const env = process.env
if (!env.NEO_LIVE_SESSION || !(env.NEO_LIVE_JID || env.NEO_LIVE_RECEIVER_SESSION)) {
	console.log('SKIP live tests: set NEO_LIVE_SESSION and NEO_LIVE_JID (or NEO_LIVE_RECEIVER_SESSION)')
	process.exit(0)
}

const WAIT_MS = 30_000
const PACE_MS = 2_000
const PREREQUISITES = new Set(['text', 'keep target'])
const only = env.NEO_LIVE_ONLY ? new Set(env.NEO_LIVE_ONLY.split(',').map(name => name.trim())) : undefined
const silent = { level: 'silent', child() { return this }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} }

/** Open a paired session; rejects when it needs pairing or was logged out. */
const connect = async (file, key) => {
	const auth = await useSingleFileAuthState(file, key ? { encryptionKey: key } : {})
	const sock = makeWASocket({ auth: auth.state, logger: silent, browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false, globalPlugins: false })
	sock.ev.on('creds.update', auth.saveCreds)
	await new Promise((resolve, reject) => {
		sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
			if (qr) reject(new Error(`${file} is not paired; pair it first`))
			if (connection === 'open') resolve()
			if (connection === 'close') {
				const code = lastDisconnect?.error?.statusCode
				reject(new Error(code === DisconnectReason.loggedOut ? `${file} was logged out` : `Connection closed (${code})`))
			}
		})
	})
	return { sock, auth }
}

const sender = await connect(env.NEO_LIVE_SESSION, env.NEO_LIVE_KEY)
const receiver = env.NEO_LIVE_RECEIVER_SESSION ? await connect(env.NEO_LIVE_RECEIVER_SESSION, env.NEO_LIVE_RECEIVER_KEY) : undefined
const targetJid = env.NEO_LIVE_JID ?? jidNormalizedUser(receiver.sock.user.id)

/** One waiter per message id and stage. */
const waiters = new Map()
const waitFor = (id, stage) => new Promise(resolve => {
	const timer = setTimeout(() => resolve(undefined), WAIT_MS)
	waiters.set(`${id}:${stage}`, value => { clearTimeout(timer); resolve(value ?? true) })
})
const settle = (id, stage, value) => {
	waiters.get(`${id}:${stage}`)?.(value)
	waiters.delete(`${id}:${stage}`)
}
sender.sock.ev.on('messages.update', updates => {
	for (const { key, update } of updates) {
		const status = update.status ?? 0
		if (status >= WAMessageStatus.SERVER_ACK) settle(key.id, 'ack')
		if (status >= WAMessageStatus.DELIVERY_ACK) settle(key.id, 'delivered')
	}
})
receiver?.sock.ev.on('messages.upsert', ({ messages }) => {
	for (const msg of messages) {
		if (!msg.message || !msg.key.id) continue
		settle(msg.key.id, 'received', inspectMessage(msg.message)?.type ?? getContentType(msg.message))
	}
})

const results = []
/**
 * Send one feature and follow it through ack, delivery and (with a receiver) arrival.
 * @param content sendMessage content, or a function that sends and returns `{ key }` or `{ messageId }`
 * @param expectType message type the receiver must see, '*' for any type (recorded), undefined to skip
 * @param visual true when the display must still be confirmed on the receiving phone
 */
const check = async (name, jid, content, expectType, visual = false) => {
	// prerequisites of other checks always run
	if (only && !only.has(name) && !PREREQUISITES.has(name)) return
	const started = Date.now()
	const row = { name, status: 'fail', ms: 0, visual }
	try {
		const sent = typeof content === 'function' ? await content(jid) : await sender.sock.sendMessage(jid, content)
		const id = sent?.key?.id ?? sent?.messageId
		const receiving = receiver && expectType && jid === targetJid
		const [ack, delivered, arrived] = await Promise.all([
			waitFor(id, 'ack'),
			waitFor(id, 'delivered'),
			receiving ? waitFor(id, 'received') : undefined
		])
		if (receiving && arrived) {
			row.received = arrived
			const matches = expectType === '*' || arrived === expectType
			row.status = matches ? 'received' : 'fail'
			if (!matches) row.error = `expected ${expectType}, received ${arrived}`
		}
		else row.status = delivered ? 'delivered' : ack ? 'server ack' : 'sent'
		row.id = id
		results.push(row)
		return sent
	}
	catch (error) {
		row.error = error.message
		results.push(row)
	}
	finally {
		row.ms = Date.now() - started
		await new Promise(resolve => setTimeout(resolve, PACE_MS))
	}
}

const stamp = new Date().toISOString()
const text = await check('text', targetJid, { text: `Baileys-Neo live check ${stamp}` }, 'extendedTextMessage')
await check('poll', targetJid, { poll: { name: 'Baileys-Neo live check', values: ['A', 'B'], selectableCount: 1 } }, '*')
await check('flow reply', targetJid, { flowReply: { id: '.ping', text: 'Ping' } }, 'interactiveResponseMessage')
await check('ephemeral wrapper', targetJid, { text: 'Baileys-Neo live check: ephemeral', ephemeral: true }, '*')

// priority features: acceptance and delivery are automatic, the display is confirmed on the phone
const quickReply = (text, id) => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: text, id }) })
const cardImage = fileURLToPath(new URL('./fixtures/card.jpg', import.meta.url))
const carousel = (title, withImage) => ({
	interactiveMessage: {
		title,
		footer: 'Baileys-Neo',
		carouselMessage: {
			cards: ['A', 'B'].map(card => ({
				header: withImage ? { title: `Card ${card}`, imageMessage: { url: cardImage } } : { title: `Card ${card}` },
				body: { text: `Card ${card} body` },
				footer: { text: 'Baileys-Neo' },
				nativeFlowMessage: { buttons: [quickReply('Select', `.card_${card}`)] }
			}))
		}
	}
})
/**
 * Priority features to one chat. `suffix` names the chat in the report (for example ' (group)').
 */
const priority = async (jid, suffix = '') => {
	await check(`native flow${suffix}`, jid, {
		text: 'Baileys-Neo live check: native flow',
		interactiveButtons: [quickReply('Ping', '.ping')]
	}, '*', true)
	await check(`interactive as template${suffix}`, jid, {
		text: 'Baileys-Neo live check: interactive as template',
		interactiveButtons: [{ text: 'Menu', id: '.menu' }],
		interactiveAsTemplate: true
	}, '*', true)
	await check(`carousel${suffix}`, jid, carousel('Baileys-Neo live check: carousel', false), '*', true)
	// WhatsApp clients may only draw carousel cards that carry a media header
	await check(`carousel (image cards)${suffix}`, jid, carousel('Baileys-Neo live check: carousel with images', true), '*', true)
	await check(`ai rich: table${suffix}`, jid, to => sender.sock.sendTable(to, 'Baileys-Neo live check', ['Feature', 'Status'], [['Table', 'sent'], ['Rows', '2']]), '*', true)
	await check(`ai rich: code block${suffix}`, jid, to => sender.sock.sendCodeBlock(to, 'console.log("Baileys-Neo live check")'), '*', true)
}
await priority(targetJid)
// some interactive formats behave differently in groups: repeat them in a test group when given
if (env.NEO_LIVE_GROUP_JID) await priority(env.NEO_LIVE_GROUP_JID, ' (group)')
if (text) await check('reaction', targetJid, { react: { text: '✅', key: text.key } })
if (env.NEO_LIVE_KEEP_JID) {
	const kept = await check('keep target', env.NEO_LIVE_KEEP_JID, { text: `Keep in Chat target ${stamp}` })
	if (kept) {
		await check('keep in chat', env.NEO_LIVE_KEEP_JID, { keepInChat: kept.key }, undefined, true)
		await check('keep in chat (undo)', env.NEO_LIVE_KEEP_JID, { keepInChat: kept.key, undo: true }, undefined, true)
	}
}
if (env.NEO_LIVE_PAYMENTS) {
	await check('payment invitation', targetJid, { paymentInvite: { service: 'UPI', expiry: 3600 } }, 'paymentInviteMessage', true)
	await check('invoice', targetJid, { invoice: { note: 'Baileys-Neo live check', token: `INV-${Date.now()}` } }, 'invoiceMessage', true)
}

for (const side of [sender, receiver].filter(Boolean)) {
	await side.auth.flush()
	side.sock.end(undefined)
}
console.table(results)
if (env.NEO_LIVE_REPORT) {
	writeFileSync(env.NEO_LIVE_REPORT, JSON.stringify({ at: stamp, receiver: !!receiver, results }, null, '\t') + '\n')
}
const failed = results.filter(r => r.status === 'fail')
console.log(failed.length ? `FAIL live: ${failed.length} of ${results.length}` : `ALL PASS live (${results.length})`)
process.exit(failed.length ? 1 : 0)
