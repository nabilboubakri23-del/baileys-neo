// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// The startup banner: exact text, first line, once per process, Cyan on a terminal, plain otherwise,
// hidden only by BAILEYS_NEO_QUIET, never printed on import, and not customizable.
// Each case runs in a fresh Node.js process, since the banner is once per process.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ok = (label) => console.log(`ok ${label}`)
const root = fileURLToPath(new URL('..', import.meta.url))
const BANNER = 'Thank you for using my baileys-neo library — by NABIL (NEO)'
const CYAN_BANNER = `\x1b[36m${BANNER}\x1b[0m`

/** Run a script in a child process and return its stdout. */
const run = (script, env = {}) => {
	const childEnv = { ...process.env, ...env }
	for (const name of ['BAILEYS_NEO_QUIET', 'NO_COLOR']) if (!(name in env)) delete childEnv[name]
	const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: childEnv, encoding: 'utf8' })
	assert.equal(result.status, 0, result.stderr)
	return result.stdout
}

/** Create sockets offline, the way a bot would, and log a line of its own afterwards. */
const sockets = (count, { tty = false, options = '' } = {}) => `
	${tty ? "Object.defineProperty(process.stdout, 'isTTY', { value: true })" : ''}
	const { default: makeWASocket, initAuthCreds } = await import('./src/index.js')
	const keys = { get: async () => ({}), set: async () => {} }
	for (let i = 0; i < ${count}; i++) {
		const sock = makeWASocket({ auth: { creds: initAuthCreds(), keys }, autoConnect: false ${options} })
		await sock.destroy()
	}
	console.log('bot log')
`

{
	const lines = run(sockets(1)).split('\n')
	assert.equal(lines[0], BANNER)
	assert.equal(lines[1], 'bot log')
	ok('the exact text is the first line')
}

{
	const out = run(sockets(3))
	assert.equal(out.split(BANNER).length - 1, 1)
	ok('three sockets in one process print it once')
}

{
	assert.equal(run(sockets(1, { tty: true })).split('\n')[0], CYAN_BANNER)
	ok('Cyan on a terminal')
}

{
	const out = run(sockets(1, { tty: true }), { NO_COLOR: '1' })
	assert.equal(out.split('\n')[0], BANNER)
	assert.ok(!out.includes('\x1b['))
	ok('plain text with NO_COLOR, and when piped')
}

for (const value of ['1', 'true', 'yes', 'TRUE']) {
	const out = run(sockets(2, { tty: true }), { BAILEYS_NEO_QUIET: value })
	assert.ok(!out.includes(BANNER))
	assert.equal(out.trim(), 'bot log')
}
ok('BAILEYS_NEO_QUIET=1, true or yes hides it, and other output is unchanged')

{
	assert.ok(run(sockets(1), { BAILEYS_NEO_QUIET: '0' }).startsWith(BANNER))
	ok('any other BAILEYS_NEO_QUIET value still shows it')
}

{
	assert.equal(run("await import('./src/index.js'); console.log('imported')").trim(), 'imported')
	ok('importing the library prints nothing')
}

{
	const out = run(sockets(1, { options: ", bannerText: 'mine', customBanner: 'mine', welcomeMessage: 'mine', banner: false, quiet: true, logger: { level: 'silent' }" }))
	assert.equal(out.split('\n')[0], BANNER)
	assert.ok(!out.includes('mine'))
	ok('socket options cannot change or hide it')
}

{
	const index = await import('../src/index.js')
	assert.ok(!Object.keys(index).some((name) => /banner/i.test(name)))
	ok('the package exports nothing for it')
}

console.log('ALL PASS banner')
