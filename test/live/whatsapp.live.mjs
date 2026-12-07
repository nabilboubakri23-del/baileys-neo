// Live integration check against real WhatsApp servers (NABIL).
//
// Payload tests prove a message is built correctly; this script proves WhatsApp accepts it.
// It sends each feature to a test chat and waits for the server acknowledgement.
//
//   NEO_LIVE_SESSION=./live-session.json   single-file auth state of a paired test account
//   NEO_LIVE_KEY=<base64 key>               its encryption key (optional, recommended)
//   NEO_LIVE_JID=2126xxxxxxxx@s.whatsapp.net  chat that receives the test messages
//   NEO_LIVE_PAYMENTS=1                     also send payment invitation and invoice
//   NEO_LIVE_KEEP_JID=...                   chat with disappearing messages for Keep in Chat
//
//   npm run test:live
//
// Without NEO_LIVE_SESSION and NEO_LIVE_JID the script skips. Use a dedicated test account:
// automated traffic can get a number restricted.
import makeWASocket, { Browsers, DisconnectReason, useSingleFileAuthState, WAMessageStatus } from '../../src/index.js'

const { NEO_LIVE_SESSION, NEO_LIVE_KEY, NEO_LIVE_JID, NEO_LIVE_PAYMENTS, NEO_LIVE_KEEP_JID } = process.env
if (!NEO_LIVE_SESSION || !NEO_LIVE_JID) {
	console.log('SKIP live tests: set NEO_LIVE_SESSION and NEO_LIVE_JID')
	process.exit(0)
}

const ACK_TIMEOUT_MS = 30_000
const silent = { level: 'silent', child() { return this }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} }
const auth = await useSingleFileAuthState(NEO_LIVE_SESSION, NEO_LIVE_KEY ? { encryptionKey: NEO_LIVE_KEY } : {})
const sock = makeWASocket({ auth: auth.state, logger: silent, browser: Browsers.ubuntu('Chrome'), markOnlineOnConnect: false })
sock.ev.on('creds.update', auth.saveCreds)

await new Promise((resolve, reject) => {
	sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
		if (qr) reject(new Error('The live session is not paired; pair it first'))
		if (connection === 'open') resolve()
		if (connection === 'close') {
			const code = lastDisconnect?.error?.output?.statusCode
			reject(new Error(code === DisconnectReason.loggedOut ? 'The live session was logged out' : `Connection closed (${code})`))
		}
	})
})

const acked = new Map()
sock.ev.on('messages.update', updates => {
	for (const { key, update } of updates) {
		if (key.id && (update.status ?? 0) >= WAMessageStatus.SERVER_ACK) acked.get(key.id)?.()
	}
})
const waitForAck = id => new Promise(resolve => {
	const timer = setTimeout(() => resolve(false), ACK_TIMEOUT_MS)
	acked.set(id, () => { clearTimeout(timer); resolve(true) })
})

const results = []
const check = async (name, jid, content) => {
	const started = Date.now()
	try {
		const sent = await sock.sendMessage(jid, content)
		const ack = sent?.key?.id ? await waitForAck(sent.key.id) : false
		results.push({ name, status: ack ? 'pass' : 'sent, no ack', ms: Date.now() - started })
		return sent
	}
	catch (error) {
		results.push({ name, status: 'fail', ms: Date.now() - started, error: error.message })
	}
}

const stamp = new Date().toISOString()
const text = await check('text', NEO_LIVE_JID, { text: `Baileys-Neo live check ${stamp}` })
await check('native flow buttons', NEO_LIVE_JID, {
	interactiveButtons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Ping', id: '.ping' }) }],
	text: 'Baileys-Neo live check: buttons'
})
await check('poll', NEO_LIVE_JID, { poll: { name: 'Baileys-Neo live check', values: ['A', 'B'], selectableCount: 1 } })
await check('flow reply', NEO_LIVE_JID, { flowReply: { id: '.ping', text: 'Ping' } })
if (text) await check('reaction', NEO_LIVE_JID, { react: { text: '✅', key: text.key } })
if (NEO_LIVE_KEEP_JID) {
	const kept = await check('keep target', NEO_LIVE_KEEP_JID, { text: `Keep in Chat target ${stamp}` })
	if (kept) {
		await check('keep in chat', NEO_LIVE_KEEP_JID, { keepInChat: kept.key })
		await check('keep in chat (undo)', NEO_LIVE_KEEP_JID, { keepInChat: kept.key, undo: true })
	}
}
if (NEO_LIVE_PAYMENTS) {
	await check('payment invitation', NEO_LIVE_JID, { paymentInvite: { service: 'UPI', expiry: 3600 } })
	await check('invoice', NEO_LIVE_JID, { invoice: { note: 'Baileys-Neo live check', token: `INV-${Date.now()}` } })
}

await auth.flush()
sock.end(undefined)
console.table(results)
const failed = results.filter(r => r.status === 'fail')
console.log(failed.length ? `FAIL live: ${failed.length} of ${results.length}` : `ALL PASS live (${results.length})`)
process.exit(failed.length ? 1 : 0)
