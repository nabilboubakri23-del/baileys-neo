// Pair a dedicated test account into an encrypted single-file session for the live check (NABIL).
//
//   NEO_PAIR_FILE=./sender.json NEO_PAIR_KEY=<key> NEO_PAIR_PHONE=2126xxxxxxxx node scripts/pair-live-session.mjs
//
// Enter the printed code in WhatsApp > Linked devices > Link with phone number.
// Without NEO_PAIR_KEY a new key is generated and printed once: store it as a secret.
import makeWASocket, { Browsers, DisconnectReason, generateAuthKey, useSingleFileAuthState } from '../src/index.js'

const file = process.env.NEO_PAIR_FILE ?? './live-session.json'
const phone = (process.env.NEO_PAIR_PHONE ?? '').replace(/\D/g, '')
if (!phone) {
	console.error('Set NEO_PAIR_PHONE to the test number, digits with country code')
	process.exit(1)
}
const key = process.env.NEO_PAIR_KEY ?? generateAuthKey()
if (!process.env.NEO_PAIR_KEY) console.log(`Encryption key (store it as a secret, it is shown once):\n${key}\n`)
const silent = { level: 'silent', child() { return this }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} }

const start = async () => {
	const auth = await useSingleFileAuthState(file, { encryptionKey: key })
	const sock = makeWASocket({ auth: auth.state, logger: silent, browser: Browsers.ubuntu('Chrome'), globalPlugins: false })
	sock.ev.on('creds.update', auth.saveCreds)
	if (!auth.state.creds.registered) {
		setTimeout(async () => console.log(`Pairing code: ${await sock.requestPairingCode(phone)}`), 3000)
	}
	sock.ev.on('connection.update', async ({ connection, lastDisconnect }) => {
		if (connection === 'open') {
			await auth.flush()
			console.log(`Paired ${sock.user.id}. Session saved to ${file}`)
			sock.end(undefined)
			process.exit(0)
		}
		if (connection === 'close') {
			const code = lastDisconnect?.error?.output?.statusCode
			if (code === DisconnectReason.loggedOut) {
				console.error('Logged out; delete the session file and pair again')
				process.exit(1)
			}
			await auth.close()
			start()
		}
	})
}
await start()
