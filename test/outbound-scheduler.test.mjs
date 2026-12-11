// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import assert from 'node:assert/strict'
import { createOutboundSendScheduler, Rift } from '../src/index.js'

const ok = message => process.stdout.write(`✓ ${message}\n`)
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const deferred = () => {
	let resolve
	let reject
	const promise = new Promise((yes, no) => { resolve = yes; reject = no })
	return { promise, resolve, reject }
}

// Validate public API inputs before any work can be queued.
assert.throws(() => createOutboundSendScheduler({}), error => error instanceof Rift && error.is('INVALID_ARGUMENT'))
assert.throws(() => createOutboundSendScheduler({ sendMessage() {} }, { maxConcurrent: 0 }), error => error instanceof Rift && error.is('INVALID_ARGUMENT'))
assert.throws(() => createOutboundSendScheduler({ sendMessage() {} }, { minIntervalMs: -1 }), error => error instanceof Rift && error.is('INVALID_ARGUMENT'))
ok('factory and configuration validation use Rift errors')

// Different chats run concurrently, while each chat remains strictly FIFO. A blocked chat
// does not head-of-line block another chat from using the available concurrency slot.
{
	const starts = []
	const pending = new Map()
	const sock = {
		sendMessage(jid, content) {
			starts.push([jid, content.text])
			const task = deferred()
			pending.set(content.text, task)
			return task.promise
		}
	}
	const scheduler = createOutboundSendScheduler(sock, { maxConcurrent: 2, maxQueueSize: 10 })
	const sends = [
		scheduler.send('chat-a', { text: 'a1' }),
		scheduler.send('chat-a', { text: 'a2' }),
		scheduler.send('chat-b', { text: 'b1' }),
		scheduler.send('chat-c', { text: 'c1' })
	]
	await tick()
	assert.deepEqual(starts, [['chat-a', 'a1'], ['chat-b', 'b1']])
	pending.get('b1').resolve({ key: { id: 'b1' } })
	await tick()
	assert.deepEqual(starts[2], ['chat-c', 'c1'], 'an independent chat can use the newly free slot')
	pending.get('c1').resolve({ key: { id: 'c1' } })
	pending.get('a1').resolve({ key: { id: 'a1' } })
	await tick()
	assert.deepEqual(starts.at(-1), ['chat-a', 'a2'], 'the next message to chat-a starts only after a1 completes')
	pending.get('a2').resolve({ key: { id: 'a2' } })
	assert.deepEqual(await Promise.all(sends), [
		{ key: { id: 'a1' } }, { key: { id: 'a2' } }, { key: { id: 'b1' } }, { key: { id: 'c1' } }
	])
	await scheduler.close({ drain: true })
	assert.equal(scheduler.snapshot().completed, 4)
	ok('cross-chat concurrency and same-chat FIFO')
}

// A configurable global spacing interval limits start rate without altering sendMessage itself.
{
	const started = []
	const scheduler = createOutboundSendScheduler({
		sendMessage: async (jid, content) => {
			started.push({ jid, text: content.text, at: Date.now() })
			return { key: { id: content.text } }
		}
	}, { maxConcurrent: 3, minIntervalMs: 20, onEvent: async () => { throw new Error('metrics sink') } })
	const results = await Promise.all([
		scheduler.send('chat-a', { text: 'one' }),
		scheduler.send('chat-b', { text: 'two' }),
		scheduler.send('chat-c', { text: 'three' })
	])
	assert.equal(results.length, 3)
	assert.equal(started.length, 3)
	assert.ok(started[1].at - started[0].at >= 15, 'minimum spacing applies to starts across chats')
	assert.ok(started[2].at - started[1].at >= 15)
	scheduler.configure({ minIntervalMs: 0, maxConcurrent: 2 })
	assert.equal(scheduler.snapshot().minIntervalMs, 0)
	await scheduler.close()
	ok('runtime speed control, interval pacing and non-blocking async metrics hooks')
}

// Waiting capacity is bounded. The in-flight item is not counted as waiting capacity.
{
	const current = deferred()
	const scheduler = createOutboundSendScheduler({ sendMessage: () => current.promise }, { maxConcurrent: 1, maxQueueSize: 1 })
	const first = scheduler.send('chat-a', { text: 'in-flight' })
	await tick()
	const second = scheduler.send('chat-b', { text: 'queued' })
	await assert.rejects(scheduler.send('chat-c', { text: 'overflow' }), error => {
		assert.ok(error instanceof Rift)
		assert.ok(error.is('SCHEDULER_QUEUE_FULL'))
		assert.equal(error.data.queueSize, 1)
		return true
	})
	assert.equal(scheduler.snapshot().rejected, 1)
	current.resolve({ key: { id: 'done' } })
	await Promise.all([first, second])
	await scheduler.close()
	ok('bounded queue applies explicit local backpressure')
}

// Failed socket sends reject with the original error and must not stall later work.
{
	const asyncError = new Error('async transport failure')
	const syncError = new Error('sync transport failure')
	const scheduler = createOutboundSendScheduler({
		sendMessage(jid, content) {
			if (content.text === 'async-failure') return Promise.reject(asyncError)
			if (content.text === 'sync-failure') throw syncError
			return Promise.resolve({ key: { id: content.text } })
		}
	}, { maxConcurrent: 1 })
	const asyncFailure = scheduler.send('chat-a', { text: 'async-failure' })
	const afterAsyncFailure = scheduler.send('chat-a', { text: 'after-async-failure' })
	await assert.rejects(asyncFailure, error => error === asyncError)
	assert.deepEqual(await afterAsyncFailure, { key: { id: 'after-async-failure' } })
	const syncFailure = scheduler.send('chat-a', { text: 'sync-failure' })
	const afterSyncFailure = scheduler.send('chat-a', { text: 'after-sync-failure' })
	await assert.rejects(syncFailure, error => error === syncError)
	assert.deepEqual(await afterSyncFailure, { key: { id: 'after-sync-failure' } })
	assert.equal(scheduler.snapshot().failed, 2)
	assert.equal(scheduler.snapshot().completed, 2)
	await scheduler.close({ drain: true })
	ok('async and synchronous send failures preserve errors and release the queue')
}

// Pause and resume are reversible; close without draining discards queued messages with a Rift.
{
	const current = deferred()
	const started = []
	const scheduler = createOutboundSendScheduler({
		sendMessage: async (jid, content) => {
			started.push(content.text)
			return content.text === 'active' ? current.promise : { key: { id: content.text } }
		}
	}, { maxConcurrent: 1 })
	scheduler.pause()
	const active = scheduler.send('chat-a', { text: 'active' })
	const queued = scheduler.send('chat-b', { text: 'queued' })
	assert.equal(scheduler.snapshot().queueSize, 2)
	scheduler.resume()
	await tick()
	assert.deepEqual(started, ['active'])
	const close = scheduler.close()
	await assert.rejects(queued, error => error instanceof Rift && error.is('CANCELLED'))
	current.resolve({ key: { id: 'active' } })
	await Promise.all([active, close])
	assert.equal(scheduler.snapshot().closed, true)
	assert.equal(scheduler.snapshot().discarded, 1)
	await assert.rejects(scheduler.send('chat-c', { text: 'late' }), error => error instanceof Rift && error.is('CONNECTION_CLOSED'))
	ok('pause/resume and close-with-discard have explicit lifecycle behavior')
}

// Graceful close unpauses and drains queued messages before resolving.
{
	const sent = []
	const scheduler = createOutboundSendScheduler({
		sendMessage: async (jid, content) => {
			sent.push(content.text)
			return { key: { id: content.text } }
		}
	}, { maxConcurrent: 1 })
	scheduler.pause()
	const a = scheduler.send('chat-a', { text: 'a' })
	const b = scheduler.send('chat-b', { text: 'b' })
	const close = scheduler.close({ drain: true })
	await Promise.all([a, b, close])
	assert.deepEqual(sent, ['a', 'b'])
	assert.equal(scheduler.snapshot().discarded, 0)
	ok('close-with-drain flushes pending work before shutdown')
}
