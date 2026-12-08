// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 7: the Authentication category. The auth states have their own suites
// (single-file, sqlite, security-compat); this suite covers the rest of docs/api/auth.md:
// credentials, BufferJSON, the cipher helpers, the key store cache and migration between stores.
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
	AuthDecryptError,
	AuthFileCorruptError,
	BufferJSON,
	createAuthCipher,
	generateAuthKey,
	initAuthCreds,
	isEncryptedAuthValue,
	makeCacheableSignalKeyStore,
	migrateAuthState,
	resolveAuthCipher,
	useMultiFileAuthState,
	useSingleFileAuthState
} from '../src/index.js'
import { createMockServer, recordingLogger } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
/** Array.fromAsync, which Node 20 lacks. */
const collect = async (iterable) => {
	const items = []
	for await (const item of iterable) items.push(item)
	return items
}
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const throwsWith = (fn, statusCode, pattern) =>
	assert.throws(fn, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const dir = await mkdtemp(join(tmpdir(), 'neo-auth-'))

// 1 initAuthCreds and authState
{
	const creds = initAuthCreds()
	for (const key of ['noiseKey', 'pairingEphemeralKeyPair', 'signedIdentityKey']) {
		assert.equal(creds[key].public.length, 32, `${key} public key`)
		assert.equal(creds[key].private.length, 32, `${key} private key`)
	}
	assert.equal(creds.signedPreKey.keyId, 1)
	assert.equal(creds.signedPreKey.signature.length, 64)
	assert.ok(Number.isInteger(creds.registrationId) && creds.registrationId > 0 && creds.registrationId < 16384)
	assert.equal(Buffer.from(creds.advSecretKey, 'base64').length, 32)
	assert.deepEqual([creds.registered, creds.nextPreKeyId, creds.me], [false, 1, undefined])
	assert.notDeepEqual(initAuthCreds().noiseKey.public, creds.noiseKey.public, 'fresh keys each time')

	const server = createMockServer()
	assert.equal(server.sock.authState.creds, server.creds, 'sock.authState.creds is the auth state passed in')
	assert.equal(typeof server.sock.authState.keys.transaction, 'function', 'keys gain transactions')
	await server.close()
	ok('initAuthCreds: fresh key pairs, signed pre-key, registration id; authState exposes creds and keys')
}

// 2 BufferJSON
{
	const value = { key: Buffer.from('neo'), bytes: new Uint8Array([1, 2]), nested: { text: 'x', n: 3 } }
	const json = JSON.stringify(value, BufferJSON.replacer)
	assert.match(json, /"type":"Buffer","data":"bmVv"/, 'buffers become base64')
	const back = JSON.parse(json, BufferJSON.reviver)
	assert.ok(Buffer.isBuffer(back.key) && back.key.toString() === 'neo')
	assert.deepEqual([...back.bytes], [1, 2], 'Uint8Array survives as a Buffer')
	assert.deepEqual(back.nested, { text: 'x', n: 3 })
	assert.deepEqual([...JSON.parse('{"a":{"0":7,"1":8}}', BufferJSON.reviver).a], [7, 8], 'index-keyed byte objects are read as buffers')
	ok('BufferJSON: replacer and reviver round-trip buffers')
}

// 3 the cipher: generateAuthKey, createAuthCipher, resolveAuthCipher, isEncryptedAuthValue, AuthDecryptError
{
	const key = generateAuthKey()
	assert.equal(Buffer.from(key, 'base64').length, 32)
	const cipher = createAuthCipher(key)
	const sealed = cipher.encrypt('{"secret":1}', 'creds')
	assert.equal(isEncryptedAuthValue(sealed), true)
	assert.equal(isEncryptedAuthValue('{"secret":1}'), false)
	assert.equal(isEncryptedAuthValue(undefined), false)
	assert.equal(cipher.decrypt(sealed, 'creds'), '{"secret":1}')
	assert.equal(cipher.decrypt('plain', 'creds'), 'plain', 'plaintext passes through')
	assert.throws(() => cipher.decrypt(sealed, 'session-x'), (error) => error instanceof AuthDecryptError && statusOf(error) === 422, 'a record is bound to its name')
	assert.throws(() => createAuthCipher(generateAuthKey()).decrypt(sealed, 'creds'), AuthDecryptError, 'wrong key')
	throwsWith(() => createAuthCipher(key, { requireEncryption: true }).decrypt('plain', 'creds'), 422, /Plaintext auth record refused/)
	const passphrase = createAuthCipher('correct horse battery')
	assert.equal(passphrase.decrypt(passphrase.encrypt('hi', 'k'), 'k'), 'hi')
	throwsWith(() => createAuthCipher(''), 400, /needs a key or a passphrase/)
	throwsWith(() => createAuthCipher('short'), 400, /at least 12/)
	throwsWith(() => createAuthCipher(Buffer.alloc(16)), 400, /32 bytes/)

	assert.equal(resolveAuthCipher(), undefined, 'no key: no encryption')
	assert.equal(resolveAuthCipher({ cipher }), cipher, 'a ready cipher is used as is')
	const resolved = resolveAuthCipher({ encryptionKey: key, requireEncryption: true })
	assert.equal(resolved.requireEncryption, true)
	assert.equal(resolved.decrypt(sealed, 'creds'), '{"secret":1}')
	throwsWith(() => resolveAuthCipher({ requireEncryption: true }), 400, /needs an encryptionKey/)
	ok('generateAuthKey, createAuthCipher, resolveAuthCipher, isEncryptedAuthValue, AuthDecryptError: binding, wrong key, 400s')
}

// 4 makeCacheableSignalKeyStore
{
	const reads = []
	const backing = new Map()
	const store = {
		get: async (type, ids) => (reads.push(...ids), Object.fromEntries(ids.filter((id) => backing.has(`${type}.${id}`)).map((id) => [id, backing.get(`${type}.${id}`)]))),
		set: async (data) => {
			for (const type in data) for (const id in data[type]) data[type][id] === null ? backing.delete(`${type}.${id}`) : backing.set(`${type}.${id}`, data[type][id])
		},
		list: async function* (type) {
			for (const [key, value] of backing) if (key.startsWith(`${type}.`)) yield [key.slice(type.length + 1), value]
		}
	}
	const cached = makeCacheableSignalKeyStore(store, recordingLogger())
	await cached.set({ session: { a: { n: 1 } } })
	assert.deepEqual(await cached.get('session', ['a']), { a: { n: 1 } })
	assert.deepEqual(reads, [], 'a value just written is served from the cache')
	assert.deepEqual(await cached.get('session', ['b']), {})
	assert.deepEqual(reads, ['b'], 'a miss reads the store')
	await cached.set({ session: { a: null } })
	assert.deepEqual(await cached.get('session', ['a']), {}, 'a deleted value is gone, not cached as null')
	backing.set('session.c', { n: 3 })
	assert.deepEqual([...(await collect(cached.list('session')))], [['c', { n: 3 }]], 'list passes through to the store')
	assert.equal(cached.listIds, undefined, 'listIds only when the store has it')
	const failing = makeCacheableSignalKeyStore({ get: async () => ({}), set: async () => { throw new Error('disk full') } })
	await assert.rejects(failing.set({ session: { x: { n: 1 } } }), /disk full/)
	assert.deepEqual(await failing.get('session', ['x']), {}, 'a failed write is not cached')
	ok('makeCacheableSignalKeyStore: cache hits, misses, deletes, list pass-through, no caching of failed writes')
}

// 5 migrateAuthState between stores, and useMultiFileAuthState / useSingleFileAuthState
{
	const multi = await useMultiFileAuthState(join(dir, 'multi'))
	multi.state.creds.me = { id: '212600000001:7@s.whatsapp.net', name: 'Neo' }
	await multi.saveCreds()
	await multi.state.keys.set({ session: { '212611111111.0': { n: 1 } }, 'pre-key': { 1: { public: Buffer.alloc(32, 1), private: Buffer.alloc(32, 2) } } })
	const single = await useSingleFileAuthState(join(dir, 'session.json'))
	const result = await migrateAuthState({ from: multi.state, to: single.state })
	assert.equal(result.creds.copied, true)
	assert.equal(result.counts.session, 1)
	assert.equal(result.counts['pre-key'], 1)
	assert.equal(result.verified, true, result.warnings.join('; '))
	assert.equal(single.state.creds.me.id, '212600000001:7@s.whatsapp.net')
	assert.deepEqual(await single.state.keys.get('session', ['212611111111.0']), { '212611111111.0': { n: 1 } })
	const again = await migrateAuthState({ from: multi.state, to: single.state })
	assert.equal(again.counts.session, 0, 'records already there are skipped')
	await single.close?.()

	await rejectsWith(migrateAuthState({ from: multi.state }), 400, /`to` must be an auth state/)
	await rejectsWith(migrateAuthState(), 400, /`from` must be an auth state/)
	await rejectsWith(migrateAuthState({ from: multi.state, to: multi.state, batchSize: 0 }), 400, /batchSize/)
	await rejectsWith(migrateAuthState({ from: { creds: {}, keys: { get: async () => ({}), set: async () => {} } }, to: multi.state }), 501, /list\(type\)/)
	ok('migrateAuthState: creds and keys copied and verified, existing records skipped, 400 and 501; useMultiFileAuthState, useSingleFileAuthState')
}

// 6 AuthFileCorruptError: a damaged file is reported with its path, never replaced
{
	const folder = join(dir, 'damaged')
	const auth = await useMultiFileAuthState(folder)
	await auth.state.keys.set({ session: { 'x.0': { n: 1 } } })
	await writeFile(join(folder, 'session-x.0.json'), '{not json')
	await assert.rejects(auth.state.keys.get('session', ['x.0']), (error) => error instanceof AuthFileCorruptError && statusOf(error) === 422 && error.path === join(folder, 'session-x.0.json'))
	await writeFile(join(folder, 'creds.json'), '{bad')
	await assert.rejects(useMultiFileAuthState(folder), AuthFileCorruptError, 'damaged creds stop the start instead of pairing again')
	ok('AuthFileCorruptError: 422 with the file path, for keys and creds')
}

await rm(dir, { recursive: true, force: true })
console.log('ALL PASS auth-api')
