// Auth state encryption, plugin permissions and policy, fork aliases, the ephemeral flag
// and findUserId (NABIL).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import makeWASocket, {

	AuthDecryptError,
	createAuthCipher,
	createPluginHost,
	generateAuthKey,
	generateWAMessageContent,
	initAuthCreds,
	isEncryptedAuthValue,
	KeepType,
	normalizeMessageAliases,
	parseFlowReply,
	PLUGIN_PERMISSIONS,
	proto,
	useMultiFileAuthState,
	useSingleFileAuthState,
	useSqliteAuthState,
	ensureCrypto
} from '../src/index.js'

await ensureCrypto()

const ok = name => console.log('ok', name)
const root = join(tmpdir(), `baileys-neo-sec-${process.pid}`)
rmSync(root, { recursive: true, force: true })
const silent = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }
const fakeUpload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' })
const build = async content => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(await generateWAMessageContent(content, { upload: fakeUpload }))).finish())

// 1. the cipher: keys, passphrases, binding and tamper detection
{
	const key = generateAuthKey()
	assert.equal(Buffer.from(key, 'base64').length, 32)
	const cipher = createAuthCipher(key)
	const sealed = cipher.encrypt('{"a":1}', 'creds.json')
	assert.ok(isEncryptedAuthValue(sealed))
	assert.ok(!sealed.includes('"a"'))
	assert.equal(cipher.decrypt(sealed, 'creds.json'), '{"a":1}')
	assert.notEqual(cipher.encrypt('x', 'c'), cipher.encrypt('x', 'c'), 'fresh IV per record')
	assert.throws(() => cipher.decrypt(sealed, 'other.json'), AuthDecryptError, 'bound to its record name')
	assert.throws(() => createAuthCipher(generateAuthKey()).decrypt(sealed, 'creds.json'), AuthDecryptError, 'wrong key')
	const parts = sealed.split(':')
	parts[6] = Buffer.from('tampered').toString('base64url')
	assert.throws(() => cipher.decrypt(parts.join(':'), 'creds.json'), AuthDecryptError, 'edited data')
	assert.equal(cipher.decrypt('{"plain":true}', 'x'), '{"plain":true}', 'plaintext passes for migration')
	assert.throws(() => createAuthCipher(key, { requireEncryption: true }).decrypt('{}', 'x'), /requireEncryption/)
	const hex = createAuthCipher(Buffer.from(key, 'base64').toString('hex'))
	assert.equal(hex.decrypt(sealed, 'creds.json'), '{"a":1}', 'hex form of the same key')
	const pass = createAuthCipher('correct horse battery staple')
	const sealedPass = pass.encrypt('secret', 'k')
	assert.equal(createAuthCipher('correct horse battery staple').decrypt(sealedPass, 'k'), 'secret', 'passphrase with stored salt')
	assert.throws(() => createAuthCipher('short'), /at least 12/)
	assert.throws(() => createAuthCipher(Buffer.alloc(16)), /32 bytes/)
	ok('auth cipher: AES-256-GCM, record binding, wrong key, tampering, plaintext policy, passphrases')
}

// 2. multi-file auth state encrypted at rest
{
	const folder = join(root, 'multi')
	const key = generateAuthKey()
	const a = await useMultiFileAuthState(folder, { encryptionKey: key })
	a.state.creds.me = { id: '212600000000@s.whatsapp.net' }
	await a.saveCreds()
	await a.state.keys.set({ 'pre-key': { 1: { public: Buffer.from([1, 2]), private: Buffer.from([3]) } }, session: { '212:1@s.whatsapp.net': Buffer.from('s') } })
	for (const file of readdirSync(folder).filter(f => f.endsWith('.json'))) {
		const raw = readFileSync(join(folder, file), 'utf8')
		assert.ok(isEncryptedAuthValue(raw), `${file} is encrypted`)
		assert.ok(!raw.includes('212600000000'), `${file} leaks nothing`)
	}
	const b = await useMultiFileAuthState(folder, { encryptionKey: key })
	assert.equal(b.state.creds.me.id, '212600000000@s.whatsapp.net')
	assert.equal((await b.state.keys.get('pre-key', ['1']))['1'].public[1], 2)
	assert.equal((await b.state.keys.get('session', ['212:1@s.whatsapp.net']))['212:1@s.whatsapp.net'].toString(), 's')
	await assert.rejects(useMultiFileAuthState(folder, { encryptionKey: generateAuthKey() }), AuthDecryptError, 'wrong key never starts a fresh session')
	await assert.rejects(useMultiFileAuthState(folder), /JSON|corrupt/i, 'no key cannot read encrypted files')
	// plaintext folder upgraded on write
	const plainFolder = join(root, 'plain')
	const p = await useMultiFileAuthState(plainFolder)
	p.state.creds.me = { id: '1@s.whatsapp.net' }
	await p.saveCreds()
	const upgraded = await useMultiFileAuthState(plainFolder, { encryptionKey: key })
	assert.equal(upgraded.state.creds.me.id, '1@s.whatsapp.net')
	await upgraded.saveCreds()
	assert.ok(isEncryptedAuthValue(readFileSync(join(plainFolder, 'creds.json'), 'utf8')))
	await assert.rejects(useMultiFileAuthState(join(root, 'plain2-x'), { requireEncryption: true }), /needs an encryptionKey/)
	ok('multi-file: every file encrypted, reload, wrong key refused, plaintext upgraded')
}

// 3. single-file auth state: wrong key never moves the session aside
{
	const file = join(root, 'single', 'session.json')
	const key = generateAuthKey()
	const a = await useSingleFileAuthState(file, { encryptionKey: key })
	a.state.creds.me = { id: '212611111111@s.whatsapp.net' }
	a.state.keys.set({ 'pre-key': { 7: { public: Buffer.from([7]), private: Buffer.from([8]) } } })
	await a.saveCreds()
	await a.close()
	const raw = readFileSync(file, 'utf8')
	assert.ok(isEncryptedAuthValue(raw) && !raw.includes('212611111111'))
	await assert.rejects(useSingleFileAuthState(file, { encryptionKey: generateAuthKey() }), AuthDecryptError)
	assert.equal(readFileSync(file, 'utf8'), raw, 'session file left untouched')
	const b = await useSingleFileAuthState(file, { encryptionKey: key })
	assert.equal(b.state.creds.me.id, '212611111111@s.whatsapp.net')
	assert.equal(b.state.keys.get('pre-key', ['7'])['7'].public[0], 7)
	await b.close()
	ok('single-file: encrypted file, wrong key refused without moving it aside, reload')
}

// 4. SQLite auth state (when a driver is available)
{
	let a
	try {
		a = await useSqliteAuthState(join(root, 'sq', 'neo.db'), { sessionId: 'main', encryptionKey: 'a long enough passphrase' })
	}
	catch (error) {
		if (!/No SQLite driver/.test(error.message)) throw error
	}
	if (a) {
		a.state.creds.me = { id: '212622222222@s.whatsapp.net' }
		a.saveCreds()
		a.state.keys.set({ session: { '212:2@s.whatsapp.net': Buffer.from('z') } })
		a.close()
		const b = await useSqliteAuthState(join(root, 'sq', 'neo.db'), { sessionId: 'main', encryptionKey: 'a long enough passphrase' })
		assert.equal(b.state.creds.me.id, '212622222222@s.whatsapp.net')
		assert.equal(b.state.keys.get('session', ['212:2@s.whatsapp.net'])['212:2@s.whatsapp.net'].toString(), 'z')
		b.close()
		await assert.rejects(useSqliteAuthState(join(root, 'sq', 'neo.db'), { sessionId: 'main', encryptionKey: 'another passphrase here' }), AuthDecryptError)
		const raw = readFileSync(join(root, 'sq', 'neo.db'))
		assert.ok(!raw.includes(Buffer.from('212622222222')), 'database file holds no plaintext')
		ok('sqlite: encrypted rows, reload, wrong passphrase refused')
	}
	else ok('sqlite: skipped (no driver)')
}

// 5. plugin permissions and policy
{
	const { EventEmitter } = await import('node:events')
	const ev = new EventEmitter()
	ev.process = () => () => {}
	const sock = { ev, authState: { creds: { secret: 1 } }, ws: {}, query: async () => 'q', sendMessage: async () => 'sent' }
	const seen = {}
	const host = createPluginHost(sock, {
		logger: silent,
		useGlobal: false,
		plugins: [
			{ name: 'plain', initialize(s) { seen.send = typeof s.sendMessage; try { void s.authState } catch (e) { seen.auth = e.message } try { void s.query } catch (e) { seen.query = e.message } } },
			{ name: 'transport', permissions: ['transport'], initialize(s, ctx) { seen.transport = typeof s.query; seen.perms = ctx.permissions } }
		]
	})
	const infos = await host.ready
	assert.deepEqual(infos.map(i => i.status), ['ready', 'ready'])
	assert.equal(seen.send, 'function')
	assert.match(seen.auth, /needs the "credentials" permission to use sock.authState/)
	assert.match(seen.query, /"transport" permission/)
	assert.equal(seen.transport, 'function')
	assert.deepEqual([...seen.perms], ['transport'])
	assert.deepEqual(infos[1].permissions, ['transport'])

	const strict = createPluginHost(sock, {
		logger: silent,
		useGlobal: false,
		policy: { allow: ['trusted', 'creds'], permissions: ['transport'] },
		plugins: [
			{ name: 'trusted', initialize() {} },
			{ name: 'stranger', initialize() {} },
			{ name: 'creds', permissions: ['credentials'], initialize() {} }
		]
	})
	const strictInfos = await strict.ready
	assert.deepEqual(strictInfos.map(i => i.status), ['ready', 'failed', 'failed'])
	assert.match(strictInfos[1].failure, /not in pluginPolicy.allow/)
	assert.match(strictInfos[2].failure, /"credentials" is not granted/)
	assert.throws(() => createPluginHost(sock, { policy: { permissions: ['root'] } }), /unknown permission/)
	assert.throws(() => createPluginHost(sock, { useGlobal: false, plugins: [{ name: 'x', permissions: ['root'], initialize() {} }] }), /"permissions"/)
	assert.ok(PLUGIN_PERMISSIONS.credentials.includes('authState'))
	ok('plugins: gated members, declared permissions, allow list and permission cap')
}

// 6. aliases used by other forks, ephemeral flag and flowReply paramsJson
{
	const target = { remoteJid: '1@s.whatsapp.net', fromMe: true, id: 'T' }
	assert.equal((await build({ keep: target, type: 1 })).keepInChatMessage.keepType, KeepType.KEEP_FOR_ALL)
	assert.equal((await build({ keep: target, type: 2 })).keepInChatMessage.keepType, KeepType.UNDO_KEEP_FOR_ALL)
	assert.equal((await build({ paymentInviteServiceType: 4 })).paymentInviteMessage.serviceType, 4)
	const invoice = await build({ document: Buffer.from('%PDF'), mimetype: 'application/pdf', invoiceNote: 'Order' })
	assert.equal(invoice.invoiceMessage.note, 'Order')
	assert.equal(invoice.invoiceMessage.attachmentType, proto.Message.InvoiceMessage.AttachmentType.PDF)
	assert.deepEqual(normalizeMessageAliases({ text: 'Pay', requestPaymentFrom: '0@s.whatsapp.net' }), { requestPaymentMessage: { from: '0@s.whatsapp.net', note: 'Pay' } })
	const plain = { text: 'hi' }
	assert.equal(normalizeMessageAliases(plain), plain, 'untouched content is the same object')
	const wrapped = await build({ text: 'secret', ephemeral: true })
	assert.equal(wrapped.ephemeralMessage.message.extendedTextMessage?.text ?? wrapped.ephemeralMessage.message.conversation, 'secret')
	const reply = await build({ flowReply: { format: 0, text: 'Menu', name: 'menu_options', paramsJson: JSON.stringify({ id: '#Menu', description: 'x' }) } })
	assert.deepEqual([parseFlowReply(reply).name, parseFlowReply(reply).id], ['menu_options', '#Menu'])
	ok('aliases: keep, paymentInviteServiceType, invoiceNote, requestPaymentFrom, ephemeral, flowReply paramsJson')
}

// 7. findUserId and the AI label guard on a real socket
{
	const creds = initAuthCreds()
	creds.me = { id: '212600000001:1@s.whatsapp.net', name: 'neo' }
	const sock = makeWASocket({ auth: { creds, keys: { get: async () => ({}), set: async () => {} } }, autoConnect: false, logger: silent, globalPlugins: false })
	await sock.signalRepository.lidMapping.storeLIDPNMappings([{ lid: '123456@lid', pn: '212633333333@s.whatsapp.net' }])
	assert.deepEqual(await sock.findUserId('212633333333@s.whatsapp.net'), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' })
	assert.deepEqual(await sock.findUserId('123456@lid'), { phoneNumber: '212633333333@s.whatsapp.net', lid: '123456@lid' })
	await assert.rejects(sock.findUserId('120363000000@g.us'), /phone number or LID/)
	await assert.rejects(sock.sendMessage('120363000000@g.us', { text: 'x', ai: true }), /only allowed in private chats/)
	await sock.destroy?.()
	ok('socket: findUserId both ways, AI icon still refused outside private chats')
}

// 8. audit: encrypted folders migrate with the same key, session files are owner-only
{
	const { statSync } = await import('node:fs')
	const folder = join(root, 'enc-src')
	const key = generateAuthKey()
	const src = await useMultiFileAuthState(folder, { encryptionKey: key })
	src.state.creds.me = { id: '212644444444@s.whatsapp.net' }
	await src.saveCreds()
	await src.state.keys.set({ 'pre-key': { 9: { public: Buffer.from([9]), private: Buffer.from([1]) } } })
	const single = await useSingleFileAuthState(join(root, 'enc-single.json'), { encryptionKey: key, migrateFrom: folder })
	assert.equal(single.state.creds.me.id, '212644444444@s.whatsapp.net', 'single-file migrates an encrypted folder')
	assert.equal(single.state.keys.get('pre-key', ['9'])['9'].public[0], 9)
	await single.close()
	await assert.rejects(useSingleFileAuthState(join(root, 'plain-single.json'), { migrateFrom: folder }), /pass the same encryptionKey/)
	let sq
	try { sq = await useSqliteAuthState(join(root, 'enc.db'), { encryptionKey: key, migrateFrom: folder }) }
	catch (error) { if (!/No SQLite driver/.test(error.message)) throw error }
	if (sq) {
		assert.equal(sq.state.creds.me.id, '212644444444@s.whatsapp.net', 'sqlite migrates an encrypted folder')
		assert.equal(sq.state.keys.get('pre-key', ['9'])['9'].public[0], 9)
		sq.close()
	}
	if (process.platform !== 'win32') {
		assert.equal(statSync(join(folder, 'creds.json')).mode & 0o777, 0o600, 'multi-file creds are owner-only')
		assert.equal(statSync(join(root, 'enc-single.json')).mode & 0o777, 0o600, 'single file is owner-only')
		if (sq) assert.equal(statSync(join(root, 'enc.db')).mode & 0o777, 0o600, 'database is owner-only')
	}
	ok('audit: encrypted folders migrate with the same key, refused without it; session files are owner-only')
}

rmSync(root, { recursive: true, force: true })
console.log('ALL PASS security-compat')
