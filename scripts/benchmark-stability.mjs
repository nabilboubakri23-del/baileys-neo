// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.6: repeatable performance and retained-memory benchmarks with a checked-in baseline.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import {
	generateWAMessage,
	makeInMemoryStore,
	makeLtHashGenerator,
	newLTHashState,
	proto,
	Rift
} from '../src/index.js'

const baselinePath = new URL('../benchmarks/stability-baseline.json', import.meta.url)
const rounds = 5
const iterations = 200
const errorIterations = 10000
const maximumSlowdown = 6
const storeLimit = 500
const chat = '212600000001@s.whatsapp.net'
const silentLogger = { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }

if (typeof globalThis.gc !== 'function') {
	throw new Error('Run with --expose-gc (npm run benchmark:stability) so retained memory is measured consistently.')
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const messageOptions = { userJid: chat, upload: async () => { throw new Error('text benchmark must not upload media') } }
const message = await generateWAMessage(chat, { text: 'Baileys-Neo 3.6 stability benchmark' }, messageOptions)
const encoded = proto.WebMessageInfo.encode(message).finish()

const operations = [
	{
		name: 'message-build',
		description: 'generateWAMessage(text), before network relay',
		iterationCount: iterations,
		run: () => generateWAMessage(chat, { text: 'Baileys-Neo 3.6 stability benchmark' }, messageOptions)
	},
	{
		name: 'protobuf-decode',
		description: 'decode one generated WebMessageInfo',
		iterationCount: iterations,
		run: () => proto.WebMessageInfo.decode(encoded)
	},
	{
		name: 'app-state-lthash',
		description: 'mix 32 SET mutations and finish one LTHash batch',
		iterationCount: 40,
		run: () => {
			const generator = makeLtHashGenerator(newLTHashState())
			for (let index = 0; index < 32; index++) {
				generator.mix({
					indexMac: Buffer.alloc(32, index),
					valueMac: Buffer.alloc(32, index + 1),
					operation: proto.SyncdMutation.SyncdOperation.SET
				})
			}
			return generator.finish()
		}
	},
	{
		name: 'rift-throw-catch',
		description: 'construct, throw and catch one Rift',
		iterationCount: errorIterations,
		run: () => {
			try {
				throw new Rift('INTERNAL')
			} catch (error) {
				return error
			}
		}
	},
	{
		name: 'error-throw-catch',
		description: 'construct, throw and catch one plain Error',
		iterationCount: errorIterations,
		run: () => {
			try {
				throw new Error('foreign')
			} catch (error) {
				return error
			}
		}
	},
	{
		name: 'rift-from-foreign',
		description: 'convert one foreign Error with Rift.from()',
		iterationCount: errorIterations,
		run: () => Rift.from(new Error('foreign'))
	}
]

const storeEvents = new EventEmitter()
const store = makeInMemoryStore({ logger: silentLogger, maxMessagesPerChat: storeLimit })
store.bind(storeEvents)
let sequence = 0
const storeOperation = () => {
	const id = String(++sequence).padStart(12, '0')
	storeEvents.emit('messages.upsert', {
		type: 'notify',
		messages: [{ key: { remoteJid: chat, id, fromMe: false }, messageTimestamp: sequence, message: { conversation: `message ${id}` } }]
	})
}
operations.push({
	name: 'store-upsert',
	description: 'insert one message into a bounded in-memory store',
	iterationCount: iterations,
	run: storeOperation
})

for (const operation of operations) {
	for (let i = 0; i < 25; i++) await operation.run()
	const samples = []
	for (let round = 0; round < rounds; round++) {
		const started = performance.now()
		for (let i = 0; i < operation.iterationCount; i++) await operation.run()
		samples.push((performance.now() - started) / operation.iterationCount)
	}
	operation.medianMsPerOperation = median(samples)
}

// Measure only the post-GC heap delta of a fresh bounded store, not Node's loaded baseline.
const memoryEvents = new EventEmitter()
const memoryStore = makeInMemoryStore({ logger: silentLogger, maxMessagesPerChat: storeLimit })
memoryStore.bind(memoryEvents)
globalThis.gc()
const heapBefore = process.memoryUsage().heapUsed
for (let index = 0; index < storeLimit * 3; index++) {
	const id = String(index + 1).padStart(12, '0')
	memoryEvents.emit('messages.upsert', {
		type: 'notify',
		messages: [{ key: { remoteJid: chat, id, fromMe: false }, messageTimestamp: index + 1, message: { conversation: `message ${id}` } }]
	})
}
assert.equal(memoryStore.stats().messages, storeLimit, 'bounded store retains no more than its configured limit')
globalThis.gc()
const heapBytesPerRetainedMessage = Math.max(1, Math.ceil((process.memoryUsage().heapUsed - heapBefore) / memoryStore.stats().messages))

const result = {
	schemaVersion: 1,
	author: 'NABIL (NEO)',
	capturedAt: new Date().toISOString(),
	node: process.version,
	platform: `${process.platform}-${process.arch}`,
	storeLimit,
	heapBytesPerRetainedMessage,
	operations: Object.fromEntries(operations.map(({ name, description, iterationCount, medianMsPerOperation }) => [name, {
		description,
		iterationCount,
		medianMsPerOperation: Number(medianMsPerOperation.toFixed(6))
	}]))
}

if (process.argv.includes('--write-baseline')) {
	await mkdir(new URL('../benchmarks/', import.meta.url), { recursive: true })
	await writeFile(baselinePath, `${JSON.stringify({ ...result, maximumSlowdown }, null, 2)}\n`)
	console.log(`Updated ${fileURLToPath(baselinePath)}`)
} else {
	const baseline = JSON.parse(await readFile(baselinePath, 'utf8'))
	assert.equal(baseline.schemaVersion, result.schemaVersion, 'baseline schema matches benchmark')
	assert.equal(baseline.storeLimit, storeLimit, 'baseline store limit matches benchmark')
	for (const [name, actual] of Object.entries(result.operations)) {
		const expected = baseline.operations[name]?.medianMsPerOperation
		assert.ok(Number.isFinite(expected) && expected > 0, `baseline includes a positive value for ${name}`)
		const ratio = actual.medianMsPerOperation / expected
		console.log(`${name.padEnd(20)} ${actual.medianMsPerOperation.toFixed(6)} ms/op (baseline ${expected.toFixed(6)}; ${ratio.toFixed(2)}x)`)
		assert.ok(ratio <= (baseline.maximumSlowdown ?? maximumSlowdown), `${name} regressed ${ratio.toFixed(2)}x; limit is ${baseline.maximumSlowdown ?? maximumSlowdown}x`)
	}
	const memoryRatio = heapBytesPerRetainedMessage / baseline.heapBytesPerRetainedMessage
	console.log(`store-memory         ${heapBytesPerRetainedMessage} bytes/retained message (baseline ${baseline.heapBytesPerRetainedMessage}; ${memoryRatio.toFixed(2)}x)`)
	assert.ok(memoryRatio <= (baseline.maximumSlowdown ?? maximumSlowdown), `retained memory regressed ${memoryRatio.toFixed(2)}x`)
}

console.log(`Stability benchmark complete on ${process.version}; store retains ${memoryStore.stats().messages}/${storeLimit} messages.`)
