// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Rift, the library's error: a stable code from one catalog, retry advice that matches the
// reconnect policy, the account and session it happened to, readable output, and Boom
// compatibility for code written against earlier releases.
import assert from 'node:assert/strict'
import * as BoomModule from '@hapi/boom'
import { DisconnectReason, jidNormalizedUser, Rift, RIFT_CODES } from '../src/index.js'
import { defaultReconnectPolicy } from '../src/Utils/reconnect.js'
import { createMockServer, ME } from './helpers/mock-server.mjs'

const { Boom, isBoom } = BoomModule
const ok = (label) => console.log(`ok ${label}`)

// 1 the catalog: every code is upper snake case with a status, a category, a message and a hint
{
	const categories = new Set(['connection', 'auth', 'session', 'message', 'media', 'protocol', 'validation', 'rate-limit', 'internal'])
	for (const [code, entry] of Object.entries(RIFT_CODES)) {
		assert.match(code, /^[A-Z][A-Z0-9_]+$/, code)
		assert.ok(Number.isInteger(entry.statusCode) && entry.statusCode >= 400, `${code} status`)
		assert.ok(categories.has(entry.category), `${code} category`)
		assert.equal(typeof entry.retryable, 'boolean', `${code} retryable`)
		assert.ok(entry.message && entry.hint, `${code} message and hint`)
		assert.ok(Object.isFrozen(entry), `${code} frozen`)
	}
	assert.ok(Object.isFrozen(RIFT_CODES))
	assert.equal(Rift.CODES, RIFT_CODES)
	ok(`catalog: ${Object.keys(RIFT_CODES).length} codes, each with status, category, retry flag and hint`)
}

// 2 the two ways to make one: by code, or Boom-style by message and status code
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

	const byStatus = new Rift('poll: "values" must be an array', { statusCode: 400, data: { field: 'values' } })
	assert.equal(byStatus.code, 'BAD_REQUEST')
	assert.equal(byStatus.message, 'poll: "values" must be an array')
	assert.deepEqual(byStatus.data, { field: 'values' })
	assert.equal(byStatus.category, 'validation')

	const custom = new Rift('SESSION_CLOSED', { message: 'closed by the phone', retryable: true, retryAfter: 5000 })
	assert.equal(custom.message, 'closed by the phone')
	assert.equal(custom.retryable, true)
	assert.equal(custom.retryAfter, 5000)
	assert.equal(new Rift('RESTART_REQUIRED').retryAfter, 0)
	assert.equal(new Rift('Unknown', { code: 'MY_APP_CODE', statusCode: 418 }).code, 'MY_APP_CODE')
	assert.equal(new Rift().code, 'INTERNAL')
	assert.equal(new Rift('INTERNAL').isOperational, false)
	ok('construction: by catalog code, Boom-style by status code, overrides and custom codes')
}

// 3 Boom compatibility without Boom's HTTP leftovers
{
	const error = new Rift('Connection Closed', { statusCode: DisconnectReason.connectionClosed })
	assert.ok(error instanceof Boom, 'instanceof Boom')
	assert.ok(isBoom(error) && isBoom(error, 428), 'Boom.isBoom with its status code')
	assert.equal(error.isBoom, true)
	assert.deepEqual(error.output, { statusCode: 428, headers: {}, payload: { statusCode: 428, error: 'CONNECTION_CLOSED', code: 'CONNECTION_CLOSED', message: 'Connection Closed', retryable: true, field: undefined, operation: undefined } })
	assert.deepEqual(error.output, error.toResponse(), 'output and toResponse share one response shape')
	assert.equal(error.output.headers.constructor, Object, 'headers are an object for response adapters')
	assert.equal(error.reformat, undefined, 'no reformat')
	assert.equal(error.typeof, undefined, 'no typeof')
	assert.equal(error.isServer, false)
	assert.equal(new Rift('BAD_GATEWAY').isServer, true)
	assert.ok(Object.keys(error).includes('isBoom'), 'isBoom is a plain instance property')
	assert.equal(Rift.isBoomError(error), true)
	assert.equal(Rift.isBoomError(new Error('foreign')), false)
	ok('Boom compatibility: instanceof, isBoom, output.statusCode and payload; no reformat or typeof')
}

// 4 readable output: toString, toJSON and is()
{
	const cause = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
	const error = new Rift('CONNECTION_LOST', { jid: ME, sessionId: 'bot-2', cause, data: { attempt: 3 } })
	assert.equal(String(error), `Rift [CONNECTION_LOST 408] Connection lost (jid=${ME}, session=bot-2, reason=connectionLost, retryable=true)`)
	const json = JSON.parse(JSON.stringify(error))
	assert.equal(json.code, 'CONNECTION_LOST')
	assert.equal(json.statusCode, 408)
	assert.equal(json.retryable, true)
	assert.equal(json.jid, ME)
	assert.equal(json.sessionId, 'bot-2')
	assert.deepEqual(json.data, { attempt: 3 })
	assert.deepEqual(json.cause, { name: 'Error', message: 'socket hang up', code: 'ECONNRESET' })
	assert.equal(json.stack, undefined, 'no stack unless asked')
	assert.ok(error.toJSON({ stack: true }).stack.startsWith('Rift: Connection lost'))
	assert.equal(error.cause, cause)
	assert.ok(error.is('LOGGED_OUT', 'CONNECTION_LOST') && !error.is('LOGGED_OUT'))
	ok('output: one-line toString, plain toJSON with the cause summarized, is() over codes')
}

// 5 Rift.from reads anything that was thrown
{
	const rift = new Rift('FORBIDDEN')
	assert.equal(Rift.from(rift), rift, 'a Rift is returned as it is')
	assert.equal(Rift.from(rift, { jid: ME }).jid, ME, 'context is added')

	const boom = new Boom('Stream Errored (conflict)', { statusCode: 440, data: { tag: 'conflict' } })
	const fromBoom = Rift.from(boom, { sessionId: 7 })
	assert.equal(fromBoom.code, 'CONNECTION_REPLACED')
	assert.equal(fromBoom.message, 'Stream Errored (conflict)')
	assert.deepEqual(fromBoom.data, { tag: 'conflict' })
	assert.equal(fromBoom.cause, boom)
	assert.equal(fromBoom.sessionId, '7')

	const network = Rift.from(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }))
	assert.equal(network.code, 'CONNECTION_LOST')
	assert.equal(network.retryable, true)
	assert.deepEqual(network.data, { errno: 'ETIMEDOUT' })

	const bug = Rift.from(new TypeError('x is not a function'))
	assert.equal(bug.code, 'INTERNAL')
	assert.equal(bug.isOperational, false)

	assert.equal(Rift.from('plain text').code, 'UNKNOWN')
	assert.equal(Rift.from(null).code, 'UNKNOWN')
	assert.deepEqual(Rift.from({ weird: true }).data, { weird: true })
	assert.equal(Rift.from(new Boom('x', { statusCode: 500 }), { disconnect: true }).disconnectReason, 'badSession')
	ok('Rift.from: keeps a Rift, reads Boom, network errors, bugs, strings and nothing')
}

// 6 retry advice agrees with the reconnect policy for every DisconnectReason
{
	for (const [name, statusCode] of Object.entries(DisconnectReason).filter(([, value]) => typeof value === 'number')) {
		const policy = defaultReconnectPolicy({ statusCode, initiatedBy: 'server', attempt: 1, isLoggedIn: true })
		const error = Rift.from(new Boom(name, { statusCode }), { disconnect: true })
		assert.equal(error.retryable, policy !== false, `${name} (${statusCode}) retryable`)
		assert.equal(Rift.shouldReconnect(error), policy !== false, `${name} shouldReconnect`)
		assert.ok(error.disconnectReason, `${name} has a disconnect reason`)
	}
	assert.equal(Rift.shouldReconnect(undefined), true)
	ok('retry advice: retryable and shouldReconnect match the reconnect policy for every DisconnectReason')
}

// 7 a real socket: lastDisconnect.error is a Rift naming the account, the session and the reason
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
	assert.ok(error instanceof Rift && error instanceof Boom)
	assert.equal(error.code, 'LOGGED_OUT')
	assert.equal(error.output.statusCode, DisconnectReason.loggedOut, 'old code reading output.statusCode still works')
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
