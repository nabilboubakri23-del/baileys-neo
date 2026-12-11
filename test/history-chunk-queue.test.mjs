// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// History-sync chunk queue: validation, retry classification, ordering by chunkOrder, the download
// concurrency limit, backpressure, retries with backoff, dedupe, failure reporting, stop, and the
// socket wiring (processMessage emits the same messaging-history.set payload with and without it).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { deflateSync } from 'node:zlib'
import { proto } from '#vendor/protococktail'
import makeWASocket, {
	DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS,
	HISTORY_CHUNK_STATUSES,
	downloadAndProcessHistorySyncNotification,
	initAuthCreds,
	isRetryableHistoryError,
	makeHistoryChunkQueue
} from '../src/index.js'
import processMessage from '../src/Utils/process-message.js'
import { Rift } from '../src/Rift/index.js'

const ok = (label) => console.log(`ok ${label}`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const T = proto.HistorySync.HistorySyncType
const silent = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }

const deferred = () => {
	let resolve, reject
	const promise = new Promise((res, rej) => { resolve = res; reject = rej })
	return { promise, resolve, reject }
}
let n = 0
const note = (syncType, chunkOrder, extra = {}) => ({ syncType, chunkOrder, fileEncSha256: Buffer.from(`file-${++n}`), ...extra })
/** A download whose results the test releases by hand, recording how many run at once. */
const manualDownload = () => {
	const pending = new Map()
	const state = { running: 0, maxRunning: 0, calls: 0 }
	const download = (notification) => {
		state.calls += 1
		state.running += 1
		state.maxRunning = Math.max(state.maxRunning, state.running)
		const d = deferred()
		pending.set(notification, d)
		return d.promise.finally(() => { state.running -= 1 })
	}
	const finish = (notification, value = { chunkOrder: notification.chunkOrder }) => pending.get(notification).resolve(value)
	const failWith = (notification, error) => pending.get(notification).reject(error)
	return { download, finish, failWith, state, pending }
}
const collect = () => {
	const events = []
	return { events, onEvent: (event) => events.push(event), of: (status) => events.filter((e) => e.status === status) }
}

// 1 constants and validation
{
	assert.deepEqual([...HISTORY_CHUNK_STATUSES], ['queued', 'downloading', 'retrying', 'waiting', 'applying', 'applied', 'duplicate', 'failed', 'cancelled'])
	assert.equal(DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS.concurrency, 1)
	assert.equal(DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS.maxQueued, 16)
	assert.deepEqual([...DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS.orderedSyncTypes], [T.INITIAL_BOOTSTRAP, T.FULL, T.RECENT])
	const bad = (options, field) => assert.throws(() => makeHistoryChunkQueue(options), (err) => Rift.isRift(err, 'INVALID_ARGUMENT') && err.field === field && err.operation === 'makeHistoryChunkQueue', field)
	const download = async () => ({})
	bad(undefined, 'download')
	bad({ download, concurrency: 0 }, 'concurrency')
	bad({ download, maxQueued: 1.5 }, 'maxQueued')
	bad({ download, maxRetries: -1 }, 'maxRetries')
	bad({ download, retryDelayMs: 100, maxRetryDelayMs: 10 }, 'maxRetryDelayMs')
	bad({ download, orderedSyncTypes: ['x'] }, 'orderedSyncTypes')
	bad({ download, onEvent: 1 }, 'onEvent')
	bad({ download, concurency: 2 }, 'options')
	bad({ download, maxOrderWaitMs: -1 }, 'maxOrderWaitMs')
	assert.equal(DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS.maxOrderWaitMs, 60_000)
	const queue = makeHistoryChunkQueue({ download })
	await assert.rejects(queue.enqueue(null), (err) => err.field === 'chunk' && err.operation === 'enqueueHistoryChunk')
	await assert.rejects(queue.enqueue({ apply() {} }), (err) => err.field === 'notification')
	await assert.rejects(queue.push({ notification: {} }), (err) => err.field === 'apply')
	await assert.rejects(queue.push({ id: '', notification: {}, apply() {} }), (err) => err.field === 'id')
	ok('constants and strict validation with operation and field')
}

// 2 which download errors are retried
{
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 503 })), true, '5xx')
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 429 })), true, '429')
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 404 })), false, 'expired file')
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 410 })), false, 'gone')
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_INTEGRITY_FAILED')), false, 'integrity')
	assert.equal(isRetryableHistoryError(new Rift('MEDIA_URL_REJECTED')), false, 'rejected address')
	assert.equal(isRetryableHistoryError(new Rift('TIMED_OUT')), true, 'timeout')
	assert.equal(isRetryableHistoryError(Object.assign(new Error('reset'), { code: 'ECONNRESET' })), true, 'network error')
	assert.equal(isRetryableHistoryError(new Error('invalid wire type')), false, 'corrupt payload')
	assert.equal(isRetryableHistoryError(null), false)
	const coded = (code) => Object.assign(new Error(code), { code })
	assert.equal(isRetryableHistoryError(new TypeError('fetch failed', { cause: coded('UND_ERR_SOCKET') })), true, 'fetch failed: socket closed')
	assert.equal(isRetryableHistoryError(new TypeError('fetch failed', { cause: coded('ECONNRESET') })), true, 'fetch failed: reset')
	assert.equal(isRetryableHistoryError(new TypeError('fetch failed', { cause: coded('UND_ERR_CONNECT_TIMEOUT') })), true, 'fetch failed: connect timeout')
	assert.equal(isRetryableHistoryError(coded('ERR_STREAM_PREMATURE_CLOSE')), true, 'stream cut mid-download')
	assert.equal(isRetryableHistoryError(coded('UND_ERR_BODY_TIMEOUT')), true, 'body timeout')
	assert.equal(isRetryableHistoryError(coded('Z_DATA_ERROR')), false, 'corrupt compressed data')
	assert.equal(isRetryableHistoryError(new TypeError('fetch failed', { cause: coded('ERR_INVALID_URL') })), false, 'fetch failed for a reason a retry cannot fix')
	ok('retry classification: network, timeout, 5xx and 429 retried; 4xx, integrity and corrupt data not')
}

// 3 ordering: RECENT chunks applied in chunkOrder even when downloads finish out of order
{
	const dl = manualDownload()
	const applied = []
	const ev = collect()
	const queue = makeHistoryChunkQueue({ download: dl.download, concurrency: 3, onEvent: ev.onEvent })
	const apply = (data) => { applied.push(data.chunkOrder) }
	const c1 = note(T.RECENT, 1), c0 = note(T.RECENT, 0), c2 = note(T.RECENT, 2), names = note(T.PUSH_NAME, 0)
	const tickets = []
	for (const [id, notification] of [['r1', c1], ['r0', c0], ['r2', c2]]) tickets.push(await queue.enqueue({ id, notification, apply }))
	tickets.push(await queue.enqueue({ id: 'pn', notification: names, apply: () => { applied.push('names') } }))
	await sleep(5)
	assert.equal(dl.state.calls, 3, 'three downloads at once (concurrency 3)')
	dl.finish(c2); dl.finish(c1)
	await sleep(5)
	assert.deepEqual(applied, [], 'chunks 1 and 2 wait for chunk 0')
	assert.ok(ev.of('waiting').some((e) => e.chunkOrder === 2), 'waiting reported')
	dl.finish(c0)
	await sleep(5)
	assert.deepEqual(applied, [0, 1, 2])
	dl.finish(names)
	await Promise.all(tickets.map((t) => t.done))
	assert.deepEqual(applied, [0, 1, 2, 'names'])
	await queue.idle()
	const stats = queue.getStats()
	assert.equal(stats.applied, 4)
	assert.deepEqual(stats.lastAppliedOrder, { [T.RECENT]: 2 })
	assert.equal(stats.held, 0)
	assert.deepEqual(queue.list(), [])
	ok('ordering: chunkOrder kept per ordered sync type, out-of-order downloads wait, applied one at a time')
}

// 4 unordered types do not wait; gaps are counted
{
	const dl = manualDownload()
	const applied = []
	const queue = makeHistoryChunkQueue({ download: dl.download, concurrency: 2 })
	const a = note(T.ON_DEMAND, 5), b = note(T.ON_DEMAND, 1)
	const ta = await queue.enqueue({ notification: a, apply: () => applied.push(5) })
	const tb = await queue.enqueue({ notification: b, apply: () => applied.push(1) })
	dl.finish(a)
	await ta.done
	assert.deepEqual(applied, [5], 'ON_DEMAND applies as soon as it is downloaded')
	dl.finish(b)
	await tb.done
	const g0 = note(T.FULL, 0), g3 = note(T.FULL, 3)
	const t0 = await queue.enqueue({ notification: g0, apply() {} }); dl.finish(g0); await t0.done
	const t3 = await queue.enqueue({ notification: g3, apply() {} }); dl.finish(g3); await t3.done
	assert.equal(queue.getStats().gaps, 1, 'chunk 3 after chunk 0 is a gap')
	ok('unordered sync types apply on arrival; order gaps are counted')
}

// 5 concurrency limit
{
	const dl = manualDownload()
	const queue = makeHistoryChunkQueue({ download: dl.download, concurrency: 2, maxQueued: 10 })
	const notes = [0, 1, 2, 3, 4].map((i) => note(T.NON_BLOCKING_DATA, i))
	const tickets = []
	for (const nt of notes) tickets.push(await queue.enqueue({ notification: nt, apply() {} }))
	await sleep(5)
	assert.equal(dl.state.calls, 2)
	assert.equal(queue.getStats().downloading, 2)
	assert.equal(queue.getStats().queued, 3)
	for (const nt of notes) {
		await sleep(2)
		if (dl.pending.has(nt)) dl.finish(nt)
	}
	while (dl.state.calls < 5 || dl.state.running > 0) {
		for (const nt of notes) if (dl.pending.has(nt)) dl.finish(nt)
		await sleep(2)
	}
	await Promise.all(tickets.map((t) => t.done))
	assert.equal(dl.state.maxRunning, 2, 'never more than two downloads at once')
	ok('concurrency: downloads limited to the configured number')
}

// 6 backpressure: enqueue waits for room, first come first served
{
	const dl = manualDownload()
	const queue = makeHistoryChunkQueue({ download: dl.download, maxQueued: 2 })
	const notes = [0, 1, 2, 3].map((i) => note(T.PUSH_NAME, i))
	const t0 = await queue.enqueue({ id: 'b0', notification: notes[0], apply() {} })
	const t1 = await queue.enqueue({ id: 'b1', notification: notes[1], apply() {} })
	let admitted2 = false, admitted3 = false
	const p2 = queue.enqueue({ id: 'b2', notification: notes[2], apply() {} }).then((t) => { admitted2 = true; return t })
	const p3 = queue.enqueue({ id: 'b3', notification: notes[3], apply() {} }).then((t) => { admitted3 = true; return t })
	await sleep(5)
	assert.equal(admitted2, false, 'the third chunk waits')
	assert.equal(queue.getStats().waitingForRoom, 2)
	assert.equal(queue.getStats().held, 2)
	dl.finish(notes[0]); await t0.done
	await sleep(1)
	assert.deepEqual([admitted2, admitted3], [true, false], 'the oldest waiting producer goes first')
	await sleep(1)
	dl.finish(notes[1]); await t1.done
	const t2 = await p2, t3 = await p3
	assert.equal(queue.getStats().maxHeld, 2, 'never more than maxQueued held')
	await sleep(1)
	dl.finish(notes[2]); await t2.done
	await sleep(1)
	dl.finish(notes[3]); await t3.done
	assert.equal(queue.getStats().applied, 4)
	ok('backpressure: at most maxQueued held, producers admitted in arrival order')
}

// 7 retry with exponential backoff for retryable errors
{
	let calls = 0
	const ev = collect()
	const queue = makeHistoryChunkQueue({
		retryDelayMs: 10,
		maxRetryDelayMs: 1000,
		onEvent: ev.onEvent,
		download: async () => {
			calls += 1
			if (calls < 3) throw new Rift('MEDIA_DOWNLOAD_FAILED', 'cdn hiccup', { statusCode: 503 })
			return { ok: true }
		}
	})
	let appliedWith
	const started = Date.now()
	const result = await queue.push({ id: 'retry-1', notification: note(T.RECENT, 0), apply: (data, meta) => { appliedWith = meta } })
	assert.equal(result.status, 'applied')
	assert.equal(result.attempts, 3)
	assert.equal(appliedWith.attempt, 3)
	assert.deepEqual(ev.of('retrying').map((e) => e.delayMs), [10, 20], 'delay doubles each retry')
	assert.ok(ev.of('retrying').every((e) => Rift.isRift(e.error, 'MEDIA_DOWNLOAD_FAILED')))
	assert.ok(Date.now() - started >= 25, 'the backoff was waited')
	assert.equal(queue.getStats().retries, 2)
	ok('retry: retryable download errors retried with exponential backoff')
}

// 8 failure reporting: non-retryable, retries exhausted, apply errors
{
	const ev = collect()
	let calls = 0
	const gone = makeHistoryChunkQueue({ onEvent: ev.onEvent, download: async () => { calls += 1; throw new Rift('MEDIA_DOWNLOAD_FAILED', 'expired', { statusCode: 404 }) } })
	await assert.rejects(gone.push({ id: 'f1', notification: note(T.RECENT, 0), apply() {} }), (err) => Rift.isRift(err, 'MEDIA_DOWNLOAD_FAILED') && err.statusCode === 404)
	assert.equal(calls, 1, 'a 404 is not retried')
	const failed = ev.of('failed')[0]
	assert.equal(failed.id, 'f1')
	assert.ok(Rift.isRift(failed.error))

	calls = 0
	const flaky = makeHistoryChunkQueue({ maxRetries: 2, retryDelayMs: 1, download: async () => { calls += 1; throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }) } })
	await assert.rejects(flaky.push({ id: 'f2', notification: note(T.RECENT, 0), apply() {} }), (err) => Rift.isRift(err) && err.cause?.code === 'ECONNRESET')
	assert.equal(calls, 3, 'one attempt and two retries')
	assert.equal(flaky.getStats().failed, 1)

	let applies = 0
	const broken = makeHistoryChunkQueue({ download: async () => ({}) })
	await assert.rejects(broken.push({ id: 'f3', notification: note(T.RECENT, 0), apply: () => { applies += 1; throw new Error('listener blew up') } }), (err) => Rift.isRift(err, 'INTERNAL') && err.operation === 'applyHistoryChunk')
	assert.equal(applies, 1, 'apply is never retried')
	// a failed ordered chunk no longer blocks the next one
	const after = await broken.push({ id: 'f4', notification: note(T.RECENT, 1), apply() {} })
	assert.equal(after.status, 'applied')

	const timeouts = makeHistoryChunkQueue({ downloadTimeoutMs: 10, maxRetries: 0, download: () => new Promise(() => {}) })
	await assert.rejects(timeouts.push({ notification: note(T.RECENT, 0), apply() {} }), (err) => Rift.isRift(err, 'TIMED_OUT'))
	ok('failures: reported as events and Rift rejections, apply never retried, a failed chunk unblocks its lane')
}

// 9 dedupe: by id and by file, held and applied; failed chunks may come again
{
	let downloads = 0
	const ev = collect()
	const queue = makeHistoryChunkQueue({ onEvent: ev.onEvent, download: async (nt) => { downloads += 1; await sleep(5); return nt } })
	let applies = 0
	const apply = () => { applies += 1 }
	const nt = note(T.RECENT, 0)
	const [a, b] = await Promise.all([queue.push({ id: 'd1', notification: nt, apply }), queue.push({ id: 'd1', notification: nt, apply })])
	assert.deepEqual([a.status, b.status], ['applied', 'applied'], 'a redelivery while held shares the first result')
	const again = await queue.push({ id: 'd1', notification: nt, apply })
	assert.equal(again.status, 'duplicate')
	const sameFile = await queue.push({ id: 'd2', notification: { ...nt }, apply })
	assert.equal(sameFile.status, 'duplicate', 'the same file under another message id')
	assert.equal(downloads, 1)
	assert.equal(applies, 1)
	assert.equal(queue.getStats().duplicates, 3)
	assert.equal(ev.of('duplicate').length, 3)

	let fail = true
	const retryable = makeHistoryChunkQueue({ maxRetries: 0, download: async () => { if (fail) throw new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 500 }); return {} } })
	const fnote = note(T.RECENT, 0)
	await assert.rejects(retryable.push({ id: 'd3', notification: fnote, apply }))
	fail = false
	assert.equal((await retryable.push({ id: 'd3', notification: fnote, apply })).status, 'applied', 'a failed chunk is not remembered')

	const forgetful = makeHistoryChunkQueue({ rememberCompleted: 1, download: async () => ({}) })
	const x1 = note(T.PUSH_NAME, 0), x2 = note(T.PUSH_NAME, 1)
	await forgetful.push({ id: 'x1', notification: x1, apply })
	await forgetful.push({ id: 'x2', notification: x2, apply })
	assert.equal(forgetful.getStats().remembered, 1, 'memory of applied chunks is bounded')
	// the bound counts chunks: the newest chunk is remembered by its id AND its file
	assert.equal((await forgetful.push({ id: 'x2', notification: x2, apply })).status, 'duplicate', 'newest chunk by id')
	assert.equal((await forgetful.push({ id: 'x2-again', notification: { ...x2 }, apply })).status, 'duplicate', 'newest chunk by file')
	assert.equal((await forgetful.push({ id: 'x1', notification: x1, apply })).status, 'applied', 'the oldest chunk was forgotten, id and file together')
	assert.equal(forgetful.getStats().remembered, 1)
	ok('dedupe: by message id and file hash, while held and after applying; bounded memory')
}

// 10 stop: cancels held chunks, waiting producers and retry timers
{
	let calls = 0
	const ev = collect()
	const dl = manualDownload()
	const queue = makeHistoryChunkQueue({
		maxQueued: 2,
		retryDelayMs: 50,
		onEvent: ev.onEvent,
		download: (nt) => {
			if (nt.retry) { calls += 1; return Promise.reject(new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 503 })) }
			return dl.download(nt)
		}
	})
	const retrying = await queue.enqueue({ id: 's1', notification: note(T.PUSH_NAME, 0, { retry: true }), apply() {} })
	const stuck = await queue.enqueue({ id: 's2', notification: note(T.PUSH_NAME, 1), apply() {} })
	const waiting = queue.enqueue({ id: 's3', notification: note(T.PUSH_NAME, 2), apply() {} })
	await sleep(5)
	assert.equal(queue.getStats().retrying, 1)
	queue.stop('test over')
	await assert.rejects(retrying.done, (err) => Rift.isRift(err, 'CANCELLED') && err.message === 'test over')
	await assert.rejects(stuck.done, (err) => Rift.isRift(err, 'CANCELLED'))
	await assert.rejects(waiting, (err) => Rift.isRift(err, 'CANCELLED'))
	await assert.rejects(queue.enqueue({ notification: note(T.PUSH_NAME, 3), apply() {} }), (err) => Rift.isRift(err, 'CANCELLED') && err.operation === 'enqueueHistoryChunk')
	assert.equal(queue.stopped, true)
	assert.equal(ev.of('cancelled').length, 2)
	await sleep(80)
	assert.equal(calls, 1, 'the retry timer was cleared')
	for (const [nt] of dl.pending) dl.finish(nt)
	await queue.idle()
	const stats = queue.getStats()
	assert.deepEqual([stats.held, stats.cancelled, stats.applied, stats.stopped], [0, 2, 0, true], 'a download finishing after stop is dropped')
	queue.stop()
	ok('stop: held chunks, waiting producers and retries cancelled with CANCELLED; idle resolves')
}

// 11 onEvent errors do not break the queue
{
	const queue = makeHistoryChunkQueue({ download: async () => ({}), logger: silent, onEvent: () => { throw new Error('bad listener') } })
	assert.equal((await queue.push({ notification: note(T.RECENT, 0), apply() {} })).status, 'applied')
	ok('a throwing onEvent is logged, not fatal')
}

// 12 processMessage: the same messaging-history.set payload with and without the queue
{
	const sync = proto.HistorySync.create({
		syncType: T.INITIAL_BOOTSTRAP,
		progress: 100,
		conversations: [{ id: '212611111111@s.whatsapp.net', name: 'Amina', messages: [{ message: { key: { remoteJid: '212611111111@s.whatsapp.net', id: 'H1', fromMe: false }, message: { conversation: 'salam' }, messageTimestamp: 1700000000 } }] }],
		pushnames: []
	})
	const inline = deflateSync(proto.HistorySync.encode(sync).finish())
	const historyMessage = (id) => ({
		key: { remoteJid: '212600000000@s.whatsapp.net', fromMe: true, id },
		messageTimestamp: 1700000001,
		message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.HISTORY_SYNC_NOTIFICATION, historySyncNotification: { syncType: T.INITIAL_BOOTSTRAP, chunkOrder: 0, progress: 100, initialHistBootstrapInlinePayload: inline } } }
	})
	const run = async (queue, background = false) => {
		const ev = new EventEmitter()
		const sets = []
		ev.on('messaging-history.set', (payload) => sets.push(payload))
		await processMessage(historyMessage(`HN-${++n}`), {
			shouldProcessHistoryMsg: true,
			ev,
			creds: { me: { id: '212600000000@s.whatsapp.net' }, processedHistoryMessages: [] },
			keyStore: { get: async () => ({}), set: async () => {}, transaction: async (fn) => fn() },
			signalRepository: { lidMapping: { storeLIDPNMappings: async () => {}, getLIDForPN: async () => null, getPNForLID: async () => null } },
			logger: silent,
			options: {},
			getMessage: async () => undefined,
			historyChunkQueue: queue,
			historyChunkBackground: background
		})
		if (queue) await queue.idle()
		return sets
	}
	const download = (nt) => downloadAndProcessHistorySyncNotification(nt, {}, silent)
	const plain = await run(undefined)
	const queued = await run(makeHistoryChunkQueue({ download }))
	const background = await run(makeHistoryChunkQueue({ download }), true)
	assert.equal(plain.length, 1)
	assert.equal(plain[0].messages.length, 1)
	assert.equal(plain[0].isLatest, true)
	assert.deepEqual(queued, plain, 'identical payload through the queue')
	assert.deepEqual(background, plain, 'identical payload in background mode')
	const dedupeQueue = makeHistoryChunkQueue({ download })
	assert.equal((await run(dedupeQueue)).length, 1)
	assert.equal((await run(dedupeQueue)).length, 0, 'the same inline payload redelivered under a new id is applied once')
	ok('processMessage: messaging-history.set unchanged through the queue, redelivery applied once')
}

// 13 the socket: historySyncQueue option, events and stop on end
{
	const auth = () => ({ creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } })
	const sock = makeWASocket({ auth: auth(), autoConnect: false, logger: silent, historySyncQueue: { concurrency: 2, maxQueued: 4 } })
	assert.ok(sock.historySyncQueue, 'sock.historySyncQueue')
	assert.equal(sock.historySyncQueue.getStats().held, 0)
	const off = makeWASocket({ auth: auth(), autoConnect: false, logger: silent, historySyncQueue: false })
	assert.equal(off.historySyncQueue, null, 'historySyncQueue: false turns it off')
	assert.throws(() => makeWASocket({ auth: auth(), autoConnect: false, logger: silent, historySyncQueue: { concurrency: 0 } }), (err) => Rift.isRift(err, 'INVALID_ARGUMENT') && err.field === 'concurrency')
	sock.end(undefined)
	off.end(undefined)
	await sleep(10)
	assert.equal(sock.historySyncQueue.stopped, true, 'stopped with the socket')
	ok('socket: historySyncQueue option, null when off, invalid options rejected, stopped on end')
}

// 14 a gap or a hung earlier chunk never blocks later chunks for good
{
	const dl = manualDownload()
	const applied = []
	const queue = makeHistoryChunkQueue({ download: dl.download, concurrency: 2, maxOrderWaitMs: 20, logger: silent })
	const r0 = note(T.RECENT, 0), r1 = note(T.RECENT, 1)
	const t0 = await queue.enqueue({ notification: r0, apply: () => applied.push(0) })
	const t1 = await queue.enqueue({ notification: r1, apply: () => applied.push(1) })
	dl.finish(r1)
	await sleep(5)
	assert.deepEqual(applied, [], 'chunk 1 first waits for chunk 0')
	await t1.done
	assert.deepEqual(applied, [1], 'then applies once maxOrderWaitMs is over, while chunk 0 still downloads')
	assert.equal(queue.getStats().orderTimeouts, 1)
	dl.finish(r0)
	await t0.done
	assert.deepEqual(applied, [1, 0], 'the late chunk still applies')
	// a chunkOrder that never arrives blocks nothing
	const fast = makeHistoryChunkQueue({ download: async () => ({}) })
	await fast.push({ notification: note(T.FULL, 0), apply() {} })
	const gap = await fast.push({ notification: note(T.FULL, 5), apply() {} })
	assert.equal(gap.status, 'applied', 'chunk 5 applies at once although 1-4 never came')
	assert.equal(fast.getStats().gaps, 1)
	assert.equal(fast.getStats().orderTimeouts, 0)
	// maxOrderWaitMs 0 keeps the strict order
	const strictDl = manualDownload()
	const strict = makeHistoryChunkQueue({ download: strictDl.download, concurrency: 2, maxOrderWaitMs: 0 })
	const s0 = note(T.RECENT, 0), s1 = note(T.RECENT, 1)
	const order = []
	const st0 = await strict.enqueue({ notification: s0, apply: () => order.push(0) })
	const st1 = await strict.enqueue({ notification: s1, apply: () => order.push(1) })
	strictDl.finish(s1)
	await sleep(40)
	assert.deepEqual(order, [], 'no time limit with maxOrderWaitMs 0')
	strictDl.finish(s0)
	await Promise.all([st0.done, st1.done])
	assert.deepEqual(order, [0, 1])
	ok('order: a gap never blocks; a hung earlier chunk holds later ones at most maxOrderWaitMs')
}

// 15 stop: a producer woken for a slot is not admitted after stop; idle ignores dropped downloads
{
	const dl = manualDownload()
	let queue
	queue = makeHistoryChunkQueue({
		download: dl.download,
		maxQueued: 1,
		onEvent: (event) => { if (event.status === 'applied' && event.id === 'w1') queue.stop('socket gone') }
	})
	const a = note(T.PUSH_NAME, 0), b = note(T.PUSH_NAME, 1)
	const ta = await queue.enqueue({ id: 'w1', notification: a, apply() {} })
	const pb = queue.enqueue({ id: 'w2', notification: b, apply() {} })
	await sleep(2)
	assert.equal(queue.getStats().waitingForRoom, 1)
	dl.finish(a) // frees the slot and wakes w2, then stop() runs before w2 takes it
	await ta.done
	await assert.rejects(pb, (err) => Rift.isRift(err, 'CANCELLED') && err.operation === 'enqueueHistoryChunk')
	assert.equal(queue.getStats().held, 0, 'nothing admitted after stop')
	assert.equal(dl.state.calls, 1)

	const hung = makeHistoryChunkQueue({ download: () => new Promise(() => {}) })
	const th = await hung.enqueue({ notification: note(T.RECENT, 0), apply() {} })
	await sleep(2)
	hung.stop()
	await assert.rejects(th.done, (err) => Rift.isRift(err, 'CANCELLED'))
	await hung.idle() // resolves although the dropped download never settles
	assert.throws(() => makeHistoryChunkQueue({ download: async () => ({}) }).stop('x', 1), (err) => Rift.isRift(err, 'INVALID_ARGUMENT') && err.field === 'options' && err.operation === 'stopHistoryChunkQueue')
	ok('stop: no admission after stop for a woken producer; idle does not wait for dropped downloads')
}

// 16 stop with finishInFlight (the socket's way): in-flight chunks are applied, the rest cancelled
{
	const dl = manualDownload()
	const applied = []
	const ev = collect()
	const queue = makeHistoryChunkQueue({ download: dl.download, concurrency: 1, onEvent: ev.onEvent })
	const a = note(T.RECENT, 0), b = note(T.RECENT, 1)
	const ta = await queue.enqueue({ id: 'i1', notification: a, apply: () => applied.push('a') })
	const tb = await queue.enqueue({ id: 'i2', notification: b, apply: () => applied.push('b') })
	await sleep(2)
	assert.equal(queue.getStats().downloading, 1)
	queue.stop('the socket ended', { finishInFlight: true })
	await assert.rejects(tb.done, (err) => Rift.isRift(err, 'CANCELLED'), 'a chunk not yet downloading is cancelled')
	let idle = false
	const idlePromise = queue.idle().then(() => { idle = true })
	await sleep(2)
	assert.equal(idle, false, 'idle waits for the chunk still downloading')
	dl.finish(a)
	assert.equal((await ta.done).status, 'applied', 'the chunk downloading when the socket ended is still applied')
	await idlePromise
	assert.deepEqual(applied, ['a'])
	assert.equal(dl.state.calls, 1, 'no new download after stop')

	// a failing in-flight download is not retried after stop
	let calls = 0
	const flaky = makeHistoryChunkQueue({ retryDelayMs: 1, download: async () => { calls += 1; await sleep(5); throw new Rift('MEDIA_DOWNLOAD_FAILED', 'x', { statusCode: 503 }) } })
	const tf = await flaky.enqueue({ notification: note(T.RECENT, 0), apply() {} })
	flaky.stop('end', { finishInFlight: true })
	await assert.rejects(tf.done, (err) => Rift.isRift(err, 'MEDIA_DOWNLOAD_FAILED'))
	assert.equal(calls, 1)

	// processMessage: the socket ends while a chunk downloads; messaging-history.set still comes and processMessage resolves
	const pdl = manualDownload()
	const pq = makeHistoryChunkQueue({ download: pdl.download })
	const emitter = new EventEmitter()
	const sets = []
	emitter.on('messaging-history.set', (payload) => sets.push(payload))
	const hist = { syncType: T.RECENT, chunkOrder: 3, fileEncSha256: Buffer.from('mid-sync'), directPath: '/x', mediaKey: Buffer.alloc(32) }
	const running = processMessage({
		key: { remoteJid: '212600000000@s.whatsapp.net', fromMe: true, id: 'MID-SYNC' },
		messageTimestamp: 1700000002,
		message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.HISTORY_SYNC_NOTIFICATION, historySyncNotification: hist } }
	}, {
		shouldProcessHistoryMsg: true,
		ev: emitter,
		creds: { me: { id: '212600000000@s.whatsapp.net' }, processedHistoryMessages: [] },
		keyStore: { get: async () => ({}), set: async () => {}, transaction: async (fn) => fn() },
		signalRepository: { lidMapping: { storeLIDPNMappings: async () => {}, getLIDForPN: async () => null, getPNForLID: async () => null } },
		logger: silent,
		options: {},
		getMessage: async () => undefined,
		historyChunkQueue: pq
	})
	await sleep(2)
	pq.stop('the socket ended', { finishInFlight: true })
	const [notification] = pdl.pending.keys()
	pdl.finish(notification, { chats: [], contacts: [], messages: [{ key: { id: 'H9' } }], lidPnMappings: [] })
	await running
	assert.equal(sets.length, 1, 'the chunk downloading when the socket ended is emitted')
	assert.equal(sets[0].chunkOrder, 3)
	ok('stop with finishInFlight: in-flight chunks applied without retries, the rest cancelled, processMessage resolves')
}

// 17 the socket option is validated
{
	const auth = () => ({ creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } })
	assert.throws(() => makeWASocket({ auth: auth(), autoConnect: false, logger: silent, historySyncQueue: true }), (err) => Rift.isRift(err, 'INVALID_ARGUMENT') && err.field === 'historySyncQueue' && err.operation === 'makeWASocket')
	assert.throws(() => makeWASocket({ auth: auth(), autoConnect: false, logger: silent, historySyncQueue: { background: 'yes' } }), (err) => Rift.isRift(err, 'INVALID_ARGUMENT') && err.field === 'background' && err.operation === 'makeWASocket')
	ok('socket: historySyncQueue must be an object or false, background a boolean')
}

console.log('ALL PASS history-chunk-queue')
process.exit(0)
