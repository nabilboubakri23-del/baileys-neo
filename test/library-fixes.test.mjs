// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Library fixes: album object form, payment field names, proto-shaped interactive + ads, sticker packs, zip.
import assert from 'node:assert/strict'
import { inflateRawSync } from 'node:zlib'
import { generateWAMessageContent, makeStickerPack, prepareStickerPackMessage, isWebP, isAnimatedWebP, proto } from '../src/index.js'
import { MessageBuilders } from '../src/Socket/message-builders.js'
import { createZip, crc32 } from '../src/Utils/zip.js'

const ok = (name) => console.log('ok', name)
const silent = { debug() {}, warn() {}, info() {}, error() {}, trace() {}, child() { return silent } }
const builders = new MessageBuilders({ relayMessage: async () => {}, waUploadToServer: async () => ({}), config: {}, sock: { authState: { creds: { me: { id: '1@s.whatsapp.net' } } } } })

// album: only arrays go to the Neo helper; the upstream object form reaches generateWAMessageContent
assert.equal(builders.detectType({ album: [{ image: Buffer.alloc(1) }] }), 'ALBUM')
assert.equal(builders.detectType({ album: { expectedImageCount: 2 } }), null)
const album = await generateWAMessageContent({ album: { expectedImageCount: 2, expectedVideoCount: 1 } }, { logger: silent })
assert.equal(album.albumMessage.expectedImageCount, 2)
ok('album: array uses the helper, { expectedImageCount } object works like upstream')

// payment: proto names and short names
const proto1 = await builders.handlePayment({ requestPaymentMessage: {
	expiryTimestamp: 100, amount1000: 50000, currencyCodeIso4217: 'USD', requestFrom: '2@s.whatsapp.net',
	noteMessage: { extendedTextMessage: { text: 'order #1' } }
} })
assert.equal(Number(proto1.requestPaymentMessage.amount1000), 50000)
assert.equal(proto1.requestPaymentMessage.currencyCodeIso4217, 'USD')
assert.equal(proto1.requestPaymentMessage.requestFrom, '2@s.whatsapp.net')
assert.equal(Number(proto1.requestPaymentMessage.expiryTimestamp), 100)
assert.equal(proto1.requestPaymentMessage.noteMessage.extendedTextMessage.text, 'order #1')
const short = await builders.handlePayment({ requestPaymentMessage: { amount: 7000, currency: 'MAD', from: '3@s.whatsapp.net', note: 'hi' } })
assert.equal(Number(short.requestPaymentMessage.amount1000), 7000)
assert.equal(short.requestPaymentMessage.currencyCodeIso4217, 'MAD')
assert.equal(short.requestPaymentMessage.noteMessage.extendedTextMessage.text, 'hi')
ok('payment request: proto field names and short names both work')

// interactive: proto shape + top-level contextInfo + object buttonParamsJson (README Ads example)
const { interactiveMessage: im } = await builders.handleInteractive({
	interactiveMessage: {
		header: { title: 'Promo', hasMediaAttachment: false },
		body: { text: 'Click the button below' },
		footer: { text: 'NEO' },
		nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: { display_text: 'View', id: '.view' } }] }
	},
	contextInfo: { externalAdReply: { title: 'Special Promo', sourceUrl: 'https://example.com' } }
}, '1@s.whatsapp.net')
assert.equal(im.header.title, 'Promo')
assert.equal(im.header.hasMediaAttachment, false)
assert.equal(im.body.text, 'Click the button below')
assert.equal(im.footer.text, 'NEO')
assert.deepEqual(JSON.parse(im.nativeFlowMessage.buttons[0].buttonParamsJson), { display_text: 'View', id: '.view' })
assert.equal(im.contextInfo.externalAdReply.title, 'Special Promo')
const { interactiveMessage: flat } = await builders.handleInteractive({
	interactiveMessage: { title: 'Body', footer: 'Foot', header: 'Head', buttons: [{ text: 'Go', id: '.go' }] }
}, '1@s.whatsapp.net')
assert.equal(flat.body.text, 'Body')
assert.equal(flat.header.title, 'Head')
assert.equal(flat.footer.text, 'Foot')
assert.equal(flat.nativeFlowMessage.buttons[0].name, 'quick_reply')
ok('interactive: proto shape, top-level contextInfo/ad reply, object params; flat shape unchanged')

// zip
const zip = createZip([{ name: 'a.txt', data: Buffer.from('hello hello hello hello') }, { name: 'b.bin', data: Buffer.from([1, 2, 3]) }])
assert.equal(zip.readUInt32LE(0), 0x04034b50)
assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50)
assert.equal(zip.readUInt16LE(zip.length - 12), 2)
const method = zip.readUInt16LE(8), size = zip.readUInt32LE(18), nameLen = zip.readUInt16LE(26)
const body = zip.subarray(30 + nameLen, 30 + nameLen + size)
assert.equal((method === 8 ? inflateRawSync(body) : body).toString(), 'hello hello hello hello')
assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926)
ok('zip: valid local/central/end records, deflate round-trips, crc32 correct')

// sticker pack
const webp = (animated) => {
	const b = Buffer.alloc(40)
	b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(32, 4); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii')
	b[20] = animated ? 0x02 : 0
	return b
}
assert.ok(isWebP(webp(false)) && !isAnimatedWebP(webp(false)) && isAnimatedWebP(webp(true)))
const uploads = []
const upload = async (path, opts) => { uploads.push(opts); return { directPath: `/d/${opts.mediaType}` } }
const content = makeStickerPack({ name: 'NEO Pack', publisher: 'NABIL', stickers: [webp(false), { sticker: webp(true), emojis: ['🔥'] }] })
assert.equal(content.stickerPack.publisher, 'NABIL')
assert.equal(makeStickerPack({ name: 'x', stickers: [webp(false)] }).stickerPack.publisher, '')
const msg = await generateWAMessageContent(content, { upload, logger: silent, jid: '1@s.whatsapp.net' })
const pack = msg.stickerPackMessage
assert.equal(pack.name, 'NEO Pack')
assert.equal(pack.publisher, 'NABIL')
assert.equal(pack.stickers.length, 2)
assert.equal(pack.stickers[1].isAnimated, true)
assert.deepEqual(pack.stickers[1].emojis, ['🔥'])
assert.equal(pack.directPath, '/d/sticker-pack')
assert.equal(pack.mediaKey.length, 32)
assert.ok(pack.trayIconFileName.endsWith('.webp'))
assert.equal(uploads[0].mediaType, 'sticker-pack')
assert.equal(uploads[0].newsletter, false)
ok('sticker pack: makeStickerPack content sends as stickerPackMessage (zip uploaded, animated flag, emojis)')

const channel = await prepareStickerPackMessage(content.stickerPack, { upload, logger: silent, jid: '1@newsletter' })
assert.equal(channel.stickerPackMessage.mediaKey?.length ?? 0, 0)
assert.equal(uploads.filter((u) => u.newsletter).length >= 1, true)
await assert.rejects(prepareStickerPackMessage({ name: 'x', stickers: [] }, { upload }), /at least one/)
await assert.rejects(prepareStickerPackMessage({ stickers: [webp(false)] }, { upload }), /name/)
ok('sticker pack: channels upload raw; invalid packs rejected')

console.log('ALL PASS library-fixes')
