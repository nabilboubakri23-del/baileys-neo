// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo core (src/Core): the native implementations give the bytes recorded from
// @whiskeysockets/baileys-core in test/core/vectors.json, and only src/Core reaches that package.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { calculateAgreement, calculateSignature, expandAppStateKeys, generateContentMac, generateIndexMac, generateKeyPair, generatePatchMac, generateSnapshotMac, hkdf, LTHashAntiTampering, md5, NoiseSession, processAppStatePatch, processAppStateSnapshot, verifySignature } from '../src/Core/index.js'
import { messageSecretCrypto, wasmMessageSecretCrypto } from '../src/Utils/message-secret-crypto.js'

const ok = (name) => console.log('ok', name)
const root = new URL('..', import.meta.url).pathname
const vectors = JSON.parse(readFileSync(join(root, 'test/core/vectors.json'), 'utf8'))
const hex = (value) => Buffer.from(value).toString('hex')
const bin = (value) => Buffer.from(value, 'hex')

for (const v of vectors.md5) assert.equal(hex(md5(bin(v.input))), v.output)
for (const v of vectors.hkdf) assert.equal(hex(hkdf(bin(v.input), v.length, { salt: v.salt && bin(v.salt), info: v.info })), v.output)
assert.equal(hkdf(Buffer.from('x'), 32).length, 32)
ok('md5 and hkdf match the recorded vectors')

for (const v of vectors.ltHash) {
	const base = bin(v.base)
	assert.equal(hex(new LTHashAntiTampering().subtractThenAdd(base, v.subtract.map(bin), v.add.map(bin))), v.output)
	assert.equal(hex(base), v.base, 'the base hash is not changed')
}
ok('LTHash subtractThenAdd matches the recorded vectors and leaves the base intact')

for (const v of vectors.appStateKeys) {
	const keys = expandAppStateKeys(bin(v.keyData))
	for (const name of ['indexKey', 'valueEncryptionKey', 'valueMacKey', 'snapshotMacKey', 'patchMacKey']) assert.equal(hex(keys[name]), v[name], name)
}
for (const v of vectors.contentMac) assert.equal(hex(generateContentMac(v.operation, bin(v.data), bin(v.keyId), bin(v.key))), v.output)
for (const v of vectors.indexMac) assert.equal(hex(generateIndexMac(bin(v.index), bin(v.key))), v.output)
for (const v of vectors.snapshotMac) {
	assert.equal(hex(generateSnapshotMac(bin(v.ltHash), BigInt(v.version), v.name, bin(v.key))), v.output)
	assert.equal(hex(generateSnapshotMac(bin(v.ltHash), v.version, v.name, bin(v.key))), v.output, 'number and bigint versions agree')
}
for (const v of vectors.patchMac) assert.equal(hex(generatePatchMac(bin(v.snapshotMac), v.valueMacs.map(bin), BigInt(v.version), v.name, bin(v.key))), v.output)
ok('app state keys and the content, index, snapshot and patch MACs match the recorded vectors')

assert.equal(wasmMessageSecretCrypto, undefined)
for (const v of vectors.addon) {
	const pair = { originalSender: v.originalSender, addonSender: v.addonSender }
	assert.equal(hex(messageSecretCrypto.deriveAddonKey(bin(v.secret), v.stanzaId, v.originalSender, v.addonSender, v.useCase)), v.key)
	assert.equal(hex(messageSecretCrypto.encryptAddon(bin(v.plaintext), bin(v.secret), bin(v.iv), v.stanzaId, pair, v.useCase)), v.ciphertext)
	const opened = messageSecretCrypto.decryptAddon(bin(v.ciphertext), bin(v.iv), bin(v.secret), v.stanzaId, [{ originalSender: 'a@s.whatsapp.net', addonSender: 'b@lid' }, pair], v.useCase)
	assert.equal(hex(opened.plaintext), v.plaintext)
	assert.equal(opened.index, 1)
}
for (const v of vectors.bot) {
	const candidate = { msgId: v.msgId, targetSender: v.targetSender, botJid: v.botJid }
	assert.equal(hex(messageSecretCrypto.deriveBotMessageKey(bin(v.secret), candidate)), v.key)
	assert.equal(hex(messageSecretCrypto.encryptBotMessage(bin(v.plaintext), bin(v.secret), bin(v.iv), candidate)), v.ciphertext)
	assert.equal(hex(messageSecretCrypto.decryptBotMessage(bin(v.ciphertext), bin(v.iv), bin(v.secret), [candidate]).plaintext), v.plaintext)
}
assert.throws(() => messageSecretCrypto.deriveAddonKey(Buffer.alloc(32), 'id', 'a', 'b', 'Unknown'), (error) => error.isBoom && error.output.statusCode === 400)
ok('message-secret crypto matches the recorded vectors on node:crypto; unknown use cases are 400')

for (const v of vectors.agreement) assert.equal(hex(calculateAgreement(bin(v.publicKey), bin(v.privateKey))), v.shared)
for (const v of vectors.signatures) assert.equal(verifySignature(bin(v.publicKey), bin(v.message), bin(v.signature)), v.valid)
for (const v of vectors.signatures.filter((v) => v.privateKey)) {
	const signature = calculateSignature(bin(v.privateKey), bin(v.message))
	assert.equal(signature.length, 64)
	assert.ok(verifySignature(bin(v.publicKey), bin(v.message), signature), 'native signature verifies')
	assert.ok(verifySignature(bin(v.publicKey).subarray(1), bin(v.message), signature), 'bare 32-byte public key is accepted')
	assert.equal(verifySignature(bin(v.publicKey), Buffer.concat([bin(v.message), Buffer.from([0])]), signature), false)
}
{
	const alice = generateKeyPair(), bob = generateKeyPair()
	assert.equal(alice.pubKey.length, 33)
	assert.equal(alice.pubKey[0], 5)
	assert.equal(alice.privKey.length, 32)
	assert.equal(hex(calculateAgreement(bob.pubKey, alice.privKey)), hex(calculateAgreement(alice.pubKey, bob.privKey)))
	assert.throws(() => verifySignature(alice.pubKey, Buffer.alloc(1), Buffer.alloc(10)), (error) => error.isBoom && error.output.statusCode === 400)
	assert.throws(() => verifySignature(Buffer.concat([Buffer.from([6]), alice.pubKey.subarray(1)]), Buffer.alloc(1), Buffer.alloc(64)), (error) => error.isBoom && error.output.statusCode === 400)
	assert.throws(() => calculateAgreement(Buffer.concat([Buffer.from([5]), Buffer.alloc(32)]), alice.privKey), /key agreement failed/)
}
ok('Curve25519 agreement and XEdDSA signatures match the recorded vectors; malformed input throws')

for (const v of vectors.noise) {
	const session = new NoiseSession(bin(v.publicKey), bin(v.header), v.routingInfo ? bin(v.routingInfo) : undefined)
	assert.equal(hex(session.getHash()), v.initialHash)
	assert.equal(hex(session.encodeFrameRaw(bin(v.hello))), v.helloFrame, 'first frame carries the intro header')
	session.authenticate(bin(v.ephemeral))
	session.mixIntoKey(bin(v.mix1))
	assert.equal(hex(session.encrypt(bin(v.handshakePlaintext))), v.handshakeCiphertext)
	assert.equal(hex(session.getHash()), v.handshakeHash)
	session.mixIntoKey(bin(v.mix2))
	session.finishInit()
	assert.equal(session.isFinished, true)
	assert.deepEqual(v.transportPlaintexts.map((p) => hex(session.encodeFrameRaw(bin(p)))), v.transportFrames)
	const frame = bin(v.serverFrame)
	session.feedFrames(frame.subarray(0, 10))
	assert.equal(session.nextFrameRaw(), undefined, 'a partial frame waits')
	assert.equal(session.bufferedBytes, 10)
	session.feedFrames(frame.subarray(10))
	assert.equal(hex(session.nextFrameRaw()), v.serverPlaintext)
	assert.equal(session.bufferedBytes, 0)
	const tampered = Buffer.from(frame)
	tampered[5] ^= 1
	const other = new NoiseSession(bin(v.publicKey), bin(v.header))
	other.mixIntoKey(bin(v.mix1))
	other.mixIntoKey(bin(v.mix2))
	other.finishInit()
	other.feedFrames(tampered)
	assert.throws(() => other.nextFrameRaw())
}
ok('Noise session: handshake hash, encryption, frames and transport decryption match the recorded transcripts')

{
	const { proto } = await import('protococktail')
	const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v
	const decodeActions = (batch) => batch.actions().map((a) => {
		const d = proto.SyncActionData.decode(a)
		return { index: Buffer.from(d.index ?? []).toString(), value: d.value ? sortKeys(proto.SyncActionValue.toObject(d.value, { longs: String, bytes: String })) : null }
	})
	const outcome = (run) => {
		try {
			const batch = run()
			return { version: String(batch.version), hash: hex(batch.hash), added: [...batch.addedMacs()].map(([i, v]) => [i, hex(v)]), removed: batch.removedMacs().map(hex), actions: decodeActions(batch) }
		} catch (error) {
			return { error: error.name, message: error.message }
		}
	}
	const asMap = (record) => new Map(Object.entries(record).map(([id, value]) => [id, bin(value)]))
	const keys = asMap(vectors.appState.keys)
	const expected = (e) => e.error ? e : { ...e, actions: e.actions.map((a) => { const d = proto.SyncActionData.decode(bin(a)); return { index: Buffer.from(d.index ?? []).toString(), value: d.value ? sortKeys(proto.SyncActionValue.toObject(d.value, { longs: String, bytes: String })) : null } }) }
	for (const c of vectors.appState.cases) {
		const got = c.kind === 'snapshot'
			? outcome(() => processAppStateSnapshot(c.name, bin(c.bytes), keys, c.validate))
			: outcome(() => processAppStatePatch(c.name, bin(c.bytes), BigInt(c.version), bin(c.hash), keys, asMap(c.previousMacs), c.validate))
		assert.deepEqual(got, expected(c.expect), c.label)
	}
	const decodeKeys = asMap(vectors.appState.decodeKey)
	for (const c of vectors.appState.decode) {
		let got
		try {
			got = decodeActions(processAppStatePatch('regular', bin(c.patch), 0n, new Uint8Array(128), decodeKeys, new Map(), false))
		} catch (error) {
			got = { error: error.message }
		}
		assert.deepEqual(got, c.expect, c.label)
	}
	const failure = outcome(() => processAppStateSnapshot('regular', bin(vectors.appState.cases.find((c) => c.expect.error === 'AppStateKeyNotFound').bytes), new Map(), true))
	assert.equal(failure.error, 'AppStateKeyNotFound')
}
ok('app state snapshots and patches: hash, MACs, actions and every error match the recorded core outcomes')

// Only src/Core reaches @whiskeysockets/baileys-core
const walk = (dir) => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name)
	return statSync(path).isDirectory() ? walk(path) : [path]
})
const importers = walk(join(root, 'src'))
	.filter((file) => !file.includes('/src/Core/'))
	.filter((file) => /from ['"]@whiskeysockets\/baileys-core['"]/.test(readFileSync(file, 'utf8')))
assert.deepEqual(importers, [], 'only src/Core imports @whiskeysockets/baileys-core')
ok('only src/Core imports @whiskeysockets/baileys-core')

// While the package is still installed, the native code must agree with it on fresh random input
let core
try {
	core = await import('@whiskeysockets/baileys-core')
}
catch {
	core = undefined
}
if (core) {
	const { randomBytes } = await import('node:crypto')
	for (let i = 0; i < 25; i++) {
		const input = randomBytes(1 + i * 11), key = randomBytes(32)
		assert.equal(hex(md5(input)), hex(core.md5(input)))
		assert.equal(hex(hkdf(input, 80, { info: 'x' })), hex(core.hkdf(input, 80, { info: 'x' })))
		const base = randomBytes(128), items = [randomBytes(32), randomBytes(32)]
		assert.equal(hex(new LTHashAntiTampering().subtractThenAdd(base, [items[0]], [items[1]])), hex(new core.LTHashAntiTampering().subtractThenAdd(base, [items[0]], [items[1]])))
		assert.equal(hex(generateContentMac(1, input, key.subarray(0, 6), key)), hex(core.generateContentMac(1, input, key.subarray(0, 6), key)))
		const ours = generateKeyPair(), theirs = core.generateKeyPair()
		assert.equal(hex(calculateAgreement(theirs.pubKey, ours.privKey)), hex(core.calculateAgreement(theirs.pubKey, ours.privKey)))
		assert.ok(core.verifySignature(ours.pubKey, input, calculateSignature(ours.privKey, input)), 'the package accepts native signatures')
		assert.ok(verifySignature(theirs.pubKey, input, core.calculateSignature(theirs.privKey, input)), 'native code accepts the package signatures')
	}
	ok('native code agrees with @whiskeysockets/baileys-core on random input')
}

console.log('ALL PASS core-native')
