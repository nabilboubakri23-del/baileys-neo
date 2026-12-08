// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo core (src/Core): the native implementations give the bytes recorded from
// @whiskeysockets/baileys-core in test/core/vectors.json, and only src/Core reaches that package.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expandAppStateKeys, generateContentMac, generateIndexMac, generatePatchMac, generateSnapshotMac, hkdf, LTHashAntiTampering, md5 } from '../src/Core/index.js'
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
	}
	ok('native code agrees with @whiskeysockets/baileys-core on random input')
}

console.log('ALL PASS core-native')
