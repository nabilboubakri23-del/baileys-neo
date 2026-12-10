// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 4: the published package. Checks what `npm pack` would publish: library and vendor files,
// a declaration beside every source module, every export target and WASM asset present, no install scripts, bounded size,
// and the Node.js check that replaced the preinstall script.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assertSupportedNode, MIN_NODE_MAJOR } from '../src/index.js'

const ok = (label) => console.log(`ok ${label}`)
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const [packed] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const files = new Set(packed.files.map((file) => file.path))

// 1 contents
{
	const allowedRoots = new Set(['src', 'WAProto', 'vendor', 'package.json', 'README.md', 'LICENSE', 'NOTICE.md', 'CHANGELOG.md'])
	const stray = [...files].filter((file) => !allowedRoots.has(file.split('/')[0]) && file !== 'docs/vendor-update.md')
	assert.deepEqual(stray, [], 'only the library, vendored runtimes and notices are published')
	assert.ok(files.has('docs/vendor-update.md'), 'the vendor update guide linked from the README is published')
	assert.deepEqual([...files].filter((file) => /(^|\/)node_modules(\/|$)/.test(file)), [], 'the archive has no node_modules directories')
	const missingTypes = [...files].filter((file) => file.startsWith('src/') && file.endsWith('.js') && !files.has(file.replace(/\.js$/, '.d.ts')))
	assert.deepEqual(missingTypes, [], 'a declaration beside every published module')
	assert.ok(packed.size < 5_000_000, `tarball under 5 MB (${packed.size} bytes)`)
	for (const wasm of ['vendor/baileys-core/dist/wasm/simd.wasm', 'vendor/baileys-core/dist/wasm/nosimd.wasm']) {
		assert.ok(files.has(wasm), `${wasm} is published`)
	}
	assert.ok(pkg.files.includes('vendor/**/*'), 'vendor runtime distributions are configured for npm pack')
	for (const payload of [
		'vendor/node-cache/dist/index.js',
		'vendor/node-cache/deps/cacheable/dist/index.mjs',
		'vendor/async-mutex/index.mjs',
		'vendor/async-mutex/deps/tslib/tslib.es6.js',
		'vendor/long/index.js',
		'vendor/lru-cache/dist/esm/index.min.js',
		'vendor/ws/wrapper.mjs',
		'vendor/protococktail/deps/protobufjs/minimal.js',
		'vendor/protococktail/deps/@protobufjs/codegen/index.js',
		'vendor/protococktail/data/binary.js',
		'vendor/baileys-core/LICENSE',
		'vendor/protococktail/deps/protobufjs/LICENSE',
		'vendor/node-cache/deps/cacheable/LICENSE',
		'NOTICE.md'
	]) assert.ok(files.has(payload), `${payload} is published`)
	ok(`${files.size} files, ${Math.round(packed.size / 1024)} KB packed: source, vendors and WASM are present`)
}

// 2 entry points
{
	const targets = []
	const walk = (value) => (typeof value === 'string' ? targets.push(value) : Object.values(value).forEach(walk))
	for (const [subpath, value] of Object.entries(pkg.exports)) {
		if (typeof value === 'object') assert.equal(Object.keys(value)[0], 'types', `${subpath}: "types" is the first condition`)
		walk(value)
	}
	for (const target of Object.values(pkg.imports || {})) walk(target)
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
	assert.equal(pkg.engines.node, `>=${MIN_NODE_MAJOR}.0.0`, 'engines matches the runtime check')
	assert.ok(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, 'there are no mandatory runtime dependencies')
	assert.equal(pkg.peerDependencies['music-metadata'], '^11.16.1', 'audio metadata peer excludes known vulnerable versions')
	assert.equal(pkg.peerDependenciesMeta['music-metadata']?.optional, true, 'audio metadata peer is optional')
	for (const alias of ['#vendor/node-cache', '#vendor/async-mutex', '#vendor/long', '#vendor/lru-cache', '#vendor/ws']) {
		assert.ok(pkg.imports[alias], `${alias} resolves to a local vendor distribution`)
	}
	const readTree = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = `${directory}/${entry.name}`
		return entry.isDirectory() ? readTree(path) : [path]
	})
	const sources = readTree(fileURLToPath(new URL('../src', import.meta.url))).filter((path) => path.endsWith('.js') || path.endsWith('.d.ts'))
	for (const source of sources) {
		const text = readFileSync(source, 'utf8')
		assert.doesNotMatch(text, /(?:from\s*|import\s*\()(['"])pino\1/, `${source}: no internal Pino import`)
	}
	const audioSource = readFileSync(new URL('../src/Utils/messages-media.js', import.meta.url), 'utf8')
	assert.equal((audioSource.match(/import\('music-metadata'\)/g) || []).length, 1, 'music-metadata is imported once and dynamically')
	ok('no install scripts, bounded optional peers, engines matches the runtime check')
}

// 4 the runtime check
{
	assert.doesNotThrow(() => assertSupportedNode(`${MIN_NODE_MAJOR}.0.0`))
	assert.doesNotThrow(() => assertSupportedNode('24.3.0'))
	for (const version of ['18.19.0', 'garbage']) {
		assert.throws(() => assertSupportedNode(version), (error) => error.statusCode === 426)
	}
	ok('Node.js older than 20 is refused on import with an UPGRADE_REQUIRED Rift (426)')
}

console.log('ALL PASS packaging')
