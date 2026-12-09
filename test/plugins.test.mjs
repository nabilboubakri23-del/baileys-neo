// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Plugin Architecture: lifecycle, isolation, dependencies, cleanup, and a real socket.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Boom } from '@hapi/boom'
import makeWASocket, {
	createMessageCompat,
	createPluginHost,
	definePlugin,
	getRegisteredPlugins,
	initAuthCreds,
	registerPlugin,
	unregisterPlugin
} from '../src/index.js'

const ok = name => console.log('ok', name)
const tick = () => new Promise(resolve => setImmediate(resolve))
const silent = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }

/** A socket-shaped object: real EventEmitter, status, end handlers, message compat. */
const fakeSocket = () => {
	const ev = new EventEmitter()
	ev.process = handler => { const l = map => handler(map); ev.on('event', l); return () => ev.off('event', l) }
	const endHandlers = []
	const sock = {
		ev,
		status: 'idle',
		getStatus: () => sock.status,
		registerSocketEndHandler: h => endHandlers.push(h),
		sendMessage: async (jid, content) => ({ key: { remoteJid: jid, id: 'X' }, content }),
		relayMessage: async () => {},
		open() { sock.status = 'open'; ev.emit('connection.update', { connection: 'open' }) },
		close(error) { sock.status = 'closed'; ev.emit('connection.update', { connection: 'close', lastDisconnect: { error, date: new Date() } }) },
		async end() { for (const h of endHandlers) await h() }
	}
	sock.messageCompat = createMessageCompat(sock)
	return sock
}

// 1. definition validation
assert.throws(() => definePlugin(null), /must be an object/)
assert.throws(() => definePlugin({ name: 'Bad Name', initialize() {} }), /lower-case/)
assert.throws(() => definePlugin({ name: 'x' }), /"initialize" must be a function/)
assert.throws(() => definePlugin({ name: 'x', initalize() {}, initialize() {} }), /unknown field "initalize"/)
assert.throws(() => definePlugin({ name: 'x', initialize() {}, onConnect: 1 }), /"onConnect" must be a function/)
assert.throws(() => definePlugin({ name: 'x', initialize() {}, dependencies: ['x'] }), /cannot depend on itself/)
assert.throws(() => definePlugin({ name: 'x', initialize() {}, timeoutMs: 0 }), /timeoutMs/)
const defined = definePlugin({ name: '@neo/commands', version: '1.0.0', initialize() {} })
assert.ok(Object.isFrozen(defined))
assert.deepEqual(defined.dependencies, [])
ok('definePlugin: names, fields, typos, hooks and dependencies validated')

// 2. full lifecycle: initialize -> onConnect -> onDisconnect -> onConnect -> destroy
const calls = []
let sock = fakeSocket()
let host = createPluginHost(sock, {
	useGlobal: false,
	plugins: [{
		name: 'neo-extension',
		version: '1.2.0',
		initialize(s, ctx) {
			calls.push(['initialize', s === ctx.sock, ctx.name])
			ctx.on('messages.upsert', ({ messages }) => calls.push(['upsert', messages.length]))
			ctx.setInterval(() => calls.push(['tick']), 5)
		},
		onConnect(s, ctx) { calls.push(['onConnect', ctx.name]) },
		onDisconnect(ctx, info) { calls.push(['onDisconnect', info.error?.message]) },
		destroy(ctx) { calls.push(['destroy', ctx.signal.aborted]) }
	}]
})
assert.equal(host.get('neo-extension').status, 'initializing')
let infos = await host.ready
assert.equal(infos[0].status, 'ready')
assert.equal(infos[0].version, '1.2.0')
assert.equal(infos[0].listeners, 1)
assert.equal(infos[0].timers, 1)
	sock.ev.emit('messages.upsert', { messages: [{}, {}], type: 'notify' })
sock.open(); await tick()
sock.close(new Error('lost')); await tick()
sock.open(); await tick()
await new Promise(resolve => setTimeout(resolve, 20))
await sock.end()
assert.deepEqual(calls.filter(c => c[0] !== 'tick'), [
	['initialize', true, 'neo-extension'],
	['upsert', 2],
	['onConnect', 'neo-extension'],
	['onDisconnect', 'lost'],
	['onConnect', 'neo-extension'],
	['destroy', false]
])
assert.ok(calls.some(c => c[0] === 'tick'))
const ticks = calls.length
await new Promise(resolve => setTimeout(resolve, 20))
assert.equal(calls.length, ticks, 'interval cleared on destroy')
assert.equal(sock.ev.listenerCount('messages.upsert'), 0, 'listener released on destroy')
assert.equal(host.get('neo-extension').status, 'destroyed')
await assert.rejects(host.use({ name: 'late', initialize() {} }), /socket is destroyed/)
ok('lifecycle: initialize, onConnect, onDisconnect, reconnect, destroy; listeners and timers released')

// 3. isolation: no patching the socket, no emitting events, handler errors contained
const errors = []
const normalizedErrors = []
sock = fakeSocket()
const originalSend = sock.sendMessage
host = createPluginHost(sock, {
	useGlobal: false,
	onError: (error, where) => {
		errors.push([where.plugin, where.stage, error.message])
		normalizedErrors.push([error, where])
	},
	plugins: [{
		name: 'naughty',
		initialize(s, ctx) {
			assert.throws(() => { s.sendMessage = () => 'hijacked' }, /cannot modify the socket \(sock.sendMessage\)/)
			assert.throws(() => { delete s.ev }, /cannot modify the socket/)
			assert.throws(() => Object.defineProperty(s, 'x', { value: 1 }), /cannot modify the socket/)
			assert.throws(() => s.ev.emit('messages.upsert', {}), /only listen/)
			assert.throws(() => s.ev.removeAllListeners(), /only listen/)
			assert.throws(() => { s.ev.on = null }, /cannot modify sock.ev/)
			assert.equal(typeof s.sendMessage, 'function', 'socket functions stay callable')
			ctx.on('messages.upsert', () => { throw new Error('sync boom') })
			ctx.on('chats.update', async () => { throw new Error('async boom') })
			ctx.on('contacts.upsert', () => { throw new Boom('boom plugin', { statusCode: 409 }) })
		}
	}]
})
await host.ready
assert.equal(sock.sendMessage, originalSend)
	sock.ev.emit('messages.upsert', { messages: [] })
	sock.ev.emit('chats.update', [])
	sock.ev.emit('contacts.upsert', [])
	await tick()
	assert.deepEqual([...errors].sort((a, b) => a[1].localeCompare(b[1])), [['naughty', 'event chats.update', 'async boom'], ['naughty', 'event contacts.upsert', 'boom plugin'], ['naughty', 'event messages.upsert', 'sync boom']])
	const normalized = normalizedErrors.find(([error]) => error.message === 'boom plugin')[0]
	assert.ok(normalized instanceof Error && normalized.isBoom && normalized.constructor.name === 'Rift')
	assert.equal(normalized.statusCode, 409)
	assert.equal(normalized.cause.message, 'boom plugin')
	assert.ok(normalized.cause instanceof Boom && normalized.cause.isBoom)
assert.equal(host.get('naughty').status, 'ready', 'a throwing handler does not kill the plugin')
	assert.equal(host.get('naughty').errors.length, 3)
assert.equal((await sock.sendMessage('1@s.whatsapp.net', { text: 'x' })).key.id, 'X', 'socket still works')
ok('isolation: socket cannot be patched or emitted on; handler errors recorded, socket unaffected')

// 4. failures: initialize throws, times out; the rest keeps running
sock = fakeSocket()
host = createPluginHost(sock, {
	useGlobal: false,
	plugins: [
		{ name: 'broken', initialize() { throw new Error('bad config') } },
		{ name: 'slow', timeoutMs: 30, initialize: () => new Promise(() => {}) },
		{ name: 'fine', initialize(s, ctx) { ctx.expose({ ping: () => 'pong' }) } }
	]
})
infos = await host.ready
assert.deepEqual(infos.map(i => [i.name, i.status]), [['broken', 'failed'], ['slow', 'failed'], ['fine', 'ready']])
assert.equal(host.get('broken').failure, 'bad config')
assert.equal(host.get('slow').failure, 'initialize timed out after 30 ms')
assert.equal(host.api('fine').ping(), 'pong')
assert.equal(host.api('broken'), undefined)
ok('failures: throwing and hanging initialize are marked failed with a reason; others unaffected')

// 5. dependencies: order, APIs, missing, cycles, failed chains, remove protection
const order = []
sock = fakeSocket()
host = createPluginHost(sock, {
	useGlobal: false,
	plugins: [
		{ name: 'commands', dependencies: ['db'], initialize(s, ctx) { order.push('commands'); ctx.expose({ count: () => ctx.use('db').size() }) } },
		{ name: 'db', initialize: async (s, ctx) => { await tick(); order.push('db'); const rows = new Map([['a', 1]]); ctx.expose({ size: () => rows.size }) } },
		{ name: 'ghost-user', dependencies: ['ghost'], initialize() {} },
		{ name: 'a', dependencies: ['b'], initialize() {} },
		{ name: 'b', dependencies: ['a'], initialize() {} },
		{ name: 'needs-broken', dependencies: ['broken'], initialize() {} },
		{ name: 'broken', initialize() { throw new Error('nope') } },
		{ name: 'sneaky', initialize(s, ctx) { ctx.use('db') } }
	]
})
await host.ready
assert.deepEqual(order, ['db', 'commands'])
assert.equal(host.api('commands').count(), 1)
assert.equal(host.get('ghost-user').failure, 'missing dependency "ghost"')
assert.match(host.get('a').failure, /dependency cycle: a -> b -> a|dependency "b" is not available/)
assert.match(host.get('b').failure, /dependency cycle/)
assert.equal(host.get('needs-broken').failure, 'dependency "broken" is failed')
assert.match(host.get('sneaky').failure, /must list "db" in dependencies/)
await assert.rejects(host.remove('db'), /needed by: commands/)
assert.equal(await host.remove('commands'), true)
assert.equal(await host.remove('db'), true)
assert.equal(await host.remove('db'), false)
ok('dependencies: started in order, APIs shared, missing/cycle/failed chains reported, remove guarded')

// 6. use() at runtime: onConnect right away when already open; message types live with the plugin
sock = fakeSocket()
sock.open()
host = createPluginHost(sock, { useGlobal: false })
const seen = []
let info = await host.use({
	name: 'greeter',
	initialize(s, ctx) {
		ctx.registerMessageType('greeting', spec => ({ text: `Welcome ${spec.name}!` }))
	},
	onConnect() { seen.push('connected') }
})
assert.equal(info.status, 'ready')
assert.deepEqual(seen, ['connected'])
assert.deepEqual(sock.messageCompat.build({ type: 'greeting', name: 'Nabil' }).content, { text: 'Welcome Nabil!' })
await assert.rejects(host.use({ name: 'greeter', initialize() {} }), /already running/)
await host.remove('greeter')
assert.throws(() => sock.messageCompat.build({ type: 'greeting', name: 'x' }), /Unknown message type "greeting"/)
info = await host.use({ name: 'greeter', initialize() {} })
assert.equal(info.status, 'ready', 'a removed plugin can be added again')
ok('use(): runtime add, immediate onConnect, message types removed with the plugin, re-add')

// 7. global registry
const unregister = registerPlugin({ name: 'global-one', initialize() {} })
assert.throws(() => registerPlugin({ name: 'global-one', initialize() {} }), /already registered/)
registerPlugin({ name: 'global-one', version: '2', initialize() {} }, { replace: true })
assert.deepEqual(getRegisteredPlugins(), ['global-one'])
host = createPluginHost(fakeSocket())
await host.ready
assert.equal(host.get('global-one').version, '2')
host = createPluginHost(fakeSocket(), { plugins: [{ name: 'global-one', version: 'local', initialize() {} }] })
await host.ready
assert.equal(host.get('global-one').version, 'local', 'a socket plugin replaces the global one')
host = createPluginHost(fakeSocket(), { useGlobal: false })
assert.equal(host.has('global-one'), false)
assert.throws(() => createPluginHost(fakeSocket(), { plugins: [{ name: 'd', initialize() {} }, { name: 'd', initialize() {} }] }), /listed twice/)
assert.equal(unregister(), false, 'stale unregister does not remove the replacement')
assert.equal(unregisterPlugin('global-one'), true)
assert.deepEqual(getRegisteredPlugins(), [])
assert.throws(() => createPluginHost({}), /needs a socket with an event emitter/)
ok('registry: registerPlugin, replace, per-socket override, opt out, unregister')

// 8. a real Baileys-Neo socket: global + config plugins, guarded socket, cleanup on destroy
const realCalls = []
registerPlugin({
	name: 'neo-extension',
	initialize(s, ctx) {
		realCalls.push(['init', typeof s.sendAdvancedMessage, s.status])
		assert.throws(() => { s.sendMessage = null }, /cannot modify the socket/)
		ctx.on('connection.update', update => update.connection && realCalls.push(['update', update.connection]))
		ctx.expose({ version: () => '1.0.0' })
	},
	destroy() { realCalls.push(['destroy']) }
})
const real = makeWASocket({
	auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } },
	autoConnect: false,
	logger: silent,
	plugins: [{ name: 'local-tool', dependencies: ['neo-extension'], initialize(s, ctx) { ctx.expose({ v: () => ctx.use('neo-extension').version() }) } }]
})
infos = await real.plugins.ready
assert.deepEqual(infos.map(i => [i.name, i.status]), [['neo-extension', 'ready'], ['local-tool', 'ready']])
assert.deepEqual(realCalls[0], ['init', 'function', 'idle'])
assert.equal(real.plugins.api('local-tool').v(), '1.0.0')
assert.equal(typeof real.sendMessage, 'function')
real.ev.emit('connection.update', { connection: 'open' })
await tick()
await real.destroy()
assert.ok(realCalls.some(c => c[0] === 'update' && c[1] === 'open'))
assert.deepEqual(realCalls.at(-1), ['destroy'])
assert.deepEqual(real.plugins.list().map(i => i.status), ['destroyed', 'destroyed'])
const opted = makeWASocket({ auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } }, autoConnect: false, logger: silent, globalPlugins: false })
assert.deepEqual((await opted.plugins.ready).map(i => i.name), [])
await opted.destroy()
unregisterPlugin('neo-extension')
ok('real socket: global and config plugins, dependency API, destroyed with the socket, opt-out')

console.log('ALL PASS plugins')
