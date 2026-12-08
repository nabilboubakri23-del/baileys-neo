// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.6: table-driven media matrix for encryption, upload metadata and protobuf output.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { prepareWAMessageMedia } from '../src/index.js'

const payload = Buffer.from('Baileys-Neo media matrix fixture')
const logger = { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }
const cases = [
	{ type: 'image', mime: 'image/jpeg', proto: 'imageMessage', extra: { jpegThumbnail: Buffer.from('thumbnail') } },
	{ type: 'video', mime: 'video/mp4', proto: 'videoMessage', extra: { jpegThumbnail: Buffer.from('thumbnail') } },
	{ type: 'audio', mime: 'audio/ogg; codecs=opus', proto: 'audioMessage', extra: { seconds: 2 } },
	{ type: 'audio', mime: 'audio/ogg; codecs=opus', proto: 'audioMessage', extra: { ptt: true, seconds: 2, waveform: Uint8Array.from([1, 5, 10]) } },
	{ type: 'sticker', mime: 'image/webp', proto: 'stickerMessage' },
	{ type: 'document', mime: 'application/pdf', proto: 'documentMessage', extra: { fileName: 'neo.pdf' } }
]

for (const [index, item] of cases.entries()) {
	const uploads = []
	const upload = async (path, options) => {
		const encrypted = await readFile(path)
		assert.ok(encrypted.length > 0, `${item.type} encrypted upload is non-empty`)
		uploads.push({ ...options, encryptedLength: encrypted.length })
		return { mediaUrl: `https://mmg.whatsapp.net/d/f/${index}.enc`, directPath: `/v/t62.7119-24/${index}` }
	}
	const output = await prepareWAMessageMedia(
		{ [item.type]: payload, mimetype: item.mime, ...item.extra },
		{ upload, logger }
	)
	assert.ok(output[item.proto], `${item.type} builds ${item.proto}`)
	assert.equal(output[item.proto].mimetype, item.mime)
	assert.equal(output[item.proto].directPath, `/v/t62.7119-24/${index}`)
	assert.equal(Number(output[item.proto].fileLength), payload.length)
	assert.equal(output[item.proto].mediaKey.length, 32)
	assert.equal(output[item.proto].fileSha256.length, 32)
	assert.equal(output[item.proto].fileEncSha256.length, 32)
	assert.equal(uploads.length, 1, `${item.type} uploads once`)
	assert.equal(uploads[0].mediaType, item.type)
	assert.equal(uploads[0].fileEncSha256B64, Buffer.from(output[item.proto].fileEncSha256).toString('base64'))
}

console.log(`ALL PASS media-matrix (${cases.length} media cases across ${new Set(cases.map(({ type }) => type)).size} media types)`)
