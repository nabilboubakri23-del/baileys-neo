// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 11: the Monitoring category. `test/socket-health.test.mjs` covers the health
// monitor in depth; this suite covers the rest of docs/api/monitoring.md: the socket logger,
// error code helpers and the protocol code tables.
import assert from 'node:assert/strict'
import {
	ACCOUNT_RESTRICTED_TEXT,
	DEFAULT_SOCKET_HEALTH_OPTIONS,
	DisconnectReason,
	NACK_REASONS,
	SERVER_ERROR_CODES,
	SOCKET_HEALTH_ISSUES,
	SOCKET_HEALTH_STATUSES,
	createSocketHealthMonitor,
	getCodeFromWSError,
	getErrorCodeFromStreamError
} from '../src/index.js'
import { createMockServer, recordingLogger } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode

// 1 the socket's logger
{
	const logger = recordingLogger()
	const server = createMockServer({ config: { logger } })
	assert.equal(server.sock.logger, logger, 'sock.logger is the configured logger')
	server.sock.onUnexpectedError(new Error('x'), 'probe')
	assert.ok(logger.records.some((record) => record.level === 'error'))
	await server.close()
	ok('logger: the configured logger, used for unexpected errors')
}

// 2 error codes
{
	assert.equal(getCodeFromWSError(new Error('Unexpected server response: 403')), 403)
	assert.equal(getCodeFromWSError(new Error('Unexpected server response: 101')), 500, 'a non-error code is 500')
	assert.equal(getCodeFromWSError(Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' })), DisconnectReason.timedOut)
	assert.equal(getCodeFromWSError(new Error('socket timed out')), 408)
	assert.equal(getCodeFromWSError(Object.assign(new Error('closed'), { code: 1006 })), 500, 'a numeric code does not throw')
	assert.equal(getCodeFromWSError(undefined), 500)

	const stream = (attrs, child) => ({ tag: 'stream:error', attrs, content: child ? [{ tag: child, attrs: {} }] : [] })
	assert.deepEqual(getErrorCodeFromStreamError(stream({}, 'conflict')), { reason: 'conflict', statusCode: DisconnectReason.connectionReplaced })
	assert.deepEqual(getErrorCodeFromStreamError(stream({ code: '515' })), { reason: 'restart required', statusCode: DisconnectReason.restartRequired })
	assert.deepEqual(getErrorCodeFromStreamError(stream({ code: '401' }, 'conflict')), { reason: 'conflict', statusCode: 401 }, 'an explicit code wins')
	assert.deepEqual(getErrorCodeFromStreamError(stream({})), { reason: 'unknown', statusCode: DisconnectReason.badSession })
	ok('getCodeFromWSError and getErrorCodeFromStreamError: HTTP codes, network errors, stream reasons')
}

// 3 protocol code tables and health constants
{
	assert.equal(ACCOUNT_RESTRICTED_TEXT, 'Your account has been restricted')
	assert.equal(NACK_REASONS.SenderReachoutTimelocked, 463)
	assert.equal(NACK_REASONS.UnhandledError, 500)
	assert.deepEqual(SERVER_ERROR_CODES, { MessageAccountRestriction: '463', SmaxInvalid: '479' })
	assert.deepEqual([...SOCKET_HEALTH_STATUSES], ['healthy', 'degraded', 'unhealthy', 'offline', 'stopped'])
	assert.deepEqual([...SOCKET_HEALTH_ISSUES], ['transport-stall', 'event-stall', 'high-latency', 'ping-failure', 'reconnect-storm'])
	assert.equal(DEFAULT_SOCKET_HEALTH_OPTIONS.pingIntervalMs, 30_000)
	assert.ok(Object.isFrozen(DEFAULT_SOCKET_HEALTH_OPTIONS))
	assert.throws(() => createSocketHealthMonitor({}), (error) => statusOf(error) === 400 && /event emitter/.test(error.message))
	assert.throws(() => createSocketHealthMonitor({ ev: { on() {} } }, { pingTimeoutMs: -1 }), (error) => statusOf(error) === 400)
	ok('ACCOUNT_RESTRICTED_TEXT, NACK_REASONS, SERVER_ERROR_CODES, health statuses, issues and defaults; 400 for bad options')
}

console.log('ALL PASS monitoring-api')
