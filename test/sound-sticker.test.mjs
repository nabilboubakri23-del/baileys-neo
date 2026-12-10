// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Sound stickers (audioStickerMessage) and premium sticker metadata: builders, detectors and the send path.
import assert from 'node:assert/strict'
import {
	buildSoundStickerContent,
	extractSoundStickerSpec,
	generateWAMessageContent,
	getContentType,
	getSoundStickerAudio,
	inspectMessage,
	isPremiumSticker,
	isSoundSticker,
	proto,
	SOUND_STICKER_MAX_SECONDS
} from '../src/index.js'

const ok = name => console.log('ok', name)
const silent = { level: 'silent', trace: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {}, child: () => silent }
const roundTrip = message => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(message)).finish())
const upload = async (path, opts) => ({ mediaUrl: `https://mmg.whatsapp.net/${opts.mediaType}`, directPath: `/v/t62/${opts.mediaType}` })

const webp = (animated = false) => {
	const b = Buffer.alloc(40)
	b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(32, 4); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii')
	b[20] = animated ? 0x02 : 0
	return b
}
const ogg = Buffer.from('OggS fake opus payload for the sound sticker test')

const stickerMessage = { url: 'https://mmg.whatsapp.net/sticker', directPath: '/v/t62/sticker', fileSha256: Buffer.alloc(32), fileLength: 40, mediaKey: Buffer.alloc(32), mimetype: 'image/webp' }
const audioMessage = { url: 'https://mmg.whatsapp.net/audio', directPath: '/v/t62/audio', fileSha256: Buffer.alloc(32), fileLength: 42, mediaKey: Buffer.alloc(32), mimetype: 'audio/ogg; codecs=opus', seconds: 3 }

// constant
assert.equal(SOUND_STICKER_MAX_SECONDS, 10)
ok('SOUND_STICKER_MAX_SECONDS is 10 seconds')

// builders
const built = buildSoundStickerContent({ stickerMessage, audioMessage })
assert.equal(built.audioStickerMessage.message.stickerMessage.audioMessage.mimetype, 'audio/ogg; codecs=opus')
assert.equal(built.audioStickerMessage.message.stickerMessage.premium, 0)
assert.equal(built.audioStickerMessage.message.stickerMessage.emojis, '🔊')
assert.equal(built.audioStickerMessage.message.stickerMessage.accessibilityLabel, undefined)
const premiumBuilt = buildSoundStickerContent({ stickerMessage, audioMessage, premium: true, emojis: ['🔥'], accessibilityLabel: 'flame' })
assert.equal(premiumBuilt.audioStickerMessage.message.stickerMessage.premium, 1)
assert.equal(premiumBuilt.audioStickerMessage.message.stickerMessage.emojis, '🔥')
assert.equal(buildSoundStickerContent({ stickerMessage, audioMessage, emojis: ['🔥', '✨'] }).audioStickerMessage.message.stickerMessage.emojis, '🔥✨')
assert.equal(premiumBuilt.audioStickerMessage.message.stickerMessage.accessibilityLabel, 'flame')
assert.throws(() => buildSoundStickerContent({ audioMessage }), error => error.statusCode === 400 && /stickerMessage is required/.test(error.message))
assert.throws(() => buildSoundStickerContent({ stickerMessage }), error => error.statusCode === 400 && /audioMessage is required/.test(error.message))
ok('buildSoundStickerContent: envelope, premium flag, emojis, label, Rift on missing parts')

// spec extraction
const spec = extractSoundStickerSpec({ soundSticker: { sticker: webp(), audio: ogg, premium: true, emojis: ['🔥'], seconds: 3 } })
assert.deepEqual(spec.emojis, ['🔥'])
assert.equal(spec.premium, true)
assert.equal(spec.seconds, 3)
assert.equal(extractSoundStickerSpec({ soundSticker: { sticker: webp(), audio: ogg } }).premium, undefined)
assert.throws(() => extractSoundStickerSpec({ soundSticker: { audio: ogg } }), error => error.statusCode === 400 && /sticker is required/.test(error.message))
assert.throws(() => extractSoundStickerSpec({ soundSticker: { sticker: webp() } }), error => error.statusCode === 400 && /audio is required/.test(error.message))
assert.throws(() => extractSoundStickerSpec({}), error => error.statusCode === 400 && /must be an object/.test(error.message))
ok('extractSoundStickerSpec: reads soundSticker, rejects a missing sticker or audio')

// detectors, raw and unwrapped
const raw = { audioStickerMessage: { message: { stickerMessage: { ...stickerMessage, premium: 1, audioMessage } } } }
const unwrapped = { stickerMessage: { ...stickerMessage, premium: 0, audioMessage } }
assert.equal(isSoundSticker(raw), true)
assert.equal(isSoundSticker(unwrapped), true)
assert.equal(isSoundSticker({ stickerMessage }), false)
assert.equal(isSoundSticker(null), false)
assert.equal(getSoundStickerAudio(raw).mimetype, 'audio/ogg; codecs=opus')
assert.equal(getSoundStickerAudio(unwrapped).seconds, 3)
assert.equal(getSoundStickerAudio({ stickerMessage }), undefined)
assert.equal(isPremiumSticker(raw), true)
assert.equal(isPremiumSticker(unwrapped), false)
assert.equal(isPremiumSticker({ ...stickerMessage, premium: 1 }), true)
assert.equal(isPremiumSticker(null), false)
ok('isSoundSticker, getSoundStickerAudio, isPremiumSticker read raw and unwrapped messages')

// the send path: soundSticker content becomes audioStickerMessage
const rawSent = await generateWAMessageContent(
	{ soundSticker: { sticker: webp(true), audio: ogg, premium: true, emojis: ['🔥'], accessibilityLabel: 'flame', seconds: 3 } },
	{ upload, logger: silent }
)
// messageContextInfo is added by the same path for every content type; the wire check covers the sticker
const { messageContextInfo, ...wire } = rawSent
const sent = roundTrip(wire)
assert.ok(sent.audioStickerMessage, 'content rides in audioStickerMessage')
const inner = sent.audioStickerMessage.message.stickerMessage
assert.ok(inner.audioMessage, 'the sticker carries its audio')
assert.equal(inner.audioMessage.mimetype, 'audio/ogg; codecs=opus')
assert.equal(inner.audioMessage.seconds, 3)
assert.equal(inner.mimetype, 'image/webp')
assert.equal(inner.fileLength > 0, true)
assert.equal(inner.mediaKey.length, 32)
assert.equal(inner.audioMessage.mediaKey.length, 32)
assert.ok(!sent.stickerMessage, 'nothing is sent outside the envelope')
// metadata is checked on the built content: the vendored proto flattens the repeated emoji field on the wire
const builtSticker = rawSent.audioStickerMessage.message.stickerMessage
assert.equal(builtSticker.premium, 1)
assert.equal(builtSticker.emojis, '🔥')
assert.equal(builtSticker.accessibilityLabel, 'flame')
ok('generateWAMessageContent: soundSticker uploads both media and builds audioStickerMessage')

// the envelope is readable by the inspector and by the content type helper
assert.equal(getContentType(sent), 'audioStickerMessage')
const inspected = inspectMessage(sent)
assert.ok(inspected, 'the inspector accepts a sound sticker')
ok('getContentType and inspectMessage read the sound sticker envelope')

// a plain sticker send is untouched: only the explicit soundSticker key takes the new path
const plain = await generateWAMessageContent({ sticker: webp(), emojis: ['✨'] }, { upload, logger: silent })
assert.equal(plain.stickerMessage.mimetype, 'image/webp')
assert.equal(plain.stickerMessage.emojis, '✨')
assert.ok(!plain.audioStickerMessage)
ok('a plain sticker send still produces stickerMessage')

// premium sticker without audio: the sticker path keeps premium
const premiumOnly = roundTrip(await generateWAMessageContent({ sticker: webp(), premium: 1, emojis: ['✨'], accessibilityLabel: 'spark' }, { upload, logger: silent }))
assert.equal(premiumOnly.stickerMessage.premium, 1)
assert.equal(premiumOnly.stickerMessage.accessibilityLabel, 'spark')
assert.equal(isPremiumSticker(premiumOnly), true)
ok('premium metadata rides on a plain stickerMessage')
