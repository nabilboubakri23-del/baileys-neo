// Pair a dedicated test account into an encrypted single-file session for the live check (NABIL).
//
//   NEO_PAIR_PHONE=2126xxxxxxxx node scripts/pair-live-session.mjs
//   NEO_PAIR_FILE=./sender.json NEO_PAIR_KEY=<key> NEO_PAIR_PHONE=2126xxxxxxxx node scripts/pair-live-session.mjs
//
// Enter the printed code in WhatsApp > Linked devices > Link with phone number.
// The session file defaults to ./live-<phone>.json, so two accounts never share a file.
// Without NEO_PAIR_KEY a new key is generated and printed once: store it as a secret.
// An existing session file is never opened with a new key; a failed pairing leaves no file behind.
import { existsSync, rmSync } from 'node:fs'
import makeWASocket, { Browsers, DisconnectReason, generateAuthKey, useSingleFileAuthState } from '../src/index.js'

const phone = (process.env.NEO_PAIR_PHONE ?? '').replace(/\D/g, '')
if (!phone) {
	console.error('Set NEO_PAIR_PHONE to the test number, digits with country code')
	process.exit(1)
}
const file = process.env.NEO_PAIR_FILE ?? `./live-${phone}.json`
if (existsSync(file) && !process.env.NEO_PAIR_KEY) {
	console.error(`${file} already exists. Pass its key with NEO_PAIR_KEY, choose another NEO_PAIR_FILE, or delete it to pair again.`)
	process.exit(1)
}
const createdHere = !existsSync(file)
const key = process.env.NEO_PAIR_KEY ?? generateAuthKey()
const silent = { level: 'silent', child() { return this }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} }
const MAX_ATTEMPTS = 5

let codeRequested = false
let paired = false
let attempts = 0

/** Exit with an error; remove the session file this run created if pairing never finished. */
const fail = (message) => {
	console.error(message)
	if (!paired && createdHere) rmSync(file, { force: true })
	process.exit(1)
}

const start = async () => {
	attempts++
	const auth = await useSingleFileAuthState(file, { encryptionKey: key })
	const sock = makeWASocket({ auth: auth.state, logger: silent, browser: Browsers.ubuntu('Chrome'), globalPlugins: false })
	sock.ev.on('creds.update', auth.saveCreds)
	sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
		// the server is ready for a pairing request once it offers a QR; ask once per run
		if (qr && !codeRequested && !auth.state.creds.registered) {
			codeRequested = true
			try {
				console.log(`Pairing code: ${await sock.requestPairingCode(phone)}`)
			}
			catch (error) {
				codeRequested = false
				console.error(`Pairing code request failed (${error.message}); retrying`)
			}
		}
		if (connection === 'open') {
			paired = true
			await auth.flush()
			console.log(`Paired ${sock.user.id}. Session saved to ${file}`)
			if (!process.env.NEO_PAIR_KEY) {
				console.log(`\nEncryption key for ${file} (store it as a secret, it is shown once):\n${key}`)
			}
			sock.end(undefined)
			process.exit(0)
		}
		if (connection === 'close') {
			const code = lastDisconnect?.error?.output?.statusCode
			await auth.close()
			if (code === DisconnectReason.loggedOut) fail('Logged out by WhatsApp; pair again')
			if (!auth.state.creds.registered && attempts >= MAX_ATTEMPTS) fail(`Pairing did not complete after ${MAX_ATTEMPTS} connections`)
			start()
		}
	})
}
process.on('SIGINT', () => fail('Interrupted'))
await start()
