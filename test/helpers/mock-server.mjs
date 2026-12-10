// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Mock WhatsApp server for API tests. Builds a real socket with makeWASocket (autoConnect off),
// captures every stanza the socket sends as a decoded BinaryNode, and answers queries with
// nodes the test supplies. No network, no pairing.
import makeWASocket, { ensureCrypto, initAuthCreds } from '../../src/index.js'
import { decodeBinaryNode } from '../../src/WABinary/index.js'

await ensureCrypto()

export const silentLogger = {
	level: 'silent',
	trace() {},
	debug() {},
	info() {},
	warn() {},
	error() {},
	child() {
		return this
	}
}

export const ME = '212600000001:7@s.whatsapp.net'
export const ME_LID = '100000000001:7@lid'

/** Collects log calls by level, for tests that assert on warnings. */
export const recordingLogger = () => {
	const records = []
	const logger = {
		level: 'trace',
		records,
		child() {
			return logger
		}
	}
	for (const level of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) {
		logger[level] = (...args) => records.push({ level, args })
	}
	return logger
}

const stripFrame = (bytes) => {
	let frame = bytes
	if (frame[0] === 0x57 && frame[1] === 0x41) frame = frame.subarray(4) // noise intro header
	return frame.subarray(3) // 3-byte length prefix
}

/**
 * @param {object} [options]
 * @param {(node: import('../../src/index.js').BinaryNode) => any} [options.respond]
 *   Called for every stanza sent. Return a BinaryNode (or array of nodes) to answer an iq
 *   with that content; return a full node with tag 'iq' to send it as is; return undefined
 *   to leave the stanza unanswered (use `reply` later).
 * @param {object} [options.config] Extra makeWASocket config.
 * @param {boolean} [options.registered] Give the socket a signed-in user (default true).
 */
export const createMockServer = (options = {}) => {
	const { respond, config = {}, registered = true } = options
	const creds = initAuthCreds()
	if (registered) {
		creds.me = { id: ME, lid: ME_LID, name: 'Neo Test' }
		creds.registered = true
	}
	const store = {}
	const keys = {
		get: async (type, ids) => Object.fromEntries(ids.filter((id) => store[`${type}-${id}`] !== undefined).map((id) => [id, store[`${type}-${id}`]])),
		set: async (data) => {
			for (const type in data) for (const id in data[type]) store[`${type}-${id}`] = data[type][id]
		}
	}
	const sock = makeWASocket({
		auth: { creds, keys },
		autoConnect: false,
		logger: silentLogger,
		globalPlugins: false,
		defaultQueryTimeoutMs: 2_000,
		...config
	})
	/** @type {any[]} */
	const sent = []
	const waiters = []
	const pending = []
	sock.ws.socket = {
		readyState: 1,
		send(data, callback) {
			pending.push(
				decodeBinaryNode(stripFrame(Buffer.from(data))).then((node) => {
					sent.push(node)
					const waiter = waiters.shift()
					if (waiter) waiter(node)
					if (respond) {
						const answer = respond(node)
						if (answer !== undefined) server.reply(node, answer)
					}
				})
			)
			callback?.()
		},
		close() {
			this.readyState = 3
		},
		terminate() {
			this.readyState = 3
		},
		removeAllListeners() {},
		on() {},
		once() {},
		off() {}
	}
	const server = {
		sock,
		creds,
		sent,
		/** Resolves with the next stanza the socket sends (or one already sent and not yet taken). */
		next(timeoutMs = 1_000) {
			return new Promise((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('mock server: no stanza sent')), timeoutMs)
				waiters.push((node) => {
					clearTimeout(timer)
					resolve(node)
				})
			})
		},
		/** Answers a sent iq. `answer` is content (node or nodes), or a complete iq node. */
		reply(node, answer) {
			const id = node.attrs.id
			const response =
				answer && !Array.isArray(answer) && answer.tag === 'iq'
					? { ...answer, attrs: { id, from: node.attrs.to, ...answer.attrs } }
					: { tag: 'iq', attrs: { id, type: 'result', from: node.attrs.to || 's.whatsapp.net' }, content: answer === null ? undefined : [].concat(answer) }
			setImmediate(() => sock.ws.emit(`TAG:${id}`, response))
		},
		/** Answers a sent iq with a WhatsApp error node. */
		replyError(node, code, text = 'error') {
			server.reply(node, { tag: 'iq', attrs: { type: 'error' }, content: [{ tag: 'error', attrs: { code: String(code), text } }] })
		},
		/** Waits until every stanza sent so far is decoded. */
		async flush() {
			await Promise.all(pending)
			await new Promise((resolve) => setImmediate(resolve))
		},
		async close() {
			sock.ws.socket.readyState = 3
			try {
				await sock.end?.(undefined)
			} catch {
				// test teardown: the socket was never opened
			}
		}
	}
	return server
}

/** Runs `call` and answers its first stanza with `answer`; returns [result, sentNode]. */
export const roundTrip = async (server, call, answer) => {
	const nextNode = server.next()
	const resultPromise = Promise.resolve().then(call)
	const node = await nextNode
	if (answer !== undefined) server.reply(node, answer)
	return [await resultPromise, node]
}
