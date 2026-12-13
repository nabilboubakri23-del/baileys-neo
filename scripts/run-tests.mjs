// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Runs every test suite in its own Node.js process, one after another, and reports each one with
// its time. A failing suite does not stop the others; the exit code is 1 when any suite failed.
//
//   npm test                       every suite
//   npm test -- message-pipeline   only the suites whose names contain one of the words
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Every suite, in the order they run. test/repo-hygiene.test.mjs checks that none is missing. */
export const SUITES = [
	'baileys-compat',
	'lazy-wasm',
	'sqlite-auth-state',
	'single-file-auth-state',
	'media-image',
	'logger',
	'optional-audio',
	'media-engine',
	'outbound-scheduler',
	'media-matrix',
	'socket-health',
	'message-inspector',
	'message-compat',
	'plugins',
	'ffmpeg',
	'message-features',
	'interactive-biz',
	'commerce-replies',
	'security-compat',
	'noise-certificate-security',
	'protocol-compat',
	'message-pipeline',
	'rich-message-values',
	'code-tokenizer-parity',
	'lid-pn',
	'lid-mapping-hosted',
	'lid-mapping-device-zero',
	'packaging',
	'rich',
	'in-memory-store',
	'lid-pn-stability',
	'newsletter-media',
	'library-fixes',
	'library-hardening',
	'rift',
	'feature-inventory',
	'repo-hygiene',
	'connection-api',
	'messaging-api',
	'groups-api',
	'ai-groups',
	'interop',
	'usernames',
	'ios-compat',
	'group-status',
	'chat-theme',
	'hd-poll-helpers',
	'view-once',
	'start-pairing',
	'payments',
	'history-chunk-queue',
	'sound-sticker',
	'report',
	'account-api',
	'channels-api',
	'media-api',
	'auth-api',
	'database-api',
	'interactive-api',
	'plugins-api',
	'monitoring-api',
	'advanced-api',
	'compatibility-api',
	'banner',
	'session-cleanup',
	'upstream-7-2-1'
]

const root = fileURLToPath(new URL('..', import.meta.url))

const run = (suite) => new Promise((resolve) => {
	const started = process.hrtime.bigint()
	const child = spawn(process.execPath, [`test/${suite}.test.mjs`], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
	let output = ''
	child.stdout.on('data', (chunk) => (output += chunk))
	child.stderr.on('data', (chunk) => (output += chunk))
	child.on('close', (code, signal) => {
		const seconds = Number(process.hrtime.bigint() - started) / 1e9
		resolve({ suite, passed: code === 0, code: code ?? signal, seconds, output })
	})
})

const main = async () => {
	const filters = process.argv.slice(2)
	const onDisk = readdirSync(new URL('../test', import.meta.url)).filter((name) => name.endsWith('.test.mjs')).map((name) => name.slice(0, -'.test.mjs'.length))
	const unlisted = onDisk.filter((suite) => !SUITES.includes(suite))
	if (unlisted.length) {
		process.stdout.write(`not listed in scripts/run-tests.mjs: ${unlisted.join(', ')}\n`)
		process.exitCode = 1
		return
	}
	const selected = filters.length ? SUITES.filter((suite) => filters.some((word) => suite.includes(word))) : SUITES
	const results = []
	for (const suite of selected) {
		const result = await run(suite)
		results.push(result)
		const status = result.passed ? 'PASS' : 'FAIL'
		process.stdout.write(`${status} ${suite.padEnd(24)} ${result.seconds.toFixed(1).padStart(6)} s\n`)
		if (!result.passed) process.stdout.write(`${result.output.trimEnd()}\n\n`)
	}
	const failed = results.filter((result) => !result.passed)
	const total = results.reduce((sum, result) => sum + result.seconds, 0)
	process.stdout.write(`\n${results.length - failed.length}/${results.length} suites passed in ${total.toFixed(1)} s\n`)
	if (failed.length) {
		process.stdout.write(`failed: ${failed.map((result) => result.suite).join(', ')}\n`)
		process.exitCode = 1
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
