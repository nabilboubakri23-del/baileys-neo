// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.5: the published package. Checks what `npm pack` would publish: only the library, a
// declaration beside every module, every export target present, no install scripts, bounded size,
// and the Node.js check that replaced the preinstall script.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { assertSupportedNode, MIN_NODE_MAJOR } from '../src/index.js'

const ok = (label) => console.log(`ok ${label}`)
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const [packed] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const files = new Set(packed.files.map((file) => file.path))

// 1 contents
{
	const allowedRoots = new Set(['src', 'WAProto', 'package.json', 'README.md', 'LICENSE', 'NOTICE.md', 'CHANGELOG.md'])
	const stray = [...files].filter((file) => !allowedRoots.has(file.split('/')[0]))
	assert.deepEqual(stray, [], 'only the library and its notices are published')
	const missingTypes = [...files].filter((file) => file.startsWith('src/') && file.endsWith('.js') && !files.has(file.replace(/\.js$/, '.d.ts')))
	assert.deepEqual(missingTypes, [], 'a declaration beside every published module')
	assert.ok(packed.size < 1_000_000, `tarball under 1 MB (${packed.size} bytes)`)
	ok(`${files.size} files, ${Math.round(packed.size / 1024)} KB packed: library only, typed throughout`)
}

// 2 entry points
{
	const targets = []
	const walk = (value) => (typeof value === 'string' ? targets.push(value) : Object.values(value).forEach(walk))
	for (const [subpath, value] of Object.entries(pkg.exports)) {
		if (typeof value === 'object') assert.equal(Object.keys(value)[0], 'types', `${subpath}: "types" is the first condition`)
		walk(value)
	}
	for (const target of [pkg.main, pkg.types, ...targets.filter((target) => !target.includes('*'))]) {
		assert.ok(files.has(target.replace(/^\.\//, '')), `${target} is published`)
	}
	ok('main, types and every export target are published; "types" first in each condition set')
}

// 3 install behaviour and peers
{
	const lifecycle = ['preinstall', 'install', 'postinstall', 'prepare']
	assert.deepEqual(lifecycle.filter((name) => pkg.scripts?.[name]), [], 'no install scripts run in consumer installs')
	const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))
	assert.equal(lock.packages[''].hasInstallScript, undefined, 'lockfile agrees')
	assert.equal(lock.packages[''].version, pkg.version, 'lockfile version matches')
	for (const [name, range] of Object.entries(pkg.peerDependencies || {})) {
		assert.notEqual(range.trim(), '*', `${name}: peer range is bounded`)
		assert.equal(pkg.peerDependenciesMeta?.[name]?.optional, true, `${name}: optional peer`)
	}
	assert.equal(pkg.engines.node, `>=${MIN_NODE_MAJOR}.0.0 <25.0.0`, 'engines matches the runtime check')
	ok('no install scripts, bounded optional peers, engines matches the runtime check')
}

// 4 the runtime check
{
	assert.doesNotThrow(() => assertSupportedNode(`${MIN_NODE_MAJOR}.0.0`))
	assert.doesNotThrow(() => assertSupportedNode('24.3.0'))
	for (const version of ['18.19.0', '25.0.0', 'garbage']) {
		assert.throws(() => assertSupportedNode(version), (error) => error.isBoom && error.output.statusCode === 426)
	}
	ok('Node.js older than 20 is refused on import with a 426 Boom')
}

console.log('ALL PASS packaging')
