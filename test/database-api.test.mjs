// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 8: the Database category. `test/sqlite-auth-state.test.mjs` and
// `test/in-memory-store.test.mjs` cover persistence, sessions, migration and the store's events;
// this suite adds what docs/api/database.md promises beyond them: encryption at rest in SQLite,
// enumeration for migrateAuthState, option forms, errors, and the store as a socket's message source.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AuthDecryptError, generateAuthKey, isEncryptedAuthValue, makeInMemoryStore, migrateAuthState, proto, useSqliteAuthState } from '../src/index.js'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
/** Array.fromAsync, which Node 20 lacks. */
const collect = async (iterable) => {
	const items = []
	for await (const item of iterable) items.push(item)
	return items
}
const dir = await mkdtemp(join(tmpdir(), 'neo-db-'))
const DatabaseSync = await import('node:sqlite').then((m) => m.DatabaseSync).catch(async () => {
	const m = await import('better-sqlite3')
	return m.default ?? m
})

// 1 useSqliteAuthState: encryption at rest
{
	const path = join(dir, 'secure.db')
	const key = generateAuthKey()
	const auth = await useSqliteAuthState(path, { sessionId: 'main', encryptionKey: key })
	auth.state.creds.me = { id: '212600000001:7@s.whatsapp.net', name: 'Neo' }
	auth.saveCreds()
	auth.state.keys.set({ session: { '212611111111.0': { secret: 'ratchet' } } })
	auth.close()

	const raw = new DatabaseSync(path)
	const rows = [...raw.prepare('SELECT value FROM neo_auth_creds').all(), ...raw.prepare('SELECT value FROM neo_auth_keys').all()].map((row) => String(row.value))
	raw.close()
	assert.ok(rows.length >= 2 && rows.every((value) => isEncryptedAuthValue(value)), 'every row is encrypted')
	assert.ok(rows.every((value) => !value.includes('ratchet') && !value.includes('212600000001')), 'no plaintext on disk')

	const reopened = await useSqliteAuthState(path, { sessionId: 'main', encryptionKey: key })
	assert.equal(reopened.state.creds.me.id, '212600000001:7@s.whatsapp.net')
	assert.deepEqual(reopened.state.keys.get('session', ['212611111111.0']), { '212611111111.0': { secret: 'ratchet' } })
	reopened.close()
	await assert.rejects(useSqliteAuthState(path, { sessionId: 'main', encryptionKey: generateAuthKey() }), (error) => error instanceof AuthDecryptError && statusOf(error) === 422, 'a wrong key is refused, never replaced by a fresh session')
	ok('useSqliteAuthState: AES-256-GCM rows, reopen with the key, wrong key 422')
}

// 2 useSqliteAuthState: requireEncryption, option forms, enumeration, errors
{
	const path = join(dir, 'plain.db')
	const plain = await useSqliteAuthState(path)
	plain.saveCreds()
	plain.close()
	await assert.rejects(useSqliteAuthState(path, { encryptionKey: generateAuthKey(), requireEncryption: true }), /Plaintext auth record refused/)

	const db = new DatabaseSync(':memory:')
	const shared = await useSqliteAuthState({ database: db, sessionId: 'bot-a' })
	shared.saveCreds()
	shared.state.keys.set({ 'pre-key': { 1: { public: Buffer.alloc(32, 1), private: Buffer.alloc(32, 2) }, 2: { public: Buffer.alloc(32, 3), private: Buffer.alloc(32, 4) } } })
	const ids = await collect(shared.state.keys.listIds('pre-key'))
	assert.deepEqual(ids.sort(), ['1', '2'], 'listIds enumerates one type')
	const listed = await collect(shared.state.keys.list('pre-key'))
	assert.ok(Buffer.isBuffer(listed[0][1].public), 'list yields decoded values')
	const other = await useSqliteAuthState({ database: db, sessionId: 'bot-b' })
	const result = await migrateAuthState({ from: shared.state, to: other.state })
	assert.equal(result.counts['pre-key'], 2)
	assert.equal(result.verified, true, 'sessions in one database migrate between each other')
	other.saveCreds()
	assert.deepEqual(shared.listSessions().sort(), ['bot-a', 'bot-b'])
	shared.close()
	assert.doesNotThrow(() => db.prepare('SELECT 1').get(), 'close() leaves a database it did not open')
	db.close()

	await assert.rejects(useSqliteAuthState(join(dir, 'x.db'), { sessionId: '  ' }), (error) => statusOf(error) === 400 && /sessionId/.test(error.message))
	ok('useSqliteAuthState: requireEncryption, { database, sessionId } form, list/listIds, migration, external db kept open, 400')
}

// 3 makeInMemoryStore as the socket's message source
{
	const ev = new EventEmitter()
	const store = makeInMemoryStore({ maxMessagesPerChat: 2 })
	store.bind(ev)
	const jid = '212611111111@s.whatsapp.net'
	const message = (id, ts) => proto.WebMessageInfo.fromObject({ key: { remoteJid: jid, id, fromMe: false }, messageTimestamp: ts, message: { conversation: id } })
	ev.emit('messages.upsert', { messages: [message('M1', 1), message('M2', 2), message('M3', 3)], type: 'notify' })
	assert.deepEqual((await store.loadMessages(jid, 10)).map((m) => m.key.id), ['M2', 'M3'], 'maxMessagesPerChat drops the oldest')
	assert.equal((await store.getMessage({ remoteJid: jid, id: 'M3' })).conversation, 'M3', 'getMessage serves retries and poll decryption')
	assert.equal(await store.getMessage({ remoteJid: jid, id: 'M1' }), undefined)
	assert.deepEqual(store.stats(), { chats: 1, contacts: 0, groups: 0, messages: 2 }, 'a notify message creates its chat')
	const path = join(dir, 'store.json')
	store.writeToFile(path)
	const restored = makeInMemoryStore({})
	restored.readFromFile(path)
	assert.equal((await restored.loadMessage(jid, 'M2')).message.conversation, 'M2', 'saved and restored')
	ok('makeInMemoryStore: bind, limits, getMessage, stats, writeToFile/readFromFile')
}

await rm(dir, { recursive: true, force: true })
console.log('ALL PASS database-api')
