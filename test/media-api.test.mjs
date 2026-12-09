// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 6: the Media category. The media engine, image backends, FFmpeg and sticker packs
// have their own suites (media-engine, media-image, ffmpeg, library-fixes); this suite covers the
// rest of docs/api/media.md: media connection, hosts and URLs, downloads, audio metadata, link
// previews, extensions and the category's constants.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import {
	ALBUM_MEDIA_TYPES,
	DEFAULT_MAX_ALBUM_ITEMS,
	FFMPEG_TIMEOUT_MS,
	MEDIA_ENGINE_TYPES,
	STICKER_PACK_MAX_STICKERS,
	assertMediaContent,
	assertPublicHttpUrl,
	describeMediaSource,
	detectMediaType,
	detectMessageMediaType,
	downloadContentFromMessage,
	extensionForMediaMessage,
	extractUrlFromText,
	generateLinkPreviewIfRequired,
	getAudioDuration,
	getAudioWaveform,
	getUrlInfo,
	getWAUploadToServer,
	isWhatsAppMediaHost,
	normalizeMediaContent,
	prepareWAMessageMedia,
	runFFmpeg,
	toMediaSource
} from '../src/index.js'
import { createMockServer, recordingLogger } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.statusCode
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

/** A mono 16-bit PCM WAV of `seconds`, a sine wave that grows louder, so the waveform rises. */
const wav = (seconds, rate = 8000) => {
	const samples = seconds * rate
	const data = Buffer.alloc(samples * 2)
	for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(Math.sin(i / 4) * 32767 * (i / samples)), i * 2)
	const header = Buffer.alloc(44)
	header.write('RIFF', 0)
	header.writeUInt32LE(36 + data.length, 4)
	header.write('WAVEfmt ', 8)
	header.writeUInt32LE(16, 16)
	header.writeUInt16LE(1, 20)
	header.writeUInt16LE(1, 22)
	header.writeUInt32LE(rate, 24)
	header.writeUInt32LE(rate * 2, 28)
	header.writeUInt16LE(2, 32)
	header.writeUInt16LE(16, 34)
	header.write('data', 36)
	header.writeUInt32LE(data.length, 40)
	return Buffer.concat([header, data])
}

// 1 media connection: refreshMediaConn, getMediaHost, getMediaUrl, waUploadToServer
{
	let answered = 0
	const server = createMockServer({
		respond: (node) => {
			if (node.attrs.xmlns !== 'w:m') return undefined
			answered += 1
			return { tag: 'media_conn', attrs: { auth: 'AUTH1', ttl: '300' }, content: [{ tag: 'host', attrs: { hostname: 'mmg.whatsapp.net', maxContentLengthBytes: '104857600' } }] }
		}
	})
	const { sock } = server
	assert.equal(sock.getMediaHost(), 'mmg.whatsapp.net', 'the default host before the first media connection')
	const conn = await sock.refreshMediaConn()
	assert.deepEqual([conn.auth, conn.ttl, conn.hosts], ['AUTH1', 300, [{ hostname: 'mmg.whatsapp.net', maxContentLengthBytes: 104857600 }]])
	assert.ok(conn.fetchDate instanceof Date)
	assert.equal(sock.getMediaHost(), 'mmg.whatsapp.net')
	assert.equal(await sock.refreshMediaConn(), conn, 'cached within its ttl')
	await sock.refreshMediaConn(true)
	assert.equal(answered, 2, 'forceGet fetches again')
	assert.equal(sock.getMediaUrl('/v/t62.7118-24/abc?ccb=11'), 'https://mmg.whatsapp.net/v/t62.7118-24/abc?ccb=11')
	throwsWith(() => sock.getMediaUrl('@evil.example/x'), 403) // Baileys-Neo (NABIL): MEDIA_URL_REJECTED
	assert.equal(typeof sock.waUploadToServer, 'function')
	assert.equal(typeof getWAUploadToServer({ logger: recordingLogger(), options: {} }, sock.refreshMediaConn), 'function')
	await server.close()
	ok('refreshMediaConn (cache, force), getMediaHost, getMediaUrl, waUploadToServer, getWAUploadToServer')
}

// 2 hosts and downloads
{
	assert.equal(isWhatsAppMediaHost('mmg.whatsapp.net'), true)
	assert.equal(isWhatsAppMediaHost('MEDIA-AMS2-1.CDN.WHATSAPP.NET'), true)
	assert.equal(isWhatsAppMediaHost('a.whatsapp.net'), false, 'the placeholder host does not serve media')
	assert.equal(isWhatsAppMediaHost('whatsapp.net.evil.example'), false)
	assert.equal(isWhatsAppMediaHost(undefined), false)
	const media = { mediaKey: Buffer.alloc(32, 1) }
	await rejectsWith(downloadContentFromMessage({ ...media, url: 'https://evil.example/file.enc' }, 'image'), 403, /not on a WhatsApp media host/)
	await rejectsWith(downloadContentFromMessage({ ...media, url: 'http://mmg.whatsapp.net/file.enc' }, 'image'), 403, /not on a WhatsApp media host/)
	await rejectsWith(downloadContentFromMessage(media, 'image'), 400, /No valid media URL/)
	await rejectsWith(downloadContentFromMessage({ ...media, directPath: '@evil.example/x' }, 'image'), 403)
	ok('isWhatsAppMediaHost and downloadContentFromMessage: only WhatsApp media hosts, 403 (MEDIA_URL_REJECTED) otherwise')
}

// 3 media content and extensions
{
	const image = { mimetype: 'image/jpeg', url: 'https://mmg.whatsapp.net/x' }
	assert.equal(assertMediaContent({ imageMessage: image }), image)
	assert.equal(assertMediaContent({ viewOnceMessageV2: { message: { videoMessage: { mimetype: 'video/mp4' } } } }).mimetype, 'video/mp4', 'wrapped media is found')
	throwsWith(() => assertMediaContent({ conversation: 'x' }), 400, /not a media message/)
	assert.equal(extensionForMediaMessage({ messageContextInfo: {}, imageMessage: image }), 'jpeg', 'messageContextInfo first does not matter')
	assert.equal(extensionForMediaMessage({ audioMessage: { mimetype: 'audio/ogg; codecs=opus' } }), 'ogg')
	assert.equal(extensionForMediaMessage({ documentMessage: { mimetype: 'application/pdf' } }), 'pdf')
	assert.equal(extensionForMediaMessage({ locationMessage: { degreesLatitude: 33.5 } }), 'jpeg', 'no leading dot, like every other type')
	assert.equal(extensionForMediaMessage({ stickerMessage: {} }), undefined, 'no mimetype: undefined')
	assert.equal(detectMediaType({ video: { url: './a.mp4' } }), 'video')
	assert.equal(detectMessageMediaType({ stickerMessage: {} }), 'sticker')
	assert.equal(normalizeMediaContent({ image: Buffer.from('x') }).image.length, 1)
	assert.deepEqual(describeMediaSource({ url: 'https://example.com/a.jpg' }), { kind: 'remote', url: 'https://example.com/a.jpg' })
	assert.deepEqual(describeMediaSource(Buffer.from('ab')), { kind: 'buffer', size: 2 })
	assert.deepEqual(toMediaSource('https://example.com/a.jpg'), { url: 'https://example.com/a.jpg' })
	ok('assertMediaContent, extensionForMediaMessage, detectMediaType, detectMessageMediaType, normalizeMediaContent, describeMediaSource, toMediaSource')
}

// 3b prepareWAMessageMedia: encrypt, upload, build the message
{
	const uploads = []
	const upload = async (path, options) => (uploads.push(options), { mediaUrl: 'https://mmg.whatsapp.net/d/f/x.enc', directPath: '/v/t62.7119-24/x' })
	const { documentMessage } = await prepareWAMessageMedia({ document: Buffer.from('%PDF-1.4 neo'), mimetype: 'application/pdf', fileName: 'neo.pdf' }, { upload })
	assert.deepEqual([documentMessage.mimetype, documentMessage.fileName, Number(documentMessage.fileLength), documentMessage.directPath], ['application/pdf', 'neo.pdf', 12, '/v/t62.7119-24/x'])
	assert.equal(documentMessage.mediaKey.length, 32, 'a fresh media key')
	assert.equal(uploads[0].mediaType, 'document')
	assert.equal(uploads[0].fileEncSha256B64, Buffer.from(documentMessage.fileEncSha256).toString('base64'), 'uploaded under its encrypted hash')
	const { documentMessage: unnamed } = await prepareWAMessageMedia({ document: Buffer.from('x') }, { upload })
	assert.equal(unnamed.fileName, 'file', 'a document without a name is called file')
	await rejectsWith(prepareWAMessageMedia({ text: 'x' }, { upload }), 400, /Invalid media type/)
	ok('prepareWAMessageMedia: encrypted upload, message fields, 400 for non-media')
}

// 4 audio metadata
{
	const audio = wav(2)
	assert.ok(Math.abs((await getAudioDuration(audio)) - 2) < 0.01, 'duration in seconds')
	const canDecode = await runFFmpeg(['-version']).then(() => true, () => import('audio-decode').then(() => true, () => false))
	const waveform = await getAudioWaveform(audio)
	if (canDecode) {
		assert.equal(waveform.length, 64, 'WhatsApp draws 64 bars')
		assert.ok(waveform.every((bar) => bar >= 0 && bar <= 100))
		assert.equal(Math.max(...waveform), 100, 'the loudest bar is 100')
		assert.ok(waveform[60] > waveform[3], 'a growing signal gives rising bars')
	} else {
		console.log('skip waveform bars: neither ffmpeg nor audio-decode is installed')
		assert.equal(waveform, undefined)
	}
	const logger = recordingLogger()
	assert.equal(await getAudioWaveform(Buffer.from('not audio'), logger), undefined, 'undecodable audio: no waveform')
	assert.ok(logger.records.some((record) => record.level === 'debug'))
	ok('getAudioDuration and getAudioWaveform: seconds, 64 bars scaled to 100, undefined when undecodable')
}

// 5 links and previews
{
	assert.equal(extractUrlFromText('see https://example.com/page?x=1 now'), 'https://example.com/page?x=1')
	assert.equal(extractUrlFromText('no link here'), undefined)
	assert.equal(extractUrlFromText(undefined), undefined)
	const seen = []
	const info = await generateLinkPreviewIfRequired('read https://example.com', async (url) => (seen.push(url), { title: 'Example' }))
	assert.deepEqual([seen, info], [['https://example.com'], { title: 'Example' }])
	assert.equal(await generateLinkPreviewIfRequired('no link', async () => assert.fail('not called')), undefined)
	const logger = recordingLogger()
	assert.equal(await generateLinkPreviewIfRequired('https://example.com', async () => { throw new Error('offline') }, logger), undefined, 'a failed preview is skipped')
	assert.ok(logger.records.some((record) => record.level === 'warn'))

	await rejectsWith(assertPublicHttpUrl('not a url'), 400, /Invalid link preview URL/)
	await rejectsWith(assertPublicHttpUrl('ftp://example.com/file'), 400, /http or https/)
	await rejectsWith(assertPublicHttpUrl('http://127.0.0.1:8080/'), 403, /public address/)
	await rejectsWith(assertPublicHttpUrl('http://[::1]/'), 403)
	await rejectsWith(assertPublicHttpUrl('http://192.168.1.10/'), 403)

	const local = createServer((request, response) => response.end('<html><head><title>Private</title></head></html>'))
	await new Promise((resolve) => local.listen(0, '127.0.0.1', resolve))
	await rejectsWith(getUrlInfo(`http://127.0.0.1:${local.address().port}/`), 403, /public address/)
	local.close()
	assert.equal(await getUrlInfo(undefined), undefined)
	assert.equal(await getUrlInfo('   '), undefined)
	ok('extractUrlFromText, generateLinkPreviewIfRequired, assertPublicHttpUrl, getUrlInfo refuses private addresses')
}

// 6 constants
{
	assert.deepEqual([...MEDIA_ENGINE_TYPES], ['image', 'video', 'audio', 'sticker', 'document'])
	assert.deepEqual([...ALBUM_MEDIA_TYPES], ['image', 'video'])
	assert.equal(DEFAULT_MAX_ALBUM_ITEMS, 30)
	assert.equal(STICKER_PACK_MAX_STICKERS, 60)
	assert.equal(FFMPEG_TIMEOUT_MS, 30_000)
	ok('MEDIA_ENGINE_TYPES, ALBUM_MEDIA_TYPES, DEFAULT_MAX_ALBUM_ITEMS, STICKER_PACK_MAX_STICKERS, FFMPEG_TIMEOUT_MS')
}

console.log('ALL PASS media-api')
