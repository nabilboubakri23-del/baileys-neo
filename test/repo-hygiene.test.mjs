// Repository hygiene: typings, package metadata and source cleanliness.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const walk = (dir) => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name)
	return statSync(path).isDirectory() ? walk(path) : [path]
})
const sources = walk(join(root, 'src')).filter((file) => file.endsWith('.js'))

// 1 every module ships its type definitions
const untyped = sources.filter((file) => !existsSync(file.replace(/\.js$/, '.d.ts')))
assert.deepEqual(untyped, [], 'every src/*.js has a matching .d.ts')

// 2 no stray console output in library code
const noisy = sources.filter((file) => /^\s*[^*/\s].*\bconsole\.(log|error|warn|info|debug)\(/m.test(readFileSync(file, 'utf8')))
assert.deepEqual(noisy, [], 'library code logs through the configured logger')

// 3 package metadata is complete and consistent
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
for (const field of ['name', 'version', 'description', 'keywords', 'homepage', 'bugs', 'repository', 'license', 'author', 'main', 'types', 'engines']) {
	assert.ok(pkg[field], `package.json has ${field}`)
}
assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
assert.equal(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).version, pkg.version, 'lockfile version matches')
for (const suite of readdirSync(join(root, 'test')).filter((name) => name.endsWith('.test.mjs'))) {
	assert.ok(pkg.scripts.test.includes(`test/${suite}`), `${suite} runs in npm test`)
}

// 4 the public entry point loads and exports the socket factory
const lib = await import(join(root, pkg.main))
assert.equal(typeof lib.default, 'function')
assert.equal(typeof lib.makeWASocket, 'function')

// 5 required documents are present
for (const doc of ['README.md', 'LICENSE', 'NOTICE.md', 'SECURITY.md', 'COMPATIBILITY.md', '.github/workflows/ci.yml', '.github/workflows/protocol.yml', 'test/protocol/snapshots.json', 'CHANGELOG.md', 'docs/FEATURES.md', 'docs/api/README.md']) assert.ok(existsSync(join(root, doc)), `${doc} exists`)
assert.ok(readFileSync(join(root, 'README.md'), 'utf8').includes(`#v${pkg.version}`), 'README install line pins the current version')

console.log('ALL PASS repo-hygiene')
