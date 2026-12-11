// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// startPairing: pairing by code and by QR on a fake socket, the restart after pairing (own reconnect
// and factory), timeout, abort, already paired, invalid input, conflicts and listener cleanup.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { isPairingActive, normalizePhoneNumber, startPairing } from '../src/Utils/pairing.js'
import * as Utils from '../src/Utils/index.js'
import { Rift } from '../src/Rift/index.js'

const ok = (label) => console.log(`ok ${label}`)
const tick = () => new Promise((resolve) => setImmediate(resolve))
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await tick() }
const NUMBER = '212600000001'
const ME = { id: `${NUMBER}:5@s.whatsapp.net`, lid: '99887766554433:5@lid' }

/**
 * A socket that behaves like makeWASocket for pairing: `autoConnect: false` sockets reconnect after a
 * close the policy allows (status 'reconnecting'), `autoConnect: true` ones are destroyed.
 */
const makeFakeSocket = ({ autoConnect = false, creds = {}, status = 'connecting', failCode } = {}) => {
	const ev = new EventEmitter()
	ev.off = ev.removeListener
	const sock = {
		ev,
		authState: { creds: { registered: false, ...creds } },
		status,
		calls: { pairing: [], connect: 0, disconnect: 0, end: 0 },
		getStatus: () => sock.status,
		connect: async () => { sock.calls.connect += 1; sock.status = 'connecting' },
		disconnect: async () => { sock.calls.disconnect += 1; sock.status = 'closed' },
		end: async () => { sock.calls.end += 1; sock.status = 'destroyed' },
		requestPairingCode: async (phoneNumber, custom) => {
			sock.calls.pairing.push([phoneNumber, custom])
			if (failCode) throw new Rift(failCode, 'refused', { operation: 'requestPairingCode' })
			sock.authState.creds.me = { id: `${phoneNumber}@s.whatsapp.net`, name: '~' }
			sock.authState.creds.pairingCode = custom ?? 'ABCD1234'
			return sock.authState.creds.pairingCode
		},
		qr: (value = 'QR-1') => ev.emit('connection.update', { qr: value }),
		pairSuccess: () => {
			Object.assign(sock.authState.creds, { me: ME, account: { details: 'x' } })
			ev.emit('connection.update', { isNewLogin: true, qr: undefined })
		},
		close: (error, { reconnect = !autoConnect } = {}) => {
			sock.status = autoConnect ? 'destroyed' : 'closed'
			ev.emit('connection.update', { connection: 'close', lastDisconnect: { error, date: new Date() } })
			if (reconnect && !autoConnect) sock.status = 'reconnecting'
		},
		open: () => { sock.status = 'open'; ev.emit('connection.update', { connection: 'open' }) },
		listeners: () => ev.listenerCount('connection.update')
	}
	return sock
}
const restart = () => new Rift('RESTART_REQUIRED', 'restart required', { operation: 'connect' })
const rejects = async (promise, code, field) => {
	const error = await promise.then(() => assert.fail(`expected ${code}`), (err) => err)
	assert.ok(error instanceof Rift, `a Rift, got ${error}`)
	assert.equal(error.code, code, error.message)
	assert.equal(error.operation, 'startPairing')
	if (field) assert.equal(error.field, field)
	return error
}

// 1 exports
{
	for (const name of ['startPairing', 'isPairingActive', 'normalizePhoneNumber']) assert.equal(typeof Utils[name], 'function', name)
	assert.equal(normalizePhoneNumber('+212 600-000.001'), NUMBER)
	assert.equal(normalizePhoneNumber('(212) 600 000 001'), NUMBER)
	for (const bad of ['0600000000', '123', '1234567890123456', 'abc', '', 212600000001, null]) assert.equal(normalizePhoneNumber(bad), undefined, String(bad))
	ok('exports and normalizePhoneNumber (E.164 digits)')
}

// 2 success by pairing code, through the restart a socket with autoConnect: false follows itself
{
	const sock = makeFakeSocket()
	const codes = []
	const pairing = startPairing(sock, { phoneNumber: '+212 600 000 001', onCode: (code, info) => codes.push([code, info.phoneNumber]) })
	assert.equal(isPairingActive(sock), true)
	assert.equal(isPairingActive('+212600000001'), true)
	sock.qr('QR-1')
	await settle()
	sock.qr('QR-2')
	await settle()
	assert.deepEqual(sock.calls.pairing, [[NUMBER, undefined]], 'one code per connection, not one per QR')
	assert.deepEqual(codes, [['ABCD1234', NUMBER]])
	sock.pairSuccess()
	sock.close(restart())
	await settle()
	sock.open()
	const result = await pairing
	assert.deepEqual({ ...result, socket: undefined }, { method: 'code', jid: `${NUMBER}@s.whatsapp.net`, lid: '99887766554433@lid', code: 'ABCD1234', open: true, restarts: 1, socket: undefined })
	assert.equal(result.socket, sock)
	assert.equal(sock.listeners(), 0, 'listener removed')
	assert.equal(isPairingActive(sock), false)
	assert.equal(isPairingActive(NUMBER), false)
	assert.equal(sock.calls.disconnect + sock.calls.end, 0, 'a paired socket stays connected')
	ok('pairing code: one request per connection, onCode once, resolves on open, lock and listener released')
}

// 3 custom code, idle socket is connected, the code is reused after a reconnect
{
	const sock = makeFakeSocket({ status: 'idle' })
	const codes = []
	const pairing = startPairing(sock, { method: 'code', phoneNumber: NUMBER, customCode: 'NEO12345', onCode: (code) => codes.push(code) })
	await settle()
	assert.equal(sock.calls.connect, 1, 'an idle socket is connected')
	sock.qr()
	await settle()
	sock.close(new Rift('CONNECTION_LOST', 'lost', { operation: 'connect' }))
	await settle()
	sock.qr()
	await settle()
	assert.deepEqual(sock.calls.pairing, [[NUMBER, 'NEO12345'], [NUMBER, 'NEO12345']])
	assert.deepEqual(codes, ['NEO12345'], 'onCode only for a new code')
	sock.pairSuccess()
	sock.open()
	const result = await pairing
	assert.equal(result.code, 'NEO12345')
	assert.equal(result.restarts, 1)
	ok('custom code: kept across a reconnect, idle socket connected')
}

// 4 success by QR
{
	const sock = makeFakeSocket()
	const qrs = []
	const pairing = startPairing(sock, { onQr: (qr, info) => qrs.push([qr, info.count]) })
	sock.qr('QR-A')
	sock.qr('QR-B')
	await settle()
	assert.deepEqual(qrs, [['QR-A', 1], ['QR-B', 2]])
	assert.equal(sock.calls.pairing.length, 0, 'no pairing code in QR mode')
	sock.pairSuccess()
	sock.close(restart())
	await settle()
	sock.open()
	const result = await pairing
	assert.equal(result.method, 'qr')
	assert.equal(result.code, undefined)
	assert.equal(result.jid, `${NUMBER}@s.whatsapp.net`)
	assert.equal(sock.listeners(), 0)
	ok('QR: every code to onQr, resolves on open')
}

// 5 autoConnect: true, no factory: paired, socket destroyed by the restart -> open: false
{
	const sock = makeFakeSocket({ autoConnect: true })
	const pairing = startPairing(sock, { method: 'qr' })
	sock.qr()
	sock.pairSuccess()
	sock.close(restart())
	const result = await pairing
	assert.equal(result.open, false)
	assert.equal(result.jid, `${NUMBER}@s.whatsapp.net`)
	ok('autoConnect: true without a factory resolves open: false after pairing')
}

// 6 factory: a destroyed socket is replaced after the restart
{
	const creds = { registered: false }
	const made = []
	const factory = async () => {
		const sock = makeFakeSocket({ autoConnect: true })
		sock.authState.creds = creds
		made.push(sock)
		return sock
	}
	const pairing = startPairing(factory, { phoneNumber: NUMBER })
	await settle()
	made[0].qr()
	await settle()
	made[0].pairSuccess()
	made[0].close(restart())
	await settle()
	assert.equal(made.length, 2, 'factory called again')
	assert.equal(made[0].listeners(), 0, 'old socket released')
	made[1].open()
	const result = await pairing
	assert.equal(result.socket, made[1])
	assert.equal(result.open, true)
	assert.equal(made[1].listeners(), 0)
	ok('factory: a new socket after the restart, the old one released')
}

// 7 timeout
{
	const sock = makeFakeSocket()
	const pairing = startPairing(sock, { phoneNumber: NUMBER, timeoutMs: 1000 })
	sock.qr()
	await settle()
	const error = await rejects(pairing, 'TIMED_OUT')
	assert.equal(error.data.timeoutMs, 1000)
	assert.equal(sock.listeners(), 0)
	assert.equal(sock.calls.disconnect, 1, 'socket disconnected on failure')
	assert.equal(sock.authState.creds.me, undefined, 'creds.me written by requestPairingCode is undone')
	assert.equal(sock.authState.creds.pairingCode, undefined)
	assert.equal(isPairingActive(NUMBER), false)
	ok('timeout: TIMED_OUT, socket disconnected, creds restored, lock released')
}

// 8 abort, before and during; closeOnFailure: false keeps the socket
{
	const before = new AbortController()
	before.abort(new Error('nope'))
	await rejects(startPairing(makeFakeSocket(), { signal: before.signal }), 'CANCELLED')

	const controller = new AbortController()
	const sock = makeFakeSocket()
	const pairing = startPairing(sock, { method: 'qr', signal: controller.signal, closeOnFailure: false })
	sock.qr()
	controller.abort()
	await rejects(pairing, 'CANCELLED')
	assert.equal(sock.listeners(), 0)
	assert.equal(sock.calls.disconnect + sock.calls.end, 0, 'closeOnFailure: false leaves the socket alone')
	assert.equal(isPairingActive(sock), false)
	ok('abort: CANCELLED before and during, cleanup done')
}

// 9 already paired, and requestPairingCode refusing
{
	await rejects(startPairing(makeFakeSocket({ creds: { registered: true } }), { phoneNumber: NUMBER }), 'ALREADY_PAIRED')
	await rejects(startPairing(makeFakeSocket({ creds: { account: { details: 'x' }, me: ME } }), { method: 'qr' }), 'ALREADY_PAIRED')
	const made = makeFakeSocket({ creds: { registered: true } })
	await rejects(startPairing(async () => made, { method: 'qr' }), 'ALREADY_PAIRED')
	assert.equal(made.calls.end, 1, 'a factory socket is ended')
	const sock = makeFakeSocket({ failCode: 'ALREADY_PAIRED' })
	const pairing = startPairing(sock, { phoneNumber: NUMBER })
	sock.qr()
	await rejects(pairing, 'ALREADY_PAIRED')
	const broken = makeFakeSocket({ failCode: 'SERVER_ERROR' })
	const failing = startPairing(broken, { phoneNumber: NUMBER })
	broken.qr()
	const error = await rejects(failing, 'PAIRING_FAILED')
	assert.equal(error.cause.code, 'SERVER_ERROR')
	ok('already paired: registered, QR-paired, factory socket; requestPairingCode errors kept or wrapped')
}

// 10 invalid arguments
{
	const sock = makeFakeSocket()
	const cases = [
		[[null], 'socket'],
		[[{ ev: {} }], 'socket'],
		[[sock, 'x'], 'options'],
		[[sock, { method: 'sms' }], 'method'],
		[[sock, { method: 'code' }], 'phoneNumber'],
		[[sock, { phoneNumber: '0600000000' }], 'phoneNumber'],
		[[sock, { phoneNumber: '12' }], 'phoneNumber'],
		[[sock, { phoneNumber: NUMBER, customCode: 'short' }], 'customCode'],
		[[sock, { phoneNumber: NUMBER, customCode: 'ABCD-123' }], 'customCode'],
		[[sock, { method: 'qr', customCode: 'ABCD1234' }], 'customCode'],
		[[sock, { method: 'qr', timeoutMs: 10 }], 'timeoutMs'],
		[[sock, { method: 'qr', timeoutMs: 2 ** 31 }], 'timeoutMs'],
		[[sock, { method: 'qr', timeoutMs: 1.5e3 + 0.5 }], 'timeoutMs'],
		[[sock, { method: 'qr', maxRestarts: -1 }], 'maxRestarts'],
		[[sock, { method: 'qr', signal: {} }], 'signal'],
		[[sock, { method: 'qr', onQr: 'x' }], 'onQr'],
		[[sock, { phoneNumber: NUMBER, onCode: 1 }], 'onCode'],
		[[sock, { method: 'qr', closeOnFailure: 'yes' }], 'closeOnFailure'],
		[[sock, { method: 'qr', logger: 'x' }], 'logger']
	]
	for (const [args, field] of cases) await rejects(startPairing(...args), 'INVALID_ARGUMENT', field)
	await rejects(startPairing(async () => ({}), { method: 'qr' }), 'INVALID_ARGUMENT', 'socket')
	await rejects(startPairing(async () => { throw new Error('boom') }, { method: 'qr' }), 'PAIRING_FAILED')
	assert.equal(sock.listeners(), 0, 'nothing attached by a rejected call')
	assert.equal(isPairingActive(sock), false)
	ok(`invalid input: ${cases.length + 2} cases, each names its field`)
}

// 11 one pairing per socket and per number
{
	const sock = makeFakeSocket()
	const first = startPairing(sock, { phoneNumber: NUMBER })
	await rejects(startPairing(sock, { method: 'qr' }), 'CONFLICT')
	await rejects(startPairing(makeFakeSocket(), { phoneNumber: `+${NUMBER}` }), 'CONFLICT')
	assert.equal(sock.listeners(), 1, 'the conflicting call attached nothing')
	sock.qr()
	sock.pairSuccess()
	sock.open()
	await first
	ok('conflict: one pairing per socket and per number')
}

// 12 close with no reconnect, expired QR codes, too many restarts, throwing callback
{
	const expired = makeFakeSocket()
	const a = startPairing(expired, { method: 'qr' })
	expired.qr()
	expired.close(new Rift('QR_EXPIRED', 'QR refs attempts ended', { operation: 'connect' }), { reconnect: false })
	const qrError = await rejects(a, 'QR_EXPIRED')
	assert.equal(qrError.cause.code, 'QR_EXPIRED')

	const loggedOut = makeFakeSocket()
	const b = startPairing(loggedOut, { phoneNumber: NUMBER })
	loggedOut.qr()
	await settle()
	loggedOut.close(new Rift('LOGGED_OUT', 'logged out', { operation: 'connect' }), { reconnect: false })
	const outError = await rejects(b, 'PAIRING_FAILED')
	assert.equal(outError.data.reason, 'LOGGED_OUT')
	assert.equal(loggedOut.authState.creds.me, undefined)

	const flaky = makeFakeSocket()
	const c = startPairing(flaky, { method: 'qr', maxRestarts: 1 })
	flaky.close(new Rift('CONNECTION_LOST', 'lost', { operation: 'connect' }))
	await settle()
	flaky.close(new Rift('CONNECTION_LOST', 'lost', { operation: 'connect' }))
	const flakyError = await rejects(c, 'PAIRING_FAILED')
	assert.equal(flakyError.data.restarts, 2)

	const throwing = makeFakeSocket()
	const d = startPairing(throwing, { method: 'qr', onQr: () => { throw new Error('render failed') } })
	throwing.qr()
	const cbError = await rejects(d, 'PAIRING_FAILED')
	assert.equal(cbError.cause.message, 'render failed')
	for (const s of [expired, loggedOut, flaky, throwing]) assert.equal(s.listeners(), 0)
	ok('failures: QR_EXPIRED, close without reconnect, restart budget, throwing callback; all cleaned up')
}

// 13 no timers or listeners left behind after many runs
{
	for (let i = 0; i < 50; i++) {
		const controller = new AbortController()
		const sock = makeFakeSocket()
		const run = startPairing(sock, { method: 'qr', signal: controller.signal, timeoutMs: 60_000 })
		controller.abort()
		await run.catch(() => undefined)
		assert.equal(sock.listeners(), 0)
	}
	ok('50 aborted runs leave no listener; the 60 s timers are cleared (the test exits at once)')
}

// 14 checks around the factory: abort while it runs, a number locked meanwhile, refused sockets ended, a
// destroyed socket refused, a Rift from the factory reported as PAIRING_FAILED
{
	const controller = new AbortController()
	let release
	const slow = makeFakeSocket({ autoConnect: true })
	const pending = startPairing(() => new Promise((resolve) => { release = () => resolve(slow) }), { phoneNumber: NUMBER, signal: controller.signal })
	await settle()
	assert.equal(isPairingActive(NUMBER), true, 'the number is held while the factory runs')
	await rejects(startPairing(async () => makeFakeSocket(), { phoneNumber: NUMBER }), 'CONFLICT')
	controller.abort()
	release()
	await rejects(pending, 'CANCELLED')
	assert.equal(slow.calls.end, 1, 'the socket made after the abort is ended')
	assert.equal(slow.listeners(), 0)
	assert.equal(isPairingActive(NUMBER), false)

	const busy = makeFakeSocket()
	const first = startPairing(busy, { method: 'qr' })
	await rejects(startPairing(async () => busy, { method: 'qr' }), 'CONFLICT')
	assert.equal(busy.calls.end, 0, 'a factory socket another pairing holds is left to it')
	assert.equal(busy.listeners(), 1)
	busy.pairSuccess()
	busy.open()
	await first

	const dead = makeFakeSocket({ status: 'destroyed' })
	await rejects(startPairing(dead, { method: 'qr', timeoutMs: 60_000 }), 'SOCKET_DESTROYED')
	assert.equal(dead.listeners(), 0)
	assert.equal(isPairingActive(dead), false)

	const factoryError = await rejects(startPairing(async () => { throw new Rift('INVALID_ARGUMENT', 'bad config', { operation: 'makeWASocket', field: 'auth' }) }, { method: 'qr' }), 'PAIRING_FAILED')
	assert.equal(factoryError.cause.code, 'INVALID_ARGUMENT')
	ok('factory: abort while it runs, number held, a busy socket left alone, destroyed socket refused, its errors wrapped')
}

// 15 a code request cut by its connection closing does not end the pairing; the next QR asks again
{
	const sock = makeFakeSocket()
	let calls = 0
	const real = sock.requestPairingCode
	sock.requestPairingCode = async (...args) => {
		calls += 1
		if (calls === 1) {
			sock.status = 'closing'
			throw new Rift('CONNECTION_CLOSED', 'Connection Closed', { operation: 'sendRawMessage' })
		}
		return real(...args)
	}
	const codes = []
	const pairing = startPairing(sock, { phoneNumber: NUMBER, onCode: (code) => codes.push(code) })
	sock.qr()
	await settle()
	sock.close(new Rift('CONNECTION_CLOSED', 'Connection Terminated', { operation: 'connect' }))
	await settle()
	sock.status = 'connecting'
	sock.qr()
	await settle()
	assert.equal(calls, 2, 'asked again on the next connection')
	assert.deepEqual(codes, ['ABCD1234'])
	sock.pairSuccess()
	sock.open()
	const result = await pairing
	assert.equal(result.code, 'ABCD1234')
	ok('a code request ended by its connection closing is retried after the reconnect')
}

console.log('ALL PASS start-pairing')
