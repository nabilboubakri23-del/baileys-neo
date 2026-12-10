// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const makeFixture = () => {
	const fixture = mkdtempSync(join(tmpdir(), 'baileys-neo-wasm-lazy-'))
	for (const entry of ['package.json', 'src', 'vendor', 'WAProto']) {
		cpSync(join(root, entry), join(fixture, entry), { recursive: true })
	}
	return fixture
}
const runFixture = (fixture, code) => spawnSync(process.execPath, ['--input-type=module', '-e', code], {
	cwd: fixture,
	env: { ...process.env, FIXTURE_ROOT: fixture },
	encoding: 'utf8'
})
const assertChildPassed = (result, description) => {
	assert.equal(result.status, 0, `${description}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`)
}

const missingAssetsFixture = makeFixture()
try {
	rmSync(join(missingAssetsFixture, 'vendor/baileys-core/dist/wasm'), { recursive: true, force: true })
	const result = runFixture(missingAssetsFixture, `
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const neo = await import(pathToFileURL(join(process.env.FIXTURE_ROOT, 'src/index.js')).href)
assert.equal(typeof neo.makeWASocket, 'function')
assert.deepEqual(neo.collectLidPnPairs([{ lid: '123:4@lid', pn: '456:2@s.whatsapp.net' }]), [{ lid: '123@lid', pn: '456@s.whatsapp.net' }])
await assert.rejects(neo.ensureCrypto(), (error) => {
  assert.equal(error.name, 'Rift')
  assert.equal(error.code, 'WASM_ASSET_MISSING')
  assert.match(String(error), /^Rift \\[WASM_ASSET_MISSING \\d+\\] WASM file missing\\. baileys-neo crypto requires vendor\\/baileys-core\\/\\*\\.wasm\\./)
  assert.match(error.message, /Fix: Re-install baileys-neo, or ensure your bundler copies \.wasm files\./)
  assert.match(error.message, /Original error: ENOENT: no such file or directory, open .*vendor\\/baileys-core\\/dist\\/wasm\\/(simd|nosimd)\\.wasm/)
  return true
})
console.log('PASS missing-WASM import, non-crypto use, and Rift error')
`)
	assertChildPassed(result, 'Missing-WASM consumer fixture failed')
} finally {
	rmSync(missingAssetsFixture, { recursive: true, force: true })
}

const presentAssetsFixture = makeFixture()
try {
	const result = runFixture(presentAssetsFixture, `
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
let instantiateCount = 0
const instantiate = WebAssembly.instantiate.bind(WebAssembly)
WebAssembly.instantiate = (...args) => {
  if (new Error().stack.includes('baileys-core/dist/index.js')) instantiateCount += 1
  return instantiate(...args)
}
const neo = await import(pathToFileURL(join(process.env.FIXTURE_ROOT, 'src/index.js')).href)
assert.equal(instantiateCount, 0, 'package import must not instantiate WASM')
const core = await import(pathToFileURL(join(process.env.FIXTURE_ROOT, 'vendor/baileys-core/dist/index.js')).href)
assert.equal(core.isWasmInitialized(), false, 'fresh import must leave Core WASM uninitialized')
assert.throws(() => neo.Curve.generateKeyPair(), (error) => {
  assert.equal(error.name, 'Rift')
  assert.equal(error.code, 'CRYPTO_NOT_INITIALIZED')
  assert.match(error.message, /await ensureCrypto\(\)/)
  return true
})
const [first, second, concurrent] = await Promise.all([neo.ensureCrypto(), neo.ensureCrypto(), neo.ensureCrypto()])
assert.equal(instantiateCount, 1, 'concurrent ensureCrypto calls must share one WASM initialization')
assert.equal(first, second)
assert.equal(second, concurrent)
assert.equal(core.isWasmInitialized(), true)
assert.equal(core.getWasmInstance(), first)
assert.equal(neo.Curve.generateKeyPair().public.length, 32)
assert.equal(await neo.ensureCrypto(), first, 'later ensureCrypto calls must reuse the same instance')
assert.equal(instantiateCount, 1, 'later crypto calls must not reload WASM')
console.log('PASS lazy initialization, concurrent promise sharing, and instance reuse')
`)
	assertChildPassed(result, 'Present-WASM consumer fixture failed')
} finally {
	rmSync(presentAssetsFixture, { recursive: true, force: true })
}

console.log('ALL PASS wasm-lazy')
