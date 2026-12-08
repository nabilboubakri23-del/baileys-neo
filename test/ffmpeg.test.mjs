// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// FFmpeg runner (spawn): video thumbnails, errors, timeout, cancel, stdin input.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extractVideoThumb, generateThumbnail, runFFmpeg } from '../src/index.js'

const ok = (name) => console.log('ok', name)

if (spawnSync('ffmpeg', ['-version']).error) {
	// Baileys-Neo (NABIL): CI sets REQUIRE_FFMPEG so a missing binary fails instead of skipping
	if (process.env.REQUIRE_FFMPEG) {
		console.error('ffmpeg tests: ffmpeg is required (REQUIRE_FFMPEG is set) but not installed')
		process.exit(1)
	}
	console.log('SKIP ffmpeg tests: ffmpeg is not installed')
	process.exit(0)
}

const isJpeg = (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8
const video = join(tmpdir(), `baileys-neo-ffmpeg-${process.pid}.mp4`)
await runFFmpeg(['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', '-y', video])

try {
	const thumb = await extractVideoThumb(video, '00:00:00', { width: 32 })
	assert.ok(isJpeg(thumb) && thumb.length > 100)
	ok('extractVideoThumb returns a JPEG from stdout')

	const { thumbnail } = await generateThumbnail(video, 'video', {})
	assert.ok(isJpeg(Buffer.from(thumbnail, 'base64')))
	ok('generateThumbnail(video) works without a temp file')

	await assert.rejects(extractVideoThumb(join(tmpdir(), 'missing-video.mp4')), /FFmpeg failed \(code \d+\): .*missing-video/s)
	ok('a failing run rejects with the exit code and stderr')

	await assert.rejects(runFFmpeg(['-version'], { ffmpegPath: 'ffmpeg-does-not-exist' }), /FFmpeg not found/)
	ok('missing binary gives a clear error')

	const slow = ['-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc', '-f', 'null', '-']
	await assert.rejects(runFFmpeg(slow, { timeoutMs: 300 }), /timed out after 300 ms/)
	ok('timeout kills the process')

	const controller = new AbortController()
	setTimeout(() => controller.abort(), 200)
	await assert.rejects(runFFmpeg(slow, { timeoutMs: 0, signal: controller.signal }), /aborted/)
	ok('AbortSignal cancels the run')

	const raw = Buffer.alloc(16 * 16 * 3, 120)
	const jpeg = await runFFmpeg(['-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '16x16', '-i', 'pipe:0', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], { input: raw })
	assert.ok(isJpeg(jpeg))
	ok('stdin input is piped to FFmpeg')
} finally {
	rmSync(video, { force: true })
}

console.log('ALL PASS ffmpeg')
