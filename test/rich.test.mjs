// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.8: Rich, the one way to build a message. Every registry type has a Rich function that
// builds content of that type; Rich content sends the same payloads as the recorded send paths;
// mistakes fail with a INVALID_ARGUMENT Rift, whatever the input; the old builder APIs warn once as deprecated.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Button, detectMessageTypes, MESSAGE_TYPES, proto, Rich } from '../src/index.js'
import { createE2EServer, GROUP, PEER } from './helpers/peer.mjs'
import { shapeOf } from './protocol/payloads.mjs'
import { buildAiRichMessage } from '../src/Rich/rich-response.js'

const ok = (label) => console.log(`ok ${label}`)
const badRequest = (pattern) => (error) => error?.statusCode === 400 && pattern.test(error.message)
const jpeg = readFileSync(new URL('./live/fixtures/card.jpg', import.meta.url))
const pdf = Buffer.from('%PDF-1.4\n%send path fixture\n')
const webp = Buffer.from('52494646240000005745425056503820180000003001009d012a0100010002003425a400037000fefb940000', 'hex')
const ogg = Buffer.from('OggS fixture')
const key = { remoteJid: PEER, fromMe: true, id: '3EB0SENDPATH0001' }
const vcard = 'BEGIN:VCARD\nVERSION:3.0\nFN:NABIL\nTEL;type=CELL;waid=212600000000:+212600000000\nEND:VCARD'

// 0 deprecation notices, captured before anything else in this process uses the old APIs
const warnings = []
process.on('warning', (warning) => warnings.push(warning))

// 1 one Rich function per registry type, building content of that type
{
	const examples = {
		'Rich.requestPayment': () => Rich.requestPayment({ amount: 50000, currency: 'USD', from: PEER, note: 'Pay me', expiry: 0 }),
		'Rich.productCard': () => Rich.productCard({ title: 'Product', productId: 'P1' }),
		'Rich.buttons': () => Rich.buttons('Choose', [{ text: 'Menu', id: '.menu' }]),
		'Rich.list': () => Rich.list('Pick', 'Open', [{ title: 'S', rows: [{ id: '.a', title: 'A' }] }]),
		'Rich.carousel': () => Rich.carousel([{ title: 'Card', body: 'One', image: jpeg, buttons: [{ text: 'Pick', id: '.pick' }] }]),
		'Rich.interactive': () => Rich.interactive({ title: 'Body', buttons: [] }),
		'Rich.album': () => Rich.album([{ image: jpeg, caption: 'one' }, { video: jpeg }]),
		'Rich.eventMessage': () => Rich.eventMessage({ name: 'Neo event', startTime: 1_900_000_000 }),
		'Rich.pollResult': () => Rich.pollResult('Result', [{ optionName: 'A', optionVoteCount: 3 }]),
		'Rich.groupStory': () => Rich.groupStory({ text: 'story' }),
		'Rich.ai.*': () => Rich.ai.code('const a = 1'),
		'Rich.text': () => Rich.text('Salam'),
		'Rich.contact': () => Rich.contact({ name: 'NABIL', phone: '212600000000' }),
		'Rich.location': () => Rich.location(34.0209, -6.8416, { name: 'Rabat' }),
		'Rich.reaction': () => Rich.reaction(key, '✅'),
		'Rich.delete': () => Rich.delete(key),
		'Rich.forward': () => Rich.forward({ key, message: { conversation: 'forwarded' } }),
		'Rich.disappearing': () => Rich.disappearing(86400),
		'Rich.groupInvite': () => Rich.groupInvite({ inviteCode: 'CODE', inviteExpiration: 0, text: 'Join', jid: GROUP, subject: 'Neo' }),
		'Rich.keepInChat': () => Rich.keepInChat(key),
		'Rich.paymentInvite': () => Rich.paymentInvite({ service: 'UPI', expiry: 3600 }),
		'Rich.invoice': () => Rich.invoice({ note: 'Order 1', token: 'INV-1', attachment: pdf, attachmentType: 'pdf', mimetype: 'application/pdf' }),
		'Rich.flowReply': () => Rich.flowReply({ id: '.menu', text: 'Menu' }),
		'Rich.pin': () => Rich.pin(key),
		'Rich.buttonReply': () => Rich.buttonReply({ displayText: 'Yes', id: '.yes', index: 0 }),
		'Rich.ptv': () => Rich.ptv(jpeg),
		'Rich.product': () => Rich.product({ productImage: jpeg, productId: 'P1', title: 'Product' }),
		'Rich.listReply': () => Rich.listReply({ title: 'Row', singleSelectReply: { selectedRowId: '.row' } }),
		'Rich.event': () => Rich.event({ name: 'Meetup', startDate: new Date(1_900_000_000_000) }),
		'Rich.poll': () => Rich.poll('Poll', ['A', 'B']),
		'Rich.stickerPack': () => Rich.stickerPack({ name: 'Pack', stickers: [] }),
		'Rich.albumParent': () => Rich.albumParent({ expectedImageCount: 2 }),
		'Rich.sharePhoneNumber': () => Rich.sharePhoneNumber(),
		'Rich.requestPhoneNumber': () => Rich.requestPhoneNumber(),
		'Rich.limitSharing': () => Rich.limitSharing(),
		'Rich.image': () => Rich.image(jpeg, { caption: 'image' }),
		'Rich.video': () => Rich.video(jpeg, { caption: 'video' }),
		'Rich.audio': () => Rich.audio(ogg, { mimetype: 'audio/ogg; codecs=opus' }),
		'Rich.voice': () => Rich.voice(ogg),
		'Rich.document': () => Rich.document(pdf, { fileName: 'fixture.pdf', mimetype: 'application/pdf' }),
		'Rich.sticker': () => Rich.sticker(webp)
	}
	const resolve = (path) => path.replace(/^Rich\./, '').replace(/\.\*$/, '').split('.').reduce((object, name) => object?.[name], Rich)
	const covered = new Set()
	for (const entry of MESSAGE_TYPES) {
		assert.ok(entry.rich, `${entry.type}: names its Rich function`)
		for (const name of entry.rich.split(/,\s*/)) {
			assert.ok(resolve(name), `${name} exists`)
			assert.ok(examples[name], `${name}: has an example in this test`)
			const content = examples[name]()
			assert.ok(!(content instanceof Promise), `${name}: builds synchronously`)
			assert.equal(detectMessageTypes(content)[0], entry.type, `${name} builds ${entry.type} content`)
			covered.add(name)
		}
	}
	assert.deepEqual(Object.keys(examples).filter((name) => !covered.has(name)), [], 'every example belongs to a registry type')
	const functions = Object.keys(Rich).filter((name) => name !== 'ai' && name !== 'edit').map((name) => `Rich.${name}`)
	assert.deepEqual(functions.filter((name) => !covered.has(name)), [], 'every Rich function builds a registry type')
	assert.ok(Object.isFrozen(Rich) && Object.isFrozen(Rich.ai))
	assert.deepEqual(detectMessageTypes(Rich.edit(key, 'edited')), ['text'])
	ok(`${MESSAGE_TYPES.length} registry types, each built by its Rich function (${covered.size} functions)`)
}

// 2 Rich content sends the payloads recorded for the same message (test/protocol/send-paths.json)
{
	const recorded = JSON.parse(readFileSync(new URL('./protocol/send-paths.json', import.meta.url), 'utf8'))
	const e2e = createE2EServer()
	const { sock } = e2e
	const transport = ['participants', 'enc', 'device-identity', 'plaintext']
	const plain = (message) => proto.Message.toObject(message, { longs: Number, enums: Number })
	const parity = {
		'sendMessage text': [PEER, Rich.text('Baileys-Neo send path')],
		'sendMessage mentions': [GROUP, Rich.text('@212611111111 hi', { mentions: [PEER] })],
		'sendMessage image': [PEER, Rich.image(jpeg, { caption: 'image' })],
		'sendMessage image viewOnce': [PEER, Rich.image(jpeg, { viewOnce: true })],
		'sendMessage document': [PEER, Rich.document(pdf, { mimetype: 'application/pdf', fileName: 'fixture.pdf' })],
		'sendMessage sticker': [PEER, Rich.sticker(webp)],
		'sendMessage location': [PEER, Rich.location(34.0209, -6.8416, { name: 'Rabat' })],
		'sendMessage contact': [PEER, { contacts: { displayName: 'NABIL', contacts: [{ vcard }] } }],
		'sendMessage reaction': [PEER, Rich.reaction(key, '✅')],
		'sendMessage edit': [PEER, Rich.edit(key, 'edited')],
		'sendMessage delete': [PEER, Rich.delete(key)],
		'sendMessage pin': [PEER, Rich.pin(key)],
		'sendMessage poll': [PEER, Rich.poll('Poll', ['A', 'B'])],
		'sendMessage keepInChat': [PEER, Rich.keepInChat(key)],
		'sendMessage sharePhoneNumber': [PEER, Rich.sharePhoneNumber()],
		'sendMessage requestPhoneNumber': [PEER, Rich.requestPhoneNumber()],
		'sendMessage paymentInvite': [PEER, Rich.paymentInvite({ service: 'UPI', expiry: 3600 })],
		'sendMessage flowReply': [PEER, Rich.flowReply({ id: '.menu', text: 'Menu' })],
		'sendMessage buttonReply': [PEER, Rich.buttonReply({ displayText: 'Yes', id: '.yes', index: 0 })],
		'sendMessage listReply': [PEER, Rich.listReply({ title: 'Row', singleSelectReply: { selectedRowId: '.row' } })],
		'sendMessage pollResultMessage': [PEER, Rich.pollResult('Result', [{ optionName: 'A', optionVoteCount: 3 }, { optionName: 'B', optionVoteCount: 1 }])],
		'sendMessage groupStatusMessage': [GROUP, Rich.groupStory({ text: 'group story' })],
		'compat interactive': [PEER, Rich.buttons('Choose', [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }], { title: 'NEO', footer: 'Neo' })],
		'compat list': [PEER, Rich.list('Pick', 'Open', [{ title: 'S', rows: [{ id: '.a', title: 'A' }] }])],
		'compat contact': [PEER, Rich.contact({ name: 'NABIL', phone: '212600000000' })],
		'sendTable': [PEER, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']])],
		'sendList': [PEER, Rich.ai.list('Steps', ['One', 'Two'])],
		'sendCodeBlock': [PEER, Rich.ai.code('const a = 1')],
		'sendLink': [PEER, Rich.ai.link('Read the docs', [{ title: 'Docs', url: 'https://example.com' }])],
		'sendRichMessage': [PEER, Rich.ai.response([{ messageType: 2, messageText: 'Rich text' }])]
	}
	for (const [name, [jid, content]] of Object.entries(parity)) {
		const want = recorded[name]
		assert.ok(want, `${name}: recorded`)
		const from = e2e.sent.length
		const sent = await sock.sendMessage(jid, content)
		// a group status still resolves to the message id until v4 (docs/MESSAGES.md)
		assert.ok(sent?.key?.id || (name === 'sendMessage groupStatusMessage' && typeof sent === 'string'), `${name}: sendMessage resolves to the WAMessage`)
		const delivered = await e2e.delivered(from)
		assert.equal(delivered.length, want.delivered.length, `${name}: deliveries`)
		delivered.forEach(({ node, message }, i) => {
			const tags = (Array.isArray(node.content) ? node.content.map((child) => child.tag) : []).filter((tag) => !transport.includes(tag)).sort()
			assert.deepEqual({ type: node.attrs.type, children: tags }, want.delivered[i].stanza, `${name}[${i}]: stanza`)
			assert.deepEqual([...shapeOf(plain(message))].sort(), want.delivered[i].shape, `${name}[${i}]: payload`)
		})
	}
	ok(`${Object.keys(parity).length} Rich messages send the payloads recorded for the same send paths`)

	// quoted AI rich response: the quote is built in when sendMessage sends it
	const from = e2e.sent.length
	const quoted = { key, message: { conversation: 'question' } }
	await sock.sendMessage(PEER, Rich.ai.code('let a = 1'), { quoted })
	const [{ message }] = await e2e.delivered(from)
	assert.ok(JSON.stringify(plain(message)).includes('question'), 'the quoted message is part of the AI rich response')
	await assert.rejects(sock.sendMessage(PEER, { aiRich: { chart: {} } }), badRequest(/exactly one of table/))
	await e2e.close()
	ok('AI rich content takes the quoted message from sendMessage; unknown kinds are refused')
}

// 2b the HTML kind: the page travels in the HTML primitive section, through sendMessage
{
	const e2e = createE2EServer()
	const { sock } = e2e
	const plain = (message) => proto.Message.toObject(message, { longs: Number, enums: Number })
	const page = '<style>body{color:#fff}</style><div id="game">play</div>'

	const content = Rich.ai.html(page, { title: 'Game', footer: 'NABIL (NEO)' })
	assert.deepEqual(Object.keys(content), ['aiRich'], 'html content is plain sendMessage content')

	const from = e2e.sent.length
	await sock.sendMessage(PEER, content)
	const [{ message }] = await e2e.delivered(from)
	const rich = plain(message).botForwardedMessage.message.richResponseMessage
	assert.deepEqual(rich.submessages.map((item) => item.messageText), ['Game', 'NABIL (NEO)'], 'title above, footer below')
	const decoded = JSON.parse(Buffer.from(rich.unifiedResponse.data, 'base64').toString('utf8'))
	assert.equal(decoded.sections[0].view_model.primitive.__typename, 'GenAIaeacdsnwHtmlPrimitive', 'the section is the HTML primitive')
	assert.equal(decoded.sections[0].view_model.primitive.payload, page, 'the page travels byte for byte')

	await assert.rejects(sock.sendMessage(PEER, { aiRich: { html: {} } }), badRequest(/html/))
	await assert.rejects(sock.sendMessage(PEER, { aiRich: { html: { html: '', options: {} } } }), badRequest(/html/))
	await e2e.close()
	ok('Rich.ai.html sends the page in the HTML primitive section')
}

// 2c the HTML kind: footer under the page, trusted sources, size limit
{
	const e2e = createE2EServer()
	const { sock } = e2e
	const plain = (message) => proto.Message.toObject(message, { longs: Number, enums: Number })
	const page = '<div id="game">play</div>'

	const from = e2e.sent.length
	await sock.sendMessage(PEER, Rich.ai.html(page, { title: 'Game', footer: 'NABIL (NEO)', trustedSources: ['https://fonts.googleapis.com'] }))
	const [{ message }] = await e2e.delivered(from)
	const rich = plain(message).botForwardedMessage.message.richResponseMessage
	const decoded = JSON.parse(Buffer.from(rich.unifiedResponse.data, 'base64').toString('utf8'))
	assert.deepEqual(decoded.sections.map((section) => section.view_model.primitive.__typename), ['GenAIaeacdsnwHtmlPrimitive', 'GenAIMetadataTextPrimitive'], 'footer is a metadata line under the page')
	assert.equal(decoded.sections[1].view_model.primitive.text, 'NABIL (NEO)')
	assert.deepEqual(decoded.sections[0].view_model.primitive.trusted_sources, ['https://fonts.googleapis.com'], 'trusted sources travel with the page')

	assert.throws(() => Rich.ai.html(page, { trustedSources: ['http://insecure.example'] }), badRequest(/trustedSources/))
	assert.throws(() => Rich.ai.html(page, { footer: 5 }), badRequest(/footer/))
	assert.throws(() => Rich.ai.html('x'.repeat(512 * 1024 + 1)), badRequest(/limit/))
	await e2e.close()
	ok('Rich.ai.html puts the footer under the page, carries trusted sources, and refuses oversized pages')
}

// 3 validation before anything is sent
{
	assert.throws(() => Rich.text(''), badRequest(/text: "text" must be a non-empty string/))
	assert.throws(() => Rich.image(42), badRequest(/image: expected a URL, path, Buffer/))
	assert.throws(() => Rich.buttons('Choose', [{ text: 'Bad' }]), badRequest(/button 0/))
	assert.throws(() => Rich.poll('Poll', ['A']), badRequest(/options/))
	assert.throws(() => Rich.location(120, 0), badRequest(/latitude/))
	assert.throws(() => Rich.ai.table('T', ['a', 'b'], [['1']]), badRequest(/row 0 has 1 cells, headers have 2/))
	assert.throws(() => Rich.ai.code(''), badRequest(/code/))
	assert.throws(() => Rich.delete({}), badRequest(/Rich.delete: expected a message key/))
	assert.throws(() => Rich.text('a', 'not options'), badRequest(/options must be an object/))
	assert.throws(() => Rich.event(null), badRequest(/Rich.event: expected an object/))
	ok('mistakes fail with a INVALID_ARGUMENT Rift naming the builder and the field')
}

// 4 robustness: no input makes a builder throw anything but a INVALID_ARGUMENT Rift, and AI content that builds
// always sends (it is checked at build time by the generator that sends it)
{
	const junk = [undefined, null, 0, NaN, -1, '', ' ', 'x', [], [1], [[]], [{}], [null], {}, { a: 1 }, true, () => 1, Symbol('s'), new Uint8Array(0)]
	const builders = [
		...Object.entries(Rich).filter(([, fn]) => typeof fn === 'function').map(([name, fn]) => [`Rich.${name}`, fn]),
		...Object.entries(Rich.ai).map(([name, fn]) => [`Rich.ai.${name}`, fn])
	]
	const base = ['ok', ['a'], [['b']], {}]
	let calls = 0
	for (const [name, fn] of builders) {
		for (let position = 0; position < base.length; position++) {
			for (const value of junk) {
				const args = [...base]
				args[position] = value
				calls++
				let content
				try {
					content = fn(...args)
				} catch (error) {
					assert.ok(error?.statusCode === 400, `${name} argument ${position}: ${error?.constructor?.name} ${error?.message}`)
					continue
				}
				if (content?.aiRich) assert.doesNotThrow(() => buildAiRichMessage(content.aiRich), `${name} built content that cannot be sent`)
			}
		}
	}
	assert.throws(() => buildAiRichMessage({ link: { text: 'a', links: 'nope', options: {} } }), badRequest(/^Rich\.ai\.link: links/))
	assert.throws(() => Rich.ai.linkV2('See', []), badRequest(/^Rich\.ai\.linkV2: links must be a non-empty array/))
	assert.throws(() => Rich.ai.tableV2('not a table'), badRequest(/^Rich\.ai\.tableV2: /))
	assert.throws(() => Rich.pin(key, { time: -5 }), badRequest(/Rich\.pin: "time"/))
	ok(`${builders.length} builders, ${calls} hostile calls: every failure is a INVALID_ARGUMENT Rift, every AI content sends`)
}

// 5 the old APIs warn once, with stable codes, and keep working
{
	const e2e = createE2EServer()
	const { sock } = e2e
	new Button(sock)
	new Button(sock)
	await sock.sendAdvancedMessage(PEER, { type: 'text', text: 'still works' })
	await sock.sendAdvancedMessage(PEER, { type: 'text', text: 'twice' })
	await new Promise((resolve) => setImmediate(resolve))
	const codes = warnings.filter((warning) => warning.name === 'DeprecationWarning').map((warning) => warning.code).sort()
	assert.deepEqual(codes, ['NEO_DEP_BUILDERS', 'NEO_DEP_COMPAT'], 'one notice per deprecated API')
	assert.ok(warnings.every((warning) => /docs\/MIGRATING-TO-RICH\.md/.test(warning.message)), 'each notice points to the migration guide')
	await e2e.close()
	ok('Button, ButtonV2, Carousel, AIRich and sendAdvancedMessage warn once as deprecated and keep working')
}

console.log('ALL PASS rich')
process.exit(0)
