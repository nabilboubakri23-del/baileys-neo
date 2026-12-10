// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Socket Health Monitor: disconnects, transport and event stalls, latency, ping failures,
// reconnect storms, error log, status transitions, lifecycle, and a real socket attach.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Rift } from '../src/Rift/index.js'
import makeWASocket, {

	DEFAULT_SOCKET_HEALTH_OPTIONS,
	DisconnectReason,
	SOCKET_HEALTH_ISSUES,
	SOCKET_HEALTH_STATUSES,
	createSocketHealthMonitor,
	initAuthCreds,
	ensureCrypto
} from '../src/index.js'

await ensureCrypto()

const ok = name => console.log('ok', name)

/** A socket double with the surface the monitor uses. */
const makeFakeSocket = () => {
	const ev = new EventEmitter()
	ev.process = handler => {
		const listener = map => handler(map)
		ev.on('event', listener)
		return () => ev.off('event', listener)
	}
	const sock = {
		ev,
		ws: new EventEmitter(),
		queries: [],
		queryImpl: async () => ({}),
		async query(node, timeoutMs) {
			sock.queries.push({ node, timeoutMs })
			return sock.queryImpl(node)
		},
		getStatus: () => 'idle'
	}
	return sock
}
const update = (sock, value) => {
	sock.ev.emit('connection.update', value)
	sock.ev.emit('event', { 'connection.update': value })
}
const close = (sock, statusCode, initiatedBy = 'transport') =>
	update(sock, { connection: 'close', lastDisconnect: { error: Rift.disconnect(statusCode, 'closed'), date: new Date(), initiatedBy } })

let clock = 1_000_000
const now = () => clock
const tick = ms => (clock += ms)

// 1. constants and option validation
assert.deepEqual([...SOCKET_HEALTH_STATUSES], ['healthy', 'degraded', 'unhealthy', 'offline', 'stopped'])
assert.deepEqual([...SOCKET_HEALTH_ISSUES], ['transport-stall', 'event-stall', 'high-latency', 'ping-failure', 'reconnect-storm'])
assert.equal(DEFAULT_SOCKET_HEALTH_OPTIONS.eventStallMs, 0, 'event stall is opt-in: quiet accounts are normal')
assert.throws(() => createSocketHealthMonitor({}), /requires a socket/)
assert.throws(() => createSocketHealthMonitor(makeFakeSocket(), { pingTimeoutMs: 0 }), /pingTimeoutMs must be a positive/)
assert.throws(() => createSocketHealthMonitor(makeFakeSocket(), { eventStallMs: -1 }), /non-negative/)
assert.throws(() => createSocketHealthMonitor(makeFakeSocket(), { pingIntervall: 1 }), /Unknown socket health option: pingIntervall/)
ok('constants and strict option validation')

// 2. lifecycle: offline -> healthy -> disconnect -> offline, with status events and a disconnect log
const sock = makeFakeSocket()
const monitor = createSocketHealthMonitor(sock, { now, pingIntervalMs: 0, transportStallMs: 60_000, eventStallMs: 120_000 })
const statuses = []
const disconnects = []
const errors = []
monitor.on('status', e => statuses.push(`${e.previous}->${e.status}`))
monitor.on('disconnect', d => disconnects.push(d))
monitor.on('error', e => errors.push(e))
assert.equal(monitor.status, 'offline')
update(sock, { connection: 'connecting' })
update(sock, { connection: 'open' })
assert.equal(monitor.status, 'healthy')
assert.ok(monitor.isHealthy())
tick(10_000)
assert.equal(monitor.snapshot().uptimeMs, 10_000)
close(sock, DisconnectReason.connectionLost)
assert.equal(monitor.status, 'offline')
assert.deepEqual(statuses, ['offline->healthy', 'healthy->offline'])
assert.equal(disconnects[0].reason, 'connectionLost')
assert.equal(disconnects[0].statusCode, 408)
assert.equal(disconnects[0].connectedForMs, 10_000)
assert.equal(errors[0].source, 'disconnect')
assert.equal(monitor.snapshot().reconnects.total, 0, 'the first connect is not a reconnect')
ok('connection lifecycle, uptime, disconnect reason and duration')

// 3. local disconnects are logged as disconnects but not as errors
update(sock, { connection: 'connecting' })
update(sock, { connection: 'open' })
close(sock, DisconnectReason.connectionClosed, 'local')
assert.equal(disconnects.at(-1).initiatedBy, 'local')
assert.equal(errors.length, 1, 'a disconnect() call is not an error')
assert.equal(monitor.snapshot().reconnects.total, 1)
ok('local disconnects are not errors; reconnect attempts are counted')

// 4. transport stall: open, but no data from the server
const issues = []
const resolved = []
monitor.on('issue', i => issues.push(i))
monitor.on('resolved', r => resolved.push(r))
update(sock, { connection: 'connecting' })
update(sock, { connection: 'open' })
tick(30_000)
sock.ws.emit('message', Buffer.from('frame'))
tick(59_000)
monitor.check()
assert.equal(monitor.status, 'healthy', 'data 59 s ago is still fine')
tick(2_000)
monitor.check()
assert.equal(monitor.status, 'unhealthy')
assert.equal(issues.at(-1).type, 'transport-stall')
assert.equal(issues.at(-1).severity, 'critical')
assert.equal(issues.at(-1).details.silentForMs, 61_000)
tick(1_000)
sock.ws.emit('message', Buffer.from('frame'))
assert.equal(monitor.status, 'healthy', 'incoming data resolves the stall at once')
assert.equal(resolved.at(-1).type, 'transport-stall')
assert.equal(resolved.at(-1).durationMs, 1_000)
ok('transport stall raised after silence and resolved by new data')

// 5. event stall: transport alive but no application events; connection events do not count
tick(50_000)
sock.ws.emit('message', Buffer.from('frame'))
sock.ev.emit('event', { 'creds.update': {} })
tick(50_000)
sock.ws.emit('message', Buffer.from('frame'))
tick(25_000)
sock.ws.emit('message', Buffer.from('frame'))
monitor.check()
assert.equal(monitor.status, 'degraded')
assert.equal(issues.at(-1).type, 'event-stall')
assert.equal(issues.at(-1).severity, 'warning')
sock.ev.emit('event', { 'messages.upsert': { messages: [], type: 'notify' } })
assert.equal(monitor.status, 'healthy')
assert.equal(resolved.at(-1).type, 'event-stall')
ok('event stall (opt-in) ignores connection events and clears on real events')

// 6. reconnect storm: more than the threshold within the window
const stormSock = makeFakeSocket()
const storm = createSocketHealthMonitor(stormSock, { now, pingIntervalMs: 0, reconnectStormThreshold: 3, reconnectWindowMs: 60_000 })
update(stormSock, { connection: 'connecting' })
for (let i = 0; i < 4; i++) {
	close(stormSock, DisconnectReason.connectionClosed)
	tick(5_000)
	update(stormSock, { connection: 'connecting' })
}
assert.equal(storm.status, 'unhealthy')
assert.equal(storm.snapshot().issues[0].type, 'reconnect-storm')
assert.equal(storm.snapshot().issues[0].details.reconnects, 4)
tick(61_000)
update(stormSock, { connection: 'open' })
assert.equal(storm.status, 'healthy', 'the storm clears once the window passes')
assert.equal(storm.snapshot().reconnects.total, 4)
assert.equal(storm.snapshot().reconnects.inWindow, 0)
ok('reconnect storm raised inside the window and cleared after it')

// 7. latency: ping probe, statistics, high latency and recovery
const pingSock = makeFakeSocket()
const probe = createSocketHealthMonitor(pingSock, { now, pingIntervalMs: 0, latencyWarnMs: 500, latencySampleSize: 4, pingFailureThreshold: 2 })
await assert.rejects(probe.ping(), /not open/)
update(pingSock, { connection: 'open' })
const delays = [100, 200, 300, 1_400]
for (const delay of delays) {
	pingSock.queryImpl = async () => { tick(delay) }
	assert.equal(await probe.ping(), delay)
}
const ping = pingSock.queries[0]
assert.equal(ping.node.tag, 'iq')
assert.equal(ping.node.attrs.xmlns, 'w:p')
assert.equal(ping.node.content[0].tag, 'ping')
assert.equal(ping.timeoutMs, DEFAULT_SOCKET_HEALTH_OPTIONS.pingTimeoutMs)
assert.deepEqual(probe.snapshot().latency, { lastMs: 1_400, avgMs: 500, p95Ms: 1_400, minMs: 100, maxMs: 1_400, samples: 4 })
assert.equal(probe.status, 'healthy', 'an average of exactly the limit is fine')
pingSock.queryImpl = async () => { tick(900) }
await probe.ping()
assert.equal(probe.snapshot().latency.samples, 4, 'samples stay bounded')
assert.equal(probe.status, 'degraded')
assert.equal(probe.snapshot().issues[0].type, 'high-latency')
for (let i = 0; i < 4; i++) {
	pingSock.queryImpl = async () => { tick(50) }
	await probe.ping()
}
assert.equal(probe.status, 'healthy')
ok('ping probe measures round trips; high latency raised and cleared')

// 8. ping failures: errors logged, issue after the threshold, cleared by a success
pingSock.queryImpl = async () => { throw new Rift('TIMED_OUT', 'Timed Out') }
await assert.rejects(probe.ping(), /Timed Out/)
assert.equal(probe.status, 'healthy', 'one failed probe is not an issue yet')
await assert.rejects(probe.ping(), /Timed Out/)
assert.equal(probe.status, 'degraded')
assert.equal(probe.snapshot().issues[0].details.consecutiveFailures, 2)
const pingErrors = probe.snapshot().errors.filter(e => e.source === 'ping')
assert.equal(pingErrors.length, 2)
assert.equal(pingErrors[0].statusCode, 408)
pingSock.queryImpl = async () => { tick(10) }
await probe.ping()
assert.equal(probe.status, 'healthy')
ok('ping failures are logged and raise an issue after the threshold')

// 9. transport errors, bounded logs, reset, contained listener errors
const logSock = makeFakeSocket()
const logs = createSocketHealthMonitor(logSock, { now, pingIntervalMs: 0, maxErrors: 3 })
logs.on('error', () => { throw new Error('listener bug') })
for (let i = 0; i < 5; i++) logSock.ws.emit('error', Object.assign(new Error(`socket error ${i}`), { code: 'ECONNRESET' }))
const logged = logs.snapshot().errors
assert.equal(logged.length, 3)
assert.deepEqual(logged.map(e => e.message), ['socket error 2', 'socket error 3', 'socket error 4'])
assert.equal(logged[0].code, 'ECONNRESET')
assert.equal(logged[0].source, 'transport')
assert.equal(JSON.parse(JSON.stringify(logs.snapshot())).errors.length, 3, 'snapshot is JSON-safe')
logs.reset()
assert.equal(logs.snapshot().errors.length, 0)
ok('transport errors logged, bounded, JSON-safe; listener errors contained; reset')

// 10. stop detaches every listener and timer
const before = { conn: sock.ev.listenerCount('connection.update'), event: sock.ev.listenerCount('event'), msg: sock.ws.listenerCount('message'), err: sock.ws.listenerCount('error') }
monitor.stop()
assert.equal(monitor.status, 'stopped')
assert.equal(sock.ev.listenerCount('connection.update'), before.conn - 1)
assert.equal(sock.ev.listenerCount('event'), before.event - 1)
assert.equal(sock.ws.listenerCount('message'), before.msg - 1)
assert.equal(sock.ws.listenerCount('error'), before.err - 1)
close(sock, DisconnectReason.connectionLost)
assert.equal(monitor.snapshot().disconnects.length, 2, 'a stopped monitor records nothing')
monitor.start()
assert.notEqual(monitor.status, 'stopped')
for (const m of [monitor, storm, probe, logs]) m.stop()
ok('stop() detaches listeners and timers; start() re-attaches')

// 11. a real Baileys-Neo socket: attaches, observes, detaches cleanly
const realSock = makeWASocket({ auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } }, autoConnect: false, logger: { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } } })
const live = createSocketHealthMonitor(realSock, { pingIntervalMs: 0 })
assert.equal(live.status, 'offline')
realSock.ev.emit('connection.update', { connection: 'open' })
assert.equal(live.status, 'healthy')
realSock.ws.emit('message', Buffer.alloc(1))
assert.ok(live.snapshot().lastFrameAt > 0)
live.stop()
await realSock.destroy?.()
ok('works on a real socket created with makeWASocket')

console.log('ALL PASS socket-health')
