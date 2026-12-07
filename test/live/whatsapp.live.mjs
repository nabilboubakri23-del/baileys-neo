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
//
//   npm run test:live
//
// Statuses: received (the receiver got it as the expected type), delivered (delivery receipt),
// server ack, sent (no acknowledgement in time), fail (sendMessage threw or the wrong type arrived).
// Use dedicated test numbers: automated traffic can get a number restricted.
import { writeFileSync } from 'node:fs'
import makeWASocket, { Browsers, DisconnectReason, getContentType, inspectMessage, jidNormalizedUser, useSingleFileAuthState, WAMessageStatus } from '../../src/index.js'

const env = process.env
if (!env.NEO_LIVE_SESSION || !(env.NEO_LIVE_JID || env.NEO_LIVE_RECEIVER_SESSION)) {
	console.log('SKIP live tests: set NEO_LIVE_SESSION and NEO_LIVE_JID (or NEO_LIVE_RECEIVER_SESSION)')
	process.exit(0)
}

const WAIT_MS = 30_000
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
				const code = lastDisconnect?.error?.output?.statusCode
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
 * @param expectType message type the receiver must see, or undefined to skip the receive check
 */
const check = async (name, jid, content, expectType) => {
	const started = Date.now()
	const row = { name, status: 'fail', ms: 0 }
	try {
		const sent = await sender.sock.sendMessage(jid, content)
		const id = sent?.key?.id
		const receiving = receiver && expectType && jid === targetJid
		const [ack, delivered, arrived] = await Promise.all([
			waitFor(id, 'ack'),
			waitFor(id, 'delivered'),
			receiving ? waitFor(id, 'received') : undefined
		])
		if (receiving && arrived) {
			row.received = arrived
			row.status = arrived === expectType ? 'received' : 'fail'
			if (arrived !== expectType) row.error = `expected ${expectType}, received ${arrived}`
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
	}
}

const stamp = new Date().toISOString()
const text = await check('text', targetJid, { text: `Baileys-Neo live check ${stamp}` }, 'extendedTextMessage')
await check('native flow buttons', targetJid, {
	interactiveButtons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Ping', id: '.ping' }) }],
	text: 'Baileys-Neo live check: buttons'
})
await check('poll', targetJid, { poll: { name: 'Baileys-Neo live check', values: ['A', 'B'], selectableCount: 1 } })
await check('flow reply', targetJid, { flowReply: { id: '.ping', text: 'Ping' } }, 'interactiveResponseMessage')
await check('ephemeral wrapper', targetJid, { text: 'Baileys-Neo live check: ephemeral', ephemeral: true })
if (text) await check('reaction', targetJid, { react: { text: '✅', key: text.key } })
if (env.NEO_LIVE_KEEP_JID) {
	const kept = await check('keep target', env.NEO_LIVE_KEEP_JID, { text: `Keep in Chat target ${stamp}` })
	if (kept) {
		await check('keep in chat', env.NEO_LIVE_KEEP_JID, { keepInChat: kept.key })
		await check('keep in chat (undo)', env.NEO_LIVE_KEEP_JID, { keepInChat: kept.key, undo: true })
	}
}
if (env.NEO_LIVE_PAYMENTS) {
	await check('payment invitation', targetJid, { paymentInvite: { service: 'UPI', expiry: 3600 } }, 'paymentInviteMessage')
	await check('invoice', targetJid, { invoice: { note: 'Baileys-Neo live check', token: `INV-${Date.now()}` } }, 'invoiceMessage')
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
