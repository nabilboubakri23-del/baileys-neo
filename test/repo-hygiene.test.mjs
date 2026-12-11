// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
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
assert.equal(pkg.name, 'baileys-neo', 'the package identifier is the independent baileys-neo fork')
assert.equal(pkg.author.name, 'NABIL (NEO)', 'the project author is NABIL (NEO)')
assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
assert.equal(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).version, pkg.version, 'lockfile version matches')
// Baileys-Neo (NABIL): npm test runs scripts/run-tests.mjs, which lists every suite
const { SUITES } = await import('../scripts/run-tests.mjs')
assert.equal(pkg.scripts.test, 'node scripts/run-tests.mjs', 'npm test runs every suite through the runner')
const readme = readFileSync(join(root, 'README.md'), 'utf8')
assert.match(readme, new RegExp(`baileys-neo v${pkg.version}`), 'README names the current project release')
assert.match(readme, /@whiskeysockets\/baileys 7\.1\.1/, 'README labels the pinned upstream compatibility reference')
for (const suite of readdirSync(join(root, 'test')).filter((name) => name.endsWith('.test.mjs'))) {
	assert.ok(SUITES.includes(suite.slice(0, -'.test.mjs'.length)), `${suite} runs in npm test`)
}

// 4 the public entry point loads and exports the socket factory
const lib = await import(join(root, pkg.main))
assert.equal(typeof lib.default, 'function')
assert.equal(typeof lib.makeWASocket, 'function')

// 5 required documents are present
for (const doc of ['README.md', 'LICENSE', 'NOTICE.md', 'SECURITY.md', 'COMPATIBILITY.md', '.github/workflows/ci.yml', '.github/workflows/protocol.yml', 'test/protocol/snapshots.json', 'CHANGELOG.md', 'docs/FEATURES.md', 'docs/ARCHITECTURE-AUDIT.md', 'docs/api/README.md']) assert.ok(existsSync(join(root, doc)), `${doc} exists`)
assert.ok(readme.includes(`#v${pkg.version}`), 'README install line pins the current version')

// 6 Baileys-Neo (NABIL): every file opens with its attribution line naming NABIL (NEO)
const attributed = [
	...walk(join(root, 'src')).filter((file) => /\.(js|d\.ts)$/.test(file)),
	...walk(join(root, 'test')).filter((file) => /\.(mjs|js|ts)$/.test(file) && !file.includes('/fixtures/')),
	...walk(join(root, 'scripts')),
	...walk(join(root, 'WAProto'))
]
const unattributed = attributed.filter((file) => !readFileSync(file, 'utf8').split('\n', 6).join('\n').includes('NABIL'))
assert.deepEqual(unattributed, [], 'every source, test and script names NABIL (NEO) in its first lines')

// 7 Baileys-Neo (NABIL): the type definitions carry no `any`, and each socket layer extends the
// one below it instead of repeating its members (audit findings S2 and T1)
const declarations = walk(join(root, 'src')).filter((file) => file.endsWith('.d.ts'))
const withAny = declarations.filter((file) => /\bany\b/.test(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"|`[^`\n]*`/g, "''")))
assert.deepEqual(withAny.map((file) => file.slice(root.length)), [], 'no `any` in src type definitions')
const layers = [['chats', 'makeSocket'], ['groups', 'makeChatsSocket'], ['newsletter', 'makeGroupsSocket'], ['messages-send', 'makeNewsletterSocket'], ['messages-recv', 'makeMessagesSocket'], ['business', 'makeMessagesRecvSocket'], ['communities', 'makeBusinessSocket'], ['aigroups', 'makeCommunitiesSocket'], ['interop', 'makeAIGroupsSocket'], ['username', 'makeInteropSocket'], ['ios-compat', 'makeUsernameSocket'], ['group-status', 'makeIOSCompatSocket'], ['report', 'makeGroupStatusSocket'], ['chat-theme', 'makeReportSocket'], ['payments', 'makeChatThemeSocket'], ['index', 'makePaymentSocket']] // Baileys-Neo (NABIL): payments layer
for (const [layer, parent] of layers) {
	assert.match(readFileSync(join(root, `src/Socket/${layer}.d.ts`), 'utf8'), new RegExp(`=> (Omit<)?ReturnType<typeof ${parent}>`), `src/Socket/${layer}.d.ts extends ${parent}`)
}

// NABIL (NEO): required check names are part of the main ruleset, not cosmetic labels.
const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')
assert.match(ci, /name: Node \$\{\{ matrix\.node \}\}/, 'keep the required Node matrix check names')
assert.match(ci, /^\s+name: Dependency audit$/m, 'keep the required dependency-audit check name')
assert.match(ci, /^  package:\n    name: Package$/m, 'keep the required Package check name')
assert.match(ci, /REQUIRE_FFMPEG: '1'/, 'FFmpeg tests may not silently skip in CI')
assert.match(ci, /FFMPEG_SHA256: [a-f0-9]{64}\n/, 'the CI FFmpeg download has a pinned SHA-256')

console.log('ALL PASS repo-hygiene')
