// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Unified Media Engine: detection, normalization, validation, albums, concurrency,
// newsletter routing, encrypted round trip, expired-media recovery, rehost, socket wiring.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
	ALBUM_MEDIA_TYPES,
	MEDIA_ENGINE_TYPES,
	createMediaEngine,
	createMediaEngineFromSocket,
	describeMediaSource,
	detectMediaType,
	detectMessageMediaType,
	normalizeMediaContent
} from '../src/index.js'

const ok = name => console.log('ok', name)
const silent = { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() { return silent } }
const channel = '120363000000000001@newsletter'
const chat = '1234567890@s.whatsapp.net'
const noThumb = { jpegThumbnail: Buffer.alloc(0) }
const fakeUpload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' })

// 1. detection and normalization
assert.deepEqual([...MEDIA_ENGINE_TYPES], ['image', 'video', 'audio', 'sticker', 'document'])
assert.deepEqual([...ALBUM_MEDIA_TYPES], ['image', 'video'])
assert.equal(detectMediaType({ image: Buffer.alloc(0) }), 'image')
assert.equal(detectMediaType({ type: 'video', source: Buffer.alloc(1) }), 'video')
assert.equal(detectMediaType({ type: 'gif', source: Buffer.alloc(1) }), undefined)
assert.equal(detectMediaType({ albumMessage: [] }), undefined)
assert.equal(detectMediaType(null), undefined)
assert.equal(detectMediaType([{ image: 1 }]), undefined)
assert.throws(() => detectMediaType({ image: {}, audio: {} }), /Expected one media type/)
assert.equal(detectMessageMediaType({ videoMessage: {} }), 'video')
assert.equal(detectMessageMediaType({ viewOnceMessage: { message: { imageMessage: { url: 'u' } } } }), 'image')
assert.equal(detectMessageMediaType({ conversation: 'hi' }), undefined)
assert.throws(() => detectMessageMediaType({ imageMessage: {}, stickerMessage: {} }), /Expected one media message/)
assert.deepEqual(normalizeMediaContent({ type: 'audio', source: Buffer.from('a'), ptt: true }), { audio: Buffer.from('a'), ptt: true })
assert.throws(() => normalizeMediaContent({ type: 'gif', source: Buffer.alloc(1) }), /Unsupported media type "gif"/)
assert.throws(() => normalizeMediaContent({ text: 'hi' }), /Content must contain/)
ok('detection and the { type, source } descriptor')

// 2. source description
assert.deepEqual(describeMediaSource(Buffer.alloc(4)), { kind: 'buffer', size: 4 })
assert.deepEqual(describeMediaSource({ url: 'data:text/plain;base64,aGVsbG8=' }), { kind: 'data-url', size: 5 })
assert.equal(describeMediaSource({ url: 'https://example.com/a.jpg' }).kind, 'remote')
assert.equal(describeMediaSource({ url: new URL('https://example.com/a.jpg') }).kind, 'remote')
assert.equal(describeMediaSource({ url: './a.jpg' }).kind, 'file')
assert.equal(describeMediaSource({ stream: {} }).kind, 'stream')
assert.equal(describeMediaSource('nope').kind, 'unknown')
ok('describeMediaSource covers buffer, data URL, remote, file and stream')

// 3. construction and validation errors
assert.throws(() => createMediaEngine({}), /requires an upload function/)
assert.throws(() => createMediaEngine({ upload: fakeUpload, concurrency: 0 }), /concurrency/)
assert.throws(() => createMediaEngine({ upload: fakeUpload, maxAlbumItems: 1 }), /maxAlbumItems/)
assert.throws(() => createMediaEngine({ upload: fakeUpload, limits: { gif: 10 } }), /Unknown media type/)
assert.throws(() => createMediaEngine({ upload: fakeUpload, limits: { image: -1 } }), /positive number/)

const dir = mkdtempSync(join(tmpdir(), 'neo-media-engine-'))
const bigFile = join(dir, 'big.bin')
writeFileSync(bigFile, Buffer.alloc(2048))
const limited = createMediaEngine({ upload: fakeUpload, limits: { document: 1024, image: 10 }, defaults: { logger: silent } })
await assert.rejects(limited.prepare({ image: Buffer.alloc(11), ...noThumb }), err => err.output?.statusCode === 413 && /above the 10 byte limit/.test(err.message))
await assert.rejects(limited.prepare({ document: { url: bigFile }, fileName: 'big.bin' }), err => err.output?.statusCode === 413)
await assert.rejects(limited.prepare({ document: { url: join(dir, 'missing.bin') } }), err => err.output?.statusCode === 404 && /not found/.test(err.message))
await assert.rejects(limited.prepare({ image: 'not a source' }), /Invalid image source/)
await assert.rejects(limited.prepare({ text: 'not media' }), /Content must contain/)
await assert.rejects(limited.prepareMany([], {}), /non-empty array/)
ok('limits (buffer and file), missing files and bad sources fail before upload')

// 4. prepare: classic and descriptor shapes produce real encrypted media messages
const uploads = []
const recordingUpload = async (filePath, opts) => {
	uploads.push({ bytes: readFileSync(filePath), opts })
	return { mediaUrl: `https://mmg.whatsapp.net/v/t62/${uploads.length}`, directPath: `/v/t62/${uploads.length}` }
}
const events = []
const engine = createMediaEngine({ upload: recordingUpload, defaults: { logger: silent }, onEvent: e => events.push(e) })
const doc = await engine.prepare({ type: 'document', source: Buffer.from('hello neo'), fileName: 'neo.txt', mimetype: 'text/plain', caption: 'Doc' })
assert.equal(doc.documentMessage.fileName, 'neo.txt')
assert.equal(doc.documentMessage.caption, 'Doc')
assert.equal(doc.documentMessage.directPath, '/v/t62/1')
assert.equal(Number(doc.documentMessage.fileLength), 9)
assert.equal(doc.documentMessage.mediaKey.length, 32)
assert.notDeepEqual(uploads[0].bytes.subarray(0, 9), Buffer.from('hello neo'), 'chat media is uploaded encrypted')
assert.deepEqual(events.map(e => e.stage), ['prepare:start', 'prepare:done'])
assert.equal(events[0].target, 'chat')
assert.equal(events[0].source, 'buffer')
assert.equal(typeof events[1].durationMs, 'number')
ok('prepare encrypts and uploads; descriptor shape works; lifecycle events fire')

// 5. newsletter targets use the raw channel upload path
uploads.length = 0
events.length = 0
const channelImage = await engine.prepare({ image: Buffer.from('raw-image'), ...noThumb }, { jid: channel })
assert.ok(channelImage.imageMessage)
assert.equal(uploads[0].opts.newsletter, true)
assert.deepEqual(uploads[0].bytes, Buffer.from('raw-image'), 'channel media is uploaded unencrypted')
assert.equal(events[0].target, 'newsletter')
ok('newsletter jid routes through the unencrypted channel upload')

// 6. albums: rules, counts, order under concurrency
assert.throws(() => engine.validateAlbum('x'), /must be an array/)
assert.throws(() => engine.validateAlbum([{ image: Buffer.alloc(1) }]), /at least 2/)
assert.throws(() => engine.validateAlbum([{ image: Buffer.alloc(1) }, { audio: Buffer.alloc(1) }]), /Album item 1 is audio/)
const small = createMediaEngine({ upload: fakeUpload, maxAlbumItems: 2 })
assert.throws(() => small.validateAlbum([{ image: Buffer.alloc(1) }, { image: Buffer.alloc(1) }, { image: Buffer.alloc(1) }]), /at most 2 items/)

let inFlight = 0
let peak = 0
const slowUpload = async (_filePath, opts) => {
	inFlight++
	peak = Math.max(peak, inFlight)
	await new Promise(resolve => setTimeout(resolve, 15))
	inFlight--
	return { mediaUrl: 'https://mmg.whatsapp.net/a', directPath: `/${opts.fileEncSha256B64}` }
}
const parallel = createMediaEngine({ upload: slowUpload, concurrency: 3, defaults: { logger: silent } })
const items = Array.from({ length: 6 }, (_, i) => ({ image: Buffer.from(`img-${i}`), caption: `#${i}`, ...noThumb }))
const album = await parallel.prepareAlbum(items)
assert.deepEqual(album.albumMessage, { expectedImageCount: 6, expectedVideoCount: 0 })
assert.deepEqual(album.items.map(m => m.imageMessage.caption), ['#0', '#1', '#2', '#3', '#4', '#5'])
assert.equal(peak, 3, 'never more than `concurrency` uploads at once')

let uploadedBeforeFailure = 0
const failFast = createMediaEngine({ upload: async () => { uploadedBeforeFailure++; return {} }, defaults: { logger: silent } })
await assert.rejects(failFast.prepareMany([{ image: Buffer.from('a'), ...noThumb }, { image: 'bad' }]), /Invalid image source/)
assert.equal(uploadedBeforeFailure, 0, 'a bad item stops the batch before any upload')
ok('albums: validation, counts, input order kept with bounded concurrency, fail-fast batches')

// 7. download: real encrypt -> upload -> download -> decrypt round trip
const store = new Map()
const storingUpload = async (filePath) => {
	const path = `/v/t62/media-${store.size}`
	store.set(path, readFileSync(filePath))
	return { mediaUrl: `https://mmg.whatsapp.net${path}`, directPath: path }
}
let expireNext = false
const fetchCalls = []
globalThis.fetch = async (url) => {
	const { pathname } = new URL(url)
	fetchCalls.push(pathname)
	if (expireNext) {
		expireNext = false
		return new Response('gone', { status: 410 })
	}
	const body = store.get(pathname)
	return body ? new Response(body, { status: 200 }) : new Response('missing', { status: 404 })
}

const reuploads = []
const roundTrip = createMediaEngine({
	upload: storingUpload,
	defaults: { logger: silent },
	reupload: async message => {
		reuploads.push(message.key.id)
		// The sender's device re-uploads: copy the bytes to a fresh path, like WhatsApp does.
		const media = message.message.documentMessage
		const freshPath = `${media.directPath}-fresh`
		store.set(freshPath, store.get(media.directPath))
		media.directPath = freshPath
		return message
	}
})
const original = Buffer.from('Baileys-Neo unified media engine round trip '.repeat(50))
const prepared = await roundTrip.prepare({ document: original, fileName: 'round.txt', mimetype: 'text/plain', caption: 'rt' })
const received = { key: { id: 'MSG1', remoteJid: chat }, message: prepared }
assert.deepEqual(await roundTrip.download(received), original)
const stream = await roundTrip.download(received, { as: 'stream' })
const chunks = []
for await (const chunk of stream) chunks.push(chunk)
assert.deepEqual(Buffer.concat(chunks), original)
await assert.rejects(roundTrip.download(received, { as: 'file' }), /as must be/)
await assert.rejects(roundTrip.download({ key: {}, message: { conversation: 'x' } }), /does not contain supported media/)
ok('download decrypts the uploaded media as buffer and as stream')

// 8. expired media (HTTP 410) recovers through the device re-upload request
expireNext = true
assert.deepEqual(await roundTrip.download(received), original)
assert.deepEqual(reuploads, ['MSG1'])
assert.match(fetchCalls.at(-1), /-fresh$/)
expireNext = true
await assert.rejects(roundTrip.download(received, { reuploadOnExpired: false }), err => err.output?.statusCode === 410)
assert.deepEqual(reuploads, ['MSG1'], 'no re-upload when disabled')
ok('expired media is re-requested from the device and downloaded again')

// 9. rehost: received chat media becomes fresh channel media, metadata kept
const beforeRehost = store.size
const rehosted = await roundTrip.rehost(received, { jid: channel, overrides: { caption: 'for the channel' } })
assert.equal(store.size, beforeRehost + 1, 'a new upload was made')
assert.deepEqual([...store.values()].at(-1), original, 'channel copy is the decrypted original')
assert.equal(rehosted.documentMessage.fileName, 'round.txt')
assert.equal(rehosted.documentMessage.mimetype, 'text/plain')
assert.equal(rehosted.documentMessage.caption, 'for the channel')
const asContent = await roundTrip.toContent(received)
assert.deepEqual(asContent, { document: original, caption: 'rt', mimetype: 'text/plain', fileName: 'round.txt' })
ok('rehost and toContent turn received media back into sendable media')

// 10. reupload guards
const bare = createMediaEngine({ upload: fakeUpload })
await assert.rejects(bare.reupload({ message: { conversation: 'hello' } }), /does not contain/)
await assert.rejects(bare.reupload({ message: { imageMessage: {} } }), /No reupload handler/)
await assert.rejects(bare.send(chat, { image: Buffer.alloc(1) }), /No send function/)
ok('reupload and send report missing handlers clearly')

// 11. socket wiring: send / sendAlbum go through sock.sendMessage; hooks never break delivery
assert.throws(() => createMediaEngineFromSocket({}), /requires a socket/)
const sent = []
const sock = {
	logger: silent,
	waUploadToServer: fakeUpload,
	updateMediaMessage: async m => m,
	sendMessage: async (jid, content, options) => {
		sent.push({ jid, content, options })
		return { key: { id: String(sent.length) } }
	},
	downloadMediaMessage: async () => Buffer.from('via socket')
}
const media = createMediaEngineFromSocket(sock, { onEvent() { throw new Error('broken hook') } })
await media.send(chat, { type: 'image', source: Buffer.alloc(1), caption: 'hi' }, { quoted: undefined })
assert.deepEqual(sent[0].content, { image: Buffer.alloc(1), caption: 'hi' })
await media.sendAlbum(chat, [{ image: Buffer.alloc(1) }, { type: 'video', source: Buffer.alloc(1) }], { contextInfo: { isForwarded: true } })
assert.deepEqual(sent[1].content, { album: [{ image: Buffer.alloc(1) }, { video: Buffer.alloc(1) }], contextInfo: { isForwarded: true } })
await assert.rejects(media.sendAlbum(chat, [{ image: Buffer.alloc(1) }, { sticker: Buffer.alloc(1) }]), /albums accept only/)
assert.equal(sent.length, 2, 'an invalid album sends nothing')
assert.deepEqual(await media.download({ key: {}, message: { audioMessage: { url: 'x' } } }), Buffer.from('via socket'))
ok('createMediaEngineFromSocket wires send, sendAlbum, download; a throwing hook is contained')

console.log('ALL PASS media-engine')
