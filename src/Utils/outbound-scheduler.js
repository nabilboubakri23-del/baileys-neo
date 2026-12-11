// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js'

const DEFAULTS = Object.freeze({ maxConcurrent: 4, minIntervalMs: 0, maxQueueSize: 1000 })
const MAX_CONCURRENCY = 256
const MAX_TIMER_MS = 2_147_483_647

const validateConfig = (input, base, operation) => {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw new Rift('INVALID_ARGUMENT', 'Scheduler options must be an object', { operation, field: 'options' })
	}
	const allowed = new Set(['maxConcurrent', 'minIntervalMs', 'maxQueueSize', 'onEvent'])
	for (const key of Object.keys(input)) {
		if (!allowed.has(key)) throw new Rift('INVALID_ARGUMENT', `Unknown scheduler option: ${key}`, { operation, field: key })
	}
	const next = { ...base }
	for (const key of ['maxConcurrent', 'minIntervalMs', 'maxQueueSize']) {
		if (!Object.hasOwn(input, key)) continue
		const value = input[key]
		if (!Number.isSafeInteger(value)) {
			throw new Rift('INVALID_ARGUMENT', `${key} must be an integer`, { operation, field: key })
		}
		if (key === 'maxConcurrent' && (value < 1 || value > MAX_CONCURRENCY)) {
			throw new Rift('INVALID_ARGUMENT', `maxConcurrent must be between 1 and ${MAX_CONCURRENCY}`, { operation, field: key })
		}
		if (key === 'minIntervalMs' && (value < 0 || value > MAX_TIMER_MS)) {
			throw new Rift('INVALID_ARGUMENT', `minIntervalMs must be between 0 and ${MAX_TIMER_MS}`, { operation, field: key })
		}
		if (key === 'maxQueueSize' && value < 1) {
			throw new Rift('INVALID_ARGUMENT', 'maxQueueSize must be a positive integer', { operation, field: key })
		}
		next[key] = value
	}
	if (Object.hasOwn(input, 'onEvent')) {
		if (input.onEvent !== undefined && typeof input.onEvent !== 'function') {
			throw new Rift('INVALID_ARGUMENT', 'onEvent must be a function', { operation, field: 'onEvent' })
		}
		next.onEvent = input.onEvent
	}
	return next
}

/**
 * Build an opt-in outbound message scheduler around a Baileys-Neo socket.
 * It bounds queued work, preserves FIFO order within each jid, and allows independent
 * chats to send concurrently. It does not change sock.sendMessage or bypass WhatsApp limits.
 */
export const createOutboundSendScheduler = (sock, options = {}) => {
	if (!sock || typeof sock.sendMessage !== 'function') {
		throw new Rift('INVALID_ARGUMENT', 'createOutboundSendScheduler requires a socket with sendMessage()', { operation: 'createOutboundSendScheduler', field: 'sock' })
	}
	const config = validateConfig(options, { ...DEFAULTS }, 'createOutboundSendScheduler')
	const queue = []
	const activeJids = new Set()
	const idleWaiters = new Set()
	const stats = { accepted: 0, started: 0, completed: 0, failed: 0, rejected: 0, discarded: 0 }
	let inFlight = 0
	let lastStartedAt
	let timer
	let paused = false
	let accepting = true
	let closed = false
	let closeMode
	let closePromise
	let controller

	const emit = event => {
		try {
			const result = config.onEvent?.({ ...event, queueSize: queue.length, inFlight })
			if (result && typeof result.then === 'function') Promise.resolve(result).catch(() => {})
		}
		catch {
			// Metrics and logging hooks must not affect message delivery.
		}
	}
	const clearTimer = () => {
		if (timer !== undefined) clearTimeout(timer)
		timer = undefined
	}
	const waitUntilIdle = () => {
		if (queue.length === 0 && inFlight === 0) return Promise.resolve()
		return new Promise(resolve => idleWaiters.add(resolve))
	}
	const settleIdle = () => {
		if (queue.length !== 0 || inFlight !== 0) return
		for (const resolve of idleWaiters) resolve()
		idleWaiters.clear()
	}
	const schedulePump = delayMs => {
		if (timer !== undefined || paused || closed || closeMode === 'discard') return
		timer = setTimeout(() => {
			timer = undefined
			pump()
		}, delayMs)
	}
	const start = task => {
		const startedAt = Date.now()
		lastStartedAt = startedAt
		inFlight++
		activeJids.add(task.jid)
		stats.started++
		emit({ stage: 'started', jid: task.jid })
		Promise.resolve()
			.then(() => sock.sendMessage(task.jid, task.content, task.options))
			.then(result => {
				stats.completed++
			emit({ stage: 'completed', jid: task.jid, durationMs: Date.now() - startedAt })
			task.resolve(result)
			}, error => {
				stats.failed++
				emit({ stage: 'failed', jid: task.jid, durationMs: Date.now() - startedAt, error })
				task.reject(error)
			})
			.finally(() => {
				inFlight--
				activeJids.delete(task.jid)
				pump()
				settleIdle()
			})
	}
	function pump() {
		if (paused || closed || closeMode === 'discard') return
		while (inFlight < config.maxConcurrent && queue.length > 0) {
			if (config.minIntervalMs > 0 && lastStartedAt !== undefined) {
				const waitMs = config.minIntervalMs - (Date.now() - lastStartedAt)
				if (waitMs > 0) {
					schedulePump(waitMs)
					break
				}
			}
			// Skip an earlier item only while its own chat is in flight. This preserves
			// same-chat ordering without blocking ready work for unrelated chats.
			const index = queue.findIndex(task => !activeJids.has(task.jid))
			if (index < 0) break
			const [task] = queue.splice(index, 1)
			start(task)
		}
		settleIdle()
	}
	const rejectQueued = () => {
		const pending = queue.splice(0)
		for (const task of pending) {
			stats.discarded++
			emit({ stage: 'discarded', jid: task.jid })
			task.reject(new Rift('CANCELLED', 'Outbound message was discarded because the scheduler closed', { operation: 'outboundScheduler.close' }))
		}
	}

	controller = Object.freeze({
		/** Enqueue a single-chat send. The returned promise settles with sock.sendMessage. */
		send(jid, content, options = {}) {
			if (!accepting) {
				stats.rejected++
				return Promise.reject(new Rift('CONNECTION_CLOSED', 'Outbound send scheduler is closed', { operation: 'outboundScheduler.send' }))
			}
			if (typeof jid !== 'string' || jid.length === 0) {
				return Promise.reject(new Rift('INVALID_ARGUMENT', 'jid must be a non-empty string', { operation: 'outboundScheduler.send', field: 'jid' }))
			}
			if (queue.length >= config.maxQueueSize) {
				stats.rejected++
				return Promise.reject(new Rift('SCHEDULER_QUEUE_FULL', `Outbound queue is full (${config.maxQueueSize} waiting messages)`, {
					data: { queueSize: queue.length, maxQueueSize: config.maxQueueSize },
					operation: 'outboundScheduler.send',
					field: 'queue'
				}))
			}
			return new Promise((resolve, reject) => {
				queue.push({ jid, content, options, resolve, reject })
				stats.accepted++
				emit({ stage: 'queued', jid })
				pump()
			})
		},
		/** Change pacing or capacity without replacing the scheduler. Existing work is kept. */
		configure(patch) {
			if (!accepting) throw new Rift('CONNECTION_CLOSED', 'Outbound send scheduler is closed', { operation: 'outboundScheduler.configure' })
			const next = validateConfig(patch, config, 'outboundScheduler.configure')
			Object.assign(config, next)
			clearTimer()
			emit({ stage: 'configured', maxConcurrent: config.maxConcurrent, minIntervalMs: config.minIntervalMs, maxQueueSize: config.maxQueueSize })
			pump()
			return controller
		},
		/** Stop starting queued sends; in-flight sends finish normally. */
		pause() {
			if (!closed && closeMode === undefined) {
				paused = true
				clearTimer()
				emit({ stage: 'paused' })
			}
			return controller
		},
		/** Resume queued work. */
		resume() {
			if (!closed && closeMode === undefined) {
				paused = false
				emit({ stage: 'resumed' })
				pump()
			}
			return controller
		},
		/** Resolve when all queued and in-flight sends have settled. */
		drain() {
			return waitUntilIdle()
		},
		/** Stop accepting work; drain queued messages or discard them, then wait for active sends. */
		close(options = {}) {
			if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).some(key => key !== 'drain')) {
				throw new Rift('INVALID_ARGUMENT', 'close options must be an object containing only drain', { operation: 'outboundScheduler.close', field: 'options' })
			}
			const { drain = false } = options
			if (typeof drain !== 'boolean') throw new Rift('INVALID_ARGUMENT', 'drain must be a boolean', { operation: 'outboundScheduler.close', field: 'drain' })
			if (closePromise) return closePromise
			accepting = false
			closeMode = drain ? 'drain' : 'discard'
			if (drain) {
				paused = false
				clearTimer()
				pump()
			}
			else {
				clearTimer()
				rejectQueued()
				settleIdle()
			}
			closePromise = waitUntilIdle().then(() => {
				closed = true
				closeMode = 'closed'
				emit({ stage: 'closed', discarded: stats.discarded })
			})
			return closePromise
		},
		/** Current queue state and lifetime counters. */
		snapshot() {
			return Object.freeze({
				queueSize: queue.length,
				inFlight,
				activeChats: activeJids.size,
				paused,
				accepting,
				closed,
				maxConcurrent: config.maxConcurrent,
				minIntervalMs: config.minIntervalMs,
				maxQueueSize: config.maxQueueSize,
				...stats
			})
		}
	})
	return controller
}
