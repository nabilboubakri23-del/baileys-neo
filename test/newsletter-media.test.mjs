// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Newsletter media: server thumbnail/transcode flags, thumbnail fields, audio info.
import assert from 'node:assert/strict'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getWAUploadToServer, prepareWAMessageMedia } from '../src/index.js'

const ok = (name) => console.log('ok', name)
const silent = { debug() {}, warn() {}, info() {}, error() {}, trace() {}, child() { return silent } }
const channel = '120363000000000001@newsletter'

// 1. upload URL flags and thumbnail_info
const seen = []
https.request = (opts, cb) => {
	seen.push(opts.path)
	const req = new EventEmitter()
	req.write = () => true
	req.end = () => {
		const res = new EventEmitter()
		res.statusCode = 200
		res.headers = {}
		res.setEncoding = () => {}
		cb(res)
		res.emit('data', JSON.stringify({ url: 'https://mmg/x', direct_path: '/x', thumbnail_info: { thumbnail_direct_path: '/thumb', thumbnail_sha256: 'AAAA' } }))
		res.emit('end')
	}
	req.destroy = () => {}
	req.setTimeout = () => req
	return req
}
syncBuiltinESMExports()
const dir = mkdtempSync(join(tmpdir(), 'neo-nl-'))
const file = join(dir, 'f')
execFileSync('sh', ['-c', `printf data > ${file}`])
const upload = getWAUploadToServer({ customUploadHosts: [], logger: silent, options: {} }, async () => ({ hosts: [{ hostname: 'mmg.test' }], auth: 'a' }))

const video = await upload(file, { mediaType: 'video', fileEncSha256B64: 'abc', newsletter: true })
assert.match(seen.at(-1), /^\/newsletter\/newsletter-video\/.*&server_thumb_gen=1&server_transcode=1$/)
assert.equal(video.thumbnailDirectPath, '/thumb')
assert.equal(video.thumbnailSha256, 'AAAA')
await upload(file, { mediaType: 'image', fileEncSha256B64: 'abc', newsletter: true })
assert.match(seen.at(-1), /newsletter-image\/.*&server_thumb_gen=1$/)
await upload(file, { mediaType: 'image', fileEncSha256B64: 'abc' })
assert.doesNotMatch(seen.at(-1), /server_thumb_gen/)
ok('newsletter uploads ask for server thumbnail (and transcode for video); chat uploads unchanged')

// 2. prepareWAMessageMedia: thumbnail fields and audio info
const fakeUpload = (result) => async (_path, opts) => ({ ...result, opts })
const img = await prepareWAMessageMedia({ image: Buffer.from('img') }, {
	jid: channel, logger: silent,
	upload: fakeUpload({ mediaUrl: 'u', directPath: '/d', thumbnailDirectPath: '/t', thumbnailSha256: 'AAAA' })
})
assert.equal(img.imageMessage.thumbnailDirectPath, '/t')
assert.equal(Buffer.from(img.imageMessage.thumbnailSha256).length, 3)
ok('image in channel carries the server thumbnail')

// Baileys-Neo (NABIL): the voice note fixture needs FFmpeg; skip clearly where it is not installed
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false } })()
if (!hasFfmpeg) console.log('skip voice note in channel: ffmpeg not installed')
else {
	const wav = join(dir, 'a.ogg')
	execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libopus', '-y', wav])
	const ptt = await prepareWAMessageMedia({ audio: readFileSync(wav), ptt: true, mimetype: 'audio/ogg; codecs=opus' }, {
		jid: channel, logger: silent, backgroundColor: '#112233',
		upload: fakeUpload({ mediaUrl: 'u', directPath: '/d' })
	})
	assert.equal(ptt.audioMessage.seconds, 2)
	const hasDecoder = await import('audio-decode').then(() => true, () => false)
	if (hasDecoder) assert.ok(ptt.audioMessage.waveform?.length > 0, 'waveform')
	assert.ok(ptt.audioMessage.backgroundArgb, 'background')
	assert.equal(ptt.audioMessage.thumbnailDirectPath, undefined)
	ok(`voice note in channel gets seconds${hasDecoder ? ', waveform' : ''} and background`)

	const audio = await prepareWAMessageMedia({ audio: readFileSync(wav), seconds: 9 }, {
		jid: channel, logger: silent, upload: fakeUpload({ mediaUrl: 'u', directPath: '/d' })
	})
	assert.equal(audio.audioMessage.seconds, 9)
	ok('given seconds are kept')
}

console.log('ALL PASS newsletter-media')
