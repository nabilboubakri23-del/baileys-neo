// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Rift, the library's error system: one catalog of codes, retry advice that matches the
// reconnect policy, the account and session it happened to, plain JSON, colored terminal output,
// and Rift.from for anything thrown from outside.
import assert from 'node:assert/strict'
import { inspect } from 'node:util'
import { DisconnectReason, jidNormalizedUser, Rift, RIFT_CATEGORY_COLORS, RIFT_CODES } from '../src/index.js'
import { formatRift } from '../src/Rift/format.js'
import { defaultReconnectPolicy } from '../src/Utils/reconnect.js'
import { createMockServer, ME } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const ANSI = /\u001b\[[\d;]*m/g
/** An error shaped like @hapi/boom's, as a plugin or older code might throw. */
const boomLike = (message, statusCode, data) => Object.assign(new Error(message), { isBoom: true, output: { statusCode, payload: {}, headers: {} }, data })

// 1 the catalog: every code is upper snake case with a status, a category, a message and a hint
{
	for (const [code, entry] of Object.entries(RIFT_CODES)) {
		assert.match(code, /^[A-Z][A-Z0-9_]+$/, code)
		assert.ok(Number.isInteger(entry.statusCode) && entry.statusCode >= 400, `${code} status`)
		assert.ok(Object.hasOwn(RIFT_CATEGORY_COLORS, entry.category), `${code} category has a color`)
		assert.equal(typeof entry.retryable, 'boolean', `${code} retryable`)
		assert.ok(entry.message && entry.hint, `${code} message and hint`)
		assert.ok(Object.isFrozen(entry), `${code} frozen`)
	}
	assert.ok(Object.isFrozen(RIFT_CODES) && Object.isFrozen(RIFT_CATEGORY_COLORS))
	assert.equal(Rift.CODES, RIFT_CODES)
	ok(`catalog: ${Object.keys(RIFT_CODES).length} codes, each with status, category, retry flag and hint`)
}

// 2 construction: code first, then an optional message and options
{
	const byCode = new Rift('LOGGED_OUT', { jid: ME, sessionId: 'bot-1' })
	assert.equal(byCode.code, 'LOGGED_OUT')
	assert.equal(byCode.message, 'Logged out of WhatsApp')
	assert.equal(byCode.statusCode, 401)
	assert.equal(byCode.retryable, false)
	assert.equal(byCode.disconnectReason, 'loggedOut')
	assert.equal(byCode.category, 'auth')
	assert.equal(byCode.jid, ME)
	assert.equal(byCode.sessionId, 'bot-1')
	assert.equal(byCode.isOperational, true)
	assert.equal(byCode.name, 'Rift')
	assert.ok(byCode instanceof Error && Rift.isRift(byCode))

	const withMessage = new Rift('INVALID_ARGUMENT', 'poll: "values" must be an array', { data: { field: 'values' } })
	assert.equal(withMessage.message, 'poll: "values" must be an array')
	assert.equal(withMessage.statusCode, 400)
	assert.equal(withMessage.category, 'validation')
	assert.deepEqual(withMessage.data, { field: 'values' })

	const tuned = new Rift('SESSION_CLOSED', 'closed by the phone', { retryable: true, retryAfter: 5000, statusCode: 499 })
	assert.deepEqual([tuned.retryable, tuned.retryAfter, tuned.statusCode], [true, 5000, 499])
	assert.equal(new Rift('RESTART_REQUIRED').retryAfter, 0)
	const own = new Rift('MY_APP_LIMIT', 'daily quota reached', { statusCode: 429, retryable: true })
	assert.deepEqual([own.code, own.statusCode, own.category, own.retryable], ['MY_APP_LIMIT', 429, 'operation', true])
	assert.equal(new Rift('plain words').code, 'UNKNOWN', 'not a code: kept as the message')
	assert.equal(new Rift('plain words').message, 'plain words')
	assert.equal(new Rift().code, 'UNKNOWN')
	assert.equal(new Rift('INTERNAL').isOperational, false)
	assert.equal(new Rift('INVALID_ARGUMENT', { statusCode: 12 }).statusCode, 400, 'an invalid status is ignored')
	ok('construction: code, message and options; catalog defaults; own codes; overrides')
}

// 3 no Boom left: a Rift is its own error
{
	const error = new Rift('CONNECTION_CLOSED')
	for (const field of ['isBoom', 'output', 'reformat', 'typeof', 'isServer']) assert.equal(error[field], undefined, field)
	assert.deepEqual(Object.keys(error), ['code', 'statusCode', 'category', 'retryable', 'retryAfter', 'hint', 'jid', 'sessionId', 'disconnectReason', 'data', 'isOperational', 'timestamp'])
	ok('no Boom: no isBoom, output, reformat, typeof or isServer')
}

// 4 plain output: toString, toJSON and is()
{
	const cause = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
	const error = new Rift('CONNECTION_LOST', { jid: ME, sessionId: 'bot-2', cause, data: { attempt: 3 } })
	assert.equal(String(error), `Rift [CONNECTION_LOST 408] Connection lost (jid=${ME}, session=bot-2, reason=connectionLost, retryable=true)`)
	const json = JSON.parse(JSON.stringify(error))
	assert.equal(json.code, 'CONNECTION_LOST')
	assert.equal(json.retryable, true)
	assert.equal(json.sessionId, 'bot-2')
	assert.deepEqual(json.data, { attempt: 3 })
	assert.deepEqual(json.cause, { name: 'Error', message: 'socket hang up', code: 'ECONNRESET' })
	assert.equal(json.stack, undefined, 'no stack unless asked')
	assert.ok(error.toJSON({ stack: true }).stack.startsWith('Rift: Connection lost'))
	assert.equal(new Rift('INTERNAL', { cause: new Rift('TIMED_OUT') }).toJSON().cause.code, 'TIMED_OUT', 'a Rift cause keeps its fields')
	assert.ok(error.is('LOGGED_OUT', 'CONNECTION_LOST') && !error.is('LOGGED_OUT'))
	ok('plain output: one-line toString, JSON with the cause summarized, is() over codes')
}

// 5 terminal output: a colored block, the same text without colors
{
	const error = new Rift('LOGGED_OUT', 'Stream Errored (conflict)', { jid: ME, sessionId: 'bot-1', data: { tag: 'conflict', buffer: Buffer.alloc(4) } })
	const plain = error.format({ colors: false })
	assert.deepEqual(plain.split('\n'), [
		'✖ Rift LOGGED_OUT · 401 · auth',
		'  Stream Errored (conflict)',
		`  jid      ${ME}`,
		'  session  bot-1',
		'  reason   loggedOut',
		'  retry    no · delete the auth state and pair again',
		'  data     {"tag":"conflict","buffer":"<Buffer 4 bytes>"}'
	])
	const colored = error.format({ colors: true })
	assert.notEqual(colored, plain)
	assert.equal(colored.replace(ANSI, ''), plain, 'colors only add escape codes')
	assert.ok(colored.includes('\u001b[1;31mLOGGED_OUT'), 'auth codes are red')
	assert.ok(colored.includes('\u001b[1;31mno'), 'no retry in red')
	assert.ok(new Rift('TIMED_OUT').format({ colors: true }).includes('\u001b[1;32myes'), 'retry in green')
	assert.ok(new Rift('RESTART_REQUIRED').format({ colors: false }).includes('yes, now') && new Rift('RATE_LIMITED').format({ colors: false }).includes('yes, after 60000 ms'))
	assert.ok(error.format({ colors: false, stack: true }).split('\n').length > 7, 'stack frames on request')

	const inspected = inspect(error, { colors: false })
	assert.ok(inspected.startsWith('✖ Rift LOGGED_OUT · 401 · auth') && inspected.includes('\n  at '), 'console.log shows the block and the stack')
	assert.ok(inspect(error, { colors: true }).includes('\u001b['), 'console.log colors in a terminal')

	const circular = { name: 'loop' }
	circular.self = circular
	assert.ok(formatRift(new Rift('INTERNAL', { data: circular, cause: 'text cause' }), { colors: false }).includes('data     [Object]'), 'a circular value is named, not thrown')
	assert.ok(formatRift(new Rift('INTERNAL', { data: 'x'.repeat(500) }), { colors: false }).includes('...'), 'long data is cut')
	assert.equal(typeof Rift.supportsColor(), 'boolean')
	ok('terminal output: colored by category and retry advice, plain text identical, console.log shows it')
}

// 6 Rift.from reads anything that was thrown
{
	const rift = new Rift('FORBIDDEN')
	assert.equal(Rift.from(rift), rift, 'a Rift is returned as it is')
	assert.equal(Rift.from(rift, { jid: ME }).jid, ME, 'context is added')

	const boom = boomLike('Stream Errored (conflict)', 440, { tag: 'conflict' })
	const fromBoom = Rift.from(boom, { sessionId: 7 })
	assert.deepEqual([fromBoom.code, fromBoom.statusCode, fromBoom.message], ['CONNECTION_REPLACED', 440, 'Stream Errored (conflict)'])
	assert.deepEqual(fromBoom.data, { tag: 'conflict' })
	assert.equal(fromBoom.cause, boom)
	assert.equal(fromBoom.sessionId, '7')
	assert.equal(Rift.from(Object.assign(new Error('nope'), { status: 404 })).code, 'NOT_FOUND', 'fetch-style status')
	assert.equal(Rift.from(Object.assign(new Error('x'), { code: 'MEDIA_TOO_LARGE' })).code, 'MEDIA_TOO_LARGE', 'a catalog code is kept')

	const network = Rift.from(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }))
	assert.deepEqual([network.code, network.retryable], ['CONNECTION_LOST', true])
	assert.deepEqual(network.data, { errno: 'ETIMEDOUT' })

	const bug = Rift.from(new TypeError('x is not a function'))
	assert.deepEqual([bug.code, bug.isOperational], ['INTERNAL', false])
	assert.ok(bug.stack.startsWith('Rift: x is not a function'), 'the original stack is kept')

	assert.equal(Rift.from('plain text').message, 'plain text')
	assert.equal(Rift.from(null).code, 'UNKNOWN')
	assert.deepEqual(Rift.from({ weird: true }).data, { weird: true })
	assert.equal(Rift.from(boomLike('x', 500), { disconnect: true }).code, 'BAD_SESSION', 'a 500 that ends a connection is a bad session')
	ok('Rift.from: keeps a Rift; reads Boom-shaped, fetch-style, network and coded errors, bugs, strings and nothing')
}

// 7 Rift.disconnect and retry advice agree with the reconnect policy for every DisconnectReason
{
	for (const [name, statusCode] of Object.entries(DisconnectReason).filter(([, value]) => typeof value === 'number')) {
		const policy = defaultReconnectPolicy({ statusCode, initiatedBy: 'server', attempt: 1, isLoggedIn: true })
		const error = Rift.disconnect(statusCode, name)
		assert.equal(error.statusCode, statusCode)
		assert.equal(error.retryable, policy !== false, `${name} (${statusCode}) retryable`)
		assert.equal(Rift.shouldReconnect(error), policy !== false, `${name} shouldReconnect`)
		assert.equal(Rift.shouldReconnect(boomLike(name, statusCode)), policy !== false, `${name} shouldReconnect on a foreign error`)
		assert.ok(error.disconnectReason, `${name} has a disconnect reason`)
	}
	assert.deepEqual([Rift.disconnect(999).code, Rift.disconnect('abc').code], ['CONNECTION_FAILED', 'BAD_SESSION'])
	assert.equal(Rift.shouldReconnect(undefined), true)
	ok('Rift.disconnect: the precise code per status; retry advice matches the reconnect policy')
}

// 8 library errors carry precise codes
{
	const { makeStickerPack, decodeBinaryNode } = await import('../src/index.js')
	await assert.rejects(async () => makeStickerPack({ stickers: [] }), (error) => error instanceof Rift && error.code === 'INVALID_ARGUMENT')
	await assert.rejects(async () => decodeBinaryNode(Buffer.from([248])), (error) => error instanceof Rift && error.code === 'BINARY_DECODE_FAILED')
	const { AuthFileCorruptError } = await import('../src/index.js')
	const corrupt = new AuthFileCorruptError('/tmp/creds.json', new SyntaxError('bad json'))
	assert.deepEqual([corrupt.name, corrupt.code, corrupt.category, corrupt.data.path], ['AuthFileCorruptError', 'AUTH_STATE_CORRUPT', 'session', '/tmp/creds.json'])
	ok('library errors: INVALID_ARGUMENT, BINARY_DECODE_FAILED, AUTH_STATE_CORRUPT ...')
}

// 9 a real socket: lastDisconnect.error is a Rift naming the account, the session and the reason
{
	const server = createMockServer({ config: { sessionId: 'bot-7' } })
	const { sock } = server
	const closed = new Promise((resolve) => sock.ev.on('connection.update', (update) => {
		if (update.connection === 'close') resolve(update.lastDisconnect)
	}))
	sock.ws.connect = () => {}
	sock.ws.close = async () => {}
	const connecting = sock.connect().catch((error) => error)
	sock.ws.emit('CB:stream:error', { tag: 'stream:error', attrs: { code: '401' }, content: [{ tag: 'conflict', attrs: { type: 'device_removed' } }] })
	const { error } = await closed
	assert.equal(await connecting, error, 'connect() rejects with the same Rift')
	assert.ok(error instanceof Rift)
	assert.equal(error.code, 'LOGGED_OUT')
	assert.equal(error.statusCode, DisconnectReason.loggedOut)
	assert.equal(error.jid, jidNormalizedUser(ME), 'the account, without the device')
	assert.equal(error.sessionId, 'bot-7')
	assert.equal(error.disconnectReason, 'loggedOut')
	assert.equal(error.retryable, false)
	assert.match(String(error), /^Rift \[LOGGED_OUT 401\] Stream Errored \(conflict\) \(jid=.+, session=bot-7, reason=loggedOut, retryable=false\)$/)
	await server.close()
	ok('socket: lastDisconnect.error is a Rift with code, jid, sessionId and disconnectReason')
}

console.log('ALL PASS rift')
process.exit(0)
