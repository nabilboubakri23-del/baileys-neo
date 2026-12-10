// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Message Compatibility Layer: one spec for every type, built into the payloads the library
// already sends, checked with the Message Inspector, and read back with parseAdvancedMessage.
import { ensureCrypto } from '../src/index.js'
import assert from 'node:assert/strict'
import makeWASocket, {
	ADVANCED_MESSAGE_TYPES,
	buildAdvancedMessage,
	createMessageCompat,
	generateWAMessageContent,
	initAuthCreds,
	inspectMessage,
	parseAdvancedMessage,
	proto,
	toMediaSource
} from '../src/index.js'
import { MessageBuilders } from '../src/Socket/message-builders.js'

await ensureCrypto()


const ok = name => console.log('ok', name)
const roundTrip = message => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(message)).finish())
const fakeUpload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' })
const builders = new MessageBuilders(fakeUpload, async () => {}, {}, {})
const badRequest = pattern => error => error?.statusCode === 400 && pattern.test(error.message)

/** Run a spec through the same path sendMessage uses, and return a received-looking message. */
const materialize = async spec => {
	const { content } = buildAdvancedMessage(spec)
	const type = builders.detectType(content)
	if (type === 'INTERACTIVE_BUTTONS') return roundTrip(await builders.handleInteractiveButtons(content))
	if (type === 'CAROUSEL') return roundTrip(await builders.handleCarousel(content))
	return roundTrip(await generateWAMessageContent(content, { upload: fakeUpload }))
}

// 1. the user's example: interactive with title, body and buttons
const menu = {
	type: 'interactive',
	title: 'NEO BOT',
	body: 'Choose an option',
	footer: 'Baileys-Neo',
	buttons: [
		{ text: 'Menu', id: '.menu' },
		{ text: 'Site', url: 'https://example.com' },
		{ text: 'Copy', copy: 'NEO-2026' },
		{ text: 'Call', call: '+212600000000' }
	]
}
let message = await materialize(menu)
let report = inspectMessage(message)
assert.equal(report.type, 'interactiveMessage')
assert.deepEqual(report.wrappers.map(w => w.name), ['viewOnceMessage'])
assert.equal(report.interactive.header.title, 'NEO BOT')
assert.equal(report.interactive.body, 'Choose an option')
assert.deepEqual(report.nativeFlow.buttons.map(b => b.name), ['quick_reply', 'cta_url', 'cta_copy', 'cta_call'])
assert.equal(report.messageContextInfo.hasMessageSecret, true)
assert.deepEqual(parseAdvancedMessage(message), menu)
assert.deepEqual(buildAdvancedMessage({ ...menu, buttons: [] }).content.interactiveButtons, [], 'empty buttons allowed, as in the example')
assert.equal(buildAdvancedMessage({ ...menu, type: 'buttons' }).type, 'interactive', 'alias')
ok('interactive: user example builds the native flow payload and reads back to the same spec')

// 2. mentions and ad reply now reach button messages (builder fix)
message = await materialize({ type: 'interactive', body: 'hi @212600000002', buttons: [{ text: 'OK', id: 'ok' }], mentions: ['212600000002@s.whatsapp.net'], externalAdReply: { title: 'NEO', sourceUrl: 'https://example.com' } })
report = inspectMessage(message)
assert.deepEqual(report.contextInfo.mentions, ['212600000002@s.whatsapp.net'])
assert.equal(report.contextInfo.externalAdReply.title, 'NEO')
ok('interactive: mentions and externalAdReply attached to the payload')

// 3. interactive with header image (uploaded through the normal media path)
message = await materialize({ type: 'interactive', body: 'Pic', image: Buffer.from('not-really-an-image'), buttons: [{ text: 'A', id: 'a' }] })
report = inspectMessage(message)
assert.equal(report.interactive.header.mediaType, 'imageMessage')
assert.equal(report.interactive.header.hasMediaAttachment, true)
assert.throws(() => buildAdvancedMessage({ type: 'interactive', image: 'a.jpg', video: 'b.mp4' }), badRequest(/only one of image, video, document/))
ok('interactive: header media uploaded; conflicting media rejected')

// 4. list -> single_select, with validation
const list = {
	type: 'list', title: 'NEO', body: 'Pick a command', footer: 'f', buttonText: 'Open menu',
	sections: [{ title: 'Main', rows: [{ id: '.ping', title: 'Ping', description: 'latency' }, { id: '.help', title: 'Help' }] }]
}
message = await materialize(list)
report = inspectMessage(message)
assert.equal(report.nativeFlow.buttons[0].name, 'single_select')
assert.equal(report.nativeFlow.buttons[0].params.title, 'Open menu')
assert.deepEqual(parseAdvancedMessage(message), list)
assert.throws(() => buildAdvancedMessage({ ...list, sections: [{ rows: [{ id: 'x', title: 'A' }, { id: 'x', title: 'B' }] }] }), badRequest(/duplicate row id "x"/))
assert.throws(() => buildAdvancedMessage({ ...list, sections: [] }), badRequest(/"sections" must be a non-empty array/))
assert.throws(() => buildAdvancedMessage({ ...list, sections: [{ rows: [{ id: 'a' }] }] }), badRequest(/row 0 needs "id" and "title"/))
ok('list: single_select payload, round trip, duplicate/empty/invalid rows rejected')

// 5. carousel with per-card buttons and mentions inside interactiveMessage
const carousel = {
	type: 'carousel', body: 'Plans', footer: 'NEO',
	cards: [
		{ title: 'Basic', body: 'Free', footer: '1', buttons: [{ text: 'Choose', id: 'basic' }] },
		{ title: 'Pro', body: '$5', footer: '2', buttons: [{ text: 'Choose', id: 'pro' }, { text: 'Info', url: 'https://example.com/pro' }] }
	]
}
message = await materialize({ ...carousel, mentions: ['1@s.whatsapp.net'] })
report = inspectMessage(message)
assert.equal(report.interactive.kind, 'carousel')
assert.equal(report.interactive.cards.length, 2)
assert.deepEqual(report.nativeFlow.cards[1].buttons.map(b => b.params.id ?? b.params.url), ['pro', 'https://example.com/pro'])
assert.deepEqual(report.contextInfo.mentions, ['1@s.whatsapp.net'])
assert.deepEqual(parseAdvancedMessage(message), carousel)
assert.throws(() => buildAdvancedMessage({ type: 'carousel', cards: [] }), badRequest(/"cards" needs 1 to 10 items, got 0/))
assert.throws(() => buildAdvancedMessage({ type: 'carousel', cards: [{ buttons: [{ text: 'x' }] }] }), badRequest(/card 0: button 0: Button needs a name/))
ok('carousel: cards and buttons, context inside interactiveMessage, round trip, limits')

// 6. poll, location, contact, reaction, text with mentions
const poll = { type: 'poll', name: 'Lunch?', options: ['Tacos', 'Sushi', 'Pizza'], selectableCount: 1 }
message = await materialize(poll)
assert.equal(inspectMessage(message).category, 'poll')
assert.deepEqual(parseAdvancedMessage(message), poll)
assert.equal(buildAdvancedMessage({ type: 'poll', question: 'Q', options: ['a', 'b'] }).content.poll.name, 'Q')
assert.throws(() => buildAdvancedMessage({ type: 'poll', name: 'Q', options: ['a', 'a'] }), badRequest(/unique/))
assert.throws(() => buildAdvancedMessage({ type: 'poll', name: 'Q', options: ['a'] }), badRequest(/2 to 12 items/))
assert.throws(() => buildAdvancedMessage({ type: 'poll', name: 'Q', options: ['a', 'b'], selectableCount: 3 }), badRequest(/selectableCount/))

const location = { type: 'location', latitude: 33.5731, longitude: -7.5898, name: 'Casablanca', address: 'Morocco' }
message = await materialize(location)
assert.deepEqual(parseAdvancedMessage(message), location)
assert.throws(() => buildAdvancedMessage({ type: 'location', latitude: 120, longitude: 0 }), badRequest(/latitude/))

message = await materialize({ type: 'contact', name: 'Nabil', phone: '+212 600-000-001', org: 'NEO' })
assert.deepEqual(parseAdvancedMessage(message), { type: 'contact', contacts: [{ name: 'Nabil', phone: '212600000001', org: 'NEO' }] })
message = await materialize({ type: 'contacts', contacts: [{ name: 'A', phone: '1' }, { name: 'B', phone: '2' }] })
assert.equal(parseAdvancedMessage(message).contacts.length, 2)
assert.throws(() => buildAdvancedMessage({ type: 'contact', name: 'x' }), badRequest(/needs "name" and "phone"/))

const key = { remoteJid: '1@s.whatsapp.net', id: 'ABC', fromMe: false }
message = await materialize({ type: 'react', key, emoji: '🔥' })
assert.deepEqual(parseAdvancedMessage(message), { type: 'reaction', key: proto.MessageKey.fromObject(key), emoji: '🔥' })

message = await materialize({ type: 'text', text: 'hi @2', mentions: ['2@s.whatsapp.net'] })
assert.deepEqual(parseAdvancedMessage(message), { type: 'text', text: 'hi @2', mentions: ['2@s.whatsapp.net'] })
assert.throws(() => buildAdvancedMessage({ type: 'text', text: '' }), badRequest(/non-empty/))
assert.throws(() => buildAdvancedMessage({ type: 'text', text: 'x', mentions: 'nope' }), badRequest(/array of jids/))
ok('poll, location, contact(s), reaction, text: payloads, round trips, validation')

// 7. media and album specs map to sendMessage content
assert.deepEqual(buildAdvancedMessage({ type: 'image', media: 'https://x/y.jpg', caption: 'c', viewOnce: true }).content, { image: { url: 'https://x/y.jpg' }, caption: 'c', viewOnce: true })
assert.deepEqual(buildAdvancedMessage({ type: 'voice', buffer: Buffer.from('a') }).content, { audio: Buffer.from('a'), ptt: true })
assert.deepEqual(buildAdvancedMessage({ type: 'document', path: './a.pdf', fileName: 'a.pdf', mimetype: 'application/pdf' }).content, { document: { url: './a.pdf' }, mimetype: 'application/pdf', fileName: 'a.pdf' })
assert.deepEqual(buildAdvancedMessage({ type: 'video', url: 'v.mp4', gif: true }).content, { video: { url: 'v.mp4' }, gifPlayback: true })
assert.deepEqual(buildAdvancedMessage({ type: 'album', items: [{ type: 'image', media: 'a.jpg', caption: '1' }, { type: 'video', media: 'b.mp4' }] }).content, { album: [{ image: { url: 'a.jpg' }, caption: '1' }, { video: { url: 'b.mp4' } }] })
assert.throws(() => buildAdvancedMessage({ type: 'album', items: [{ type: 'image', media: 'a' }] }), badRequest(/2 to 30 items/))
assert.throws(() => buildAdvancedMessage({ type: 'image' }), badRequest(/expected a URL, path, Buffer/))
assert.deepEqual(toMediaSource(new URL('https://x/z.png')), { url: 'https://x/z.png' })
message = await materialize({ type: 'audio', buffer: Buffer.from('ogg'), mimetype: 'audio/ogg; codecs=opus', ptt: true })
assert.deepEqual(parseAdvancedMessage(message), { type: 'audio', mimetype: 'audio/ogg; codecs=opus', ptt: true })
ok('media and album: sources normalized, voice alias, limits, audio round trip')

// 8. AI rich types: table and code
let plan = buildAdvancedMessage({ type: 'table', title: 'Scores', headers: ['Name', 'Score'], rows: [['NEO', 10]] })
assert.equal(plan.kind, 'rich')
let built = plan.build()
assert.ok(built.messageId)
report = inspectMessage(roundTrip(built.message))
assert.equal(report.category, 'ai-rich')
assert.equal(parseAdvancedMessage(roundTrip(built.message)).type, 'ai-rich')
assert.throws(() => buildAdvancedMessage({ type: 'table', title: 'T', headers: ['a', 'b'], rows: [['1']] }), badRequest(/row 0 has 1 cells, headers have 2/))
assert.throws(() => buildAdvancedMessage({ type: 'table', title: 'T', headers: ['a'], rows: [['1']], mentions: ['x@s.whatsapp.net'] }), badRequest(/AI rich messages do not take/))
plan = buildAdvancedMessage({ type: 'code', code: 'const a = 1', language: 'javascript', title: 'Example' })
assert.equal(inspectMessage(roundTrip(plan.build().message)).unifiedResponse.submessages.length, 2)
ok('table and code: AI rich payloads, cell count and field checks')

// 9. clear errors for bad specs, raw passthrough, flags
assert.throws(() => buildAdvancedMessage(null), badRequest(/must be an object/))
assert.throws(() => buildAdvancedMessage({}), badRequest(/needs a "type": text, image/))
assert.throws(() => buildAdvancedMessage({ type: 'hologram' }), badRequest(/Unknown message type "hologram". Supported: .*interactive.*carousel/))
assert.deepEqual(buildAdvancedMessage({ type: 'raw', content: { text: 'x' }, flags: { spoiler: true } }).content, { text: 'x', spoiler: true })
assert.ok(['text', 'interactive', 'list', 'carousel', 'poll', 'table', 'code', 'buttons'].every(t => ADVANCED_MESSAGE_TYPES.includes(t)))
ok('errors name the problem and the supported types; raw passthrough with flags')

// 10. createMessageCompat: dispatch, uniform result, custom types
const calls = []
const fakeSock = {
	sendMessage: async (jid, content, options) => { calls.push(['sendMessage', jid, content, options]); return { key: { remoteJid: jid, fromMe: true, id: 'S1' }, message: {} } },
	relayMessage: async (jid, message, options) => { calls.push(['relayMessage', jid, message, options]) }
}
const compat = createMessageCompat(fakeSock)
const quoted = { key: { remoteJid: '1@s.whatsapp.net', id: 'Q1', fromMe: false }, message: { conversation: 'q' } }
let sent = await compat.send('1@s.whatsapp.net', menu, { quoted })
assert.equal(sent.key.id, 'S1')
assert.equal(calls[0][0], 'sendMessage')
assert.equal(calls[0][2].interactiveButtons.length, 4)
assert.equal(calls[0][3].quoted, quoted)
sent = await compat.send('1@s.whatsapp.net', { type: 'code', code: 'x' }, { quoted })
assert.equal(calls[1][0], 'relayMessage')
assert.equal(sent.key.id, calls[1][3].messageId)
assert.equal(sent.key.fromMe, true)
assert.ok(sent.messageTimestamp > 0)
assert.equal(inspectMessage(roundTrip(sent.message)).contextInfo.quoted.id, 'Q1')

compat.registerType('greeting', (spec, { fail }) => {
	if (!spec.name) fail('greeting: "name" is required')
	return { text: `Welcome ${spec.name}!` }
})
await compat.send('1@s.whatsapp.net', { type: 'greeting', name: 'Nabil', mentions: ['1@s.whatsapp.net'] })
assert.deepEqual(calls[2][2], { text: 'Welcome Nabil!', mentions: ['1@s.whatsapp.net'] })
await assert.rejects(compat.send('1@s.whatsapp.net', { type: 'greeting' }), badRequest(/"name" is required/))
assert.ok(compat.hasType('greeting') && compat.types().includes('greeting'))
assert.throws(() => compat.registerType('text', () => ({})), /built-in type/)
assert.throws(() => compat.registerType('x'), /needs a build function/)
await assert.rejects(compat.send('', menu), badRequest(/needs a jid/))
assert.throws(() => createMessageCompat({}), /sendMessage and relayMessage/)
assert.equal(calls.length, 3, 'invalid specs never reach the socket')
ok('compat: routes content vs AI rich, uniform WAMessage result, quoted, custom types')

// 11. a real socket exposes sendAdvancedMessage and rejects bad specs before any network
const silent = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }
const sock = makeWASocket({ auth: { creds: initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } }, autoConnect: false, logger: silent })
assert.equal(typeof sock.sendAdvancedMessage, 'function')
assert.ok(sock.messageCompat.types().includes('carousel'))
await assert.rejects(sock.sendAdvancedMessage('1@s.whatsapp.net', { type: 'poll', name: 'Q', options: [] }), badRequest(/2 to 12 items/))
assert.equal(sock.messageCompat.build(menu).content.title, 'NEO BOT')
sock.end(undefined)
ok('real socket: sendAdvancedMessage and messageCompat attached, validation before network')

// 12. replies read back into one shape
const replies = [
	[{ interactiveResponseMessage: { body: { text: 'Menu' }, nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: '{"id":".menu"}', version: 3 } } }, { type: 'reply', kind: 'quick_reply', id: '.menu', text: 'Menu', params: { id: '.menu' } }],
	[{ buttonsResponseMessage: { selectedButtonId: 'b1', selectedDisplayText: 'Yes' } }, { type: 'reply', kind: 'buttons', id: 'b1', text: 'Yes' }],
	[{ listResponseMessage: { title: 'Ping', singleSelectReply: { selectedRowId: '.ping' } } }, { type: 'reply', kind: 'list', id: '.ping', text: 'Ping' }],
	[{ templateButtonReplyMessage: { selectedId: 't', selectedDisplayText: 'Go' } }, { type: 'reply', kind: 'template', id: 't', text: 'Go' }]
]
for (const [raw, expected] of replies) assert.deepEqual(parseAdvancedMessage({ key: { id: 'r' }, message: roundTrip(raw) }), expected)
assert.deepEqual(parseAdvancedMessage({ protocolMessage: { type: 0 } }), { type: 'unknown', keys: ['protocolMessage'] })
assert.throws(() => parseAdvancedMessage(undefined), /expects a message object/)
ok('replies (native flow, buttons, list, template) parsed to { type: "reply", id, text }')

console.log('ALL PASS message-compat')
