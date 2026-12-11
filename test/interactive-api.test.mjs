// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 9: the Interactive category. Buttons, lists, carousels, flow replies and payments
// already have suites (message-features, interactive-biz, commerce-replies, security-compat,
// library-fixes, protocol-compat); this suite covers the rest of docs/api/interactive.md: the AI
// rich response generators and send methods, code tokenizers, LaTeX, links, unified responses,
// the builders, native flow buttons and payment helpers.
import assert from 'node:assert/strict'
import { proto } from '#vendor/protococktail'
import {
	AIRich,
	BUILDER_VERSION,
	ButtonV2,
	Carousel,
	CodeHighlightType,
	FLOW_REPLY_KINDS,
	InvoiceAttachmentType,
	NATIVE_FLOW_BUTTON_MAP,
	PAYMENT_SERVICES,
	PaymentInviteType,
	PaymentServiceType,
	RichSubMessageType,
	buildBotForwardedMessage,
	buildInvoiceMessage,
	buildPaymentInviteMessage,
	buildRichContextInfo,
	captureUnifiedResponse,
	decodeUnifiedResponse,
	extractIE,
	generateCodeBlockContent,
	generateCodeBlockContentV2,
	generateHtmlContent,
	generateLatexContent,
	generateLatexImageContent,
	generateLatexInlineImageContent,
	generateLinkContent,
	generateLinkContentV2,
	generateListContent,
	generateRichMessageContent,
	generateTableContent,
	generateTableContentV2,
	generateUnifiedResponseContent,
	getInteractiveBizType,
	resolveInvoiceAttachmentType,
	tokenizeCode,
	tokenizeCodeV2,
	toNativeFlowButton,
	toNativeFlowButtons,
	toTableMetadataV2
} from '../src/index.js'
import { createMockServer } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.statusCode
const throwsWith = (fn, statusCode, pattern) =>
	assert.throws(fn, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const CHANNEL = '120363000000000001@newsletter'
const QUOTED = { key: { remoteJid: '212611111111@s.whatsapp.net', id: 'Q1', fromMe: false }, message: { conversation: 'question' } }
const rich = (message) => message.botForwardedMessage.message.richResponseMessage
const unified = (message) => decodeUnifiedResponse(rich(message).unifiedResponse.data)
const roundTrip = (message) => proto.Message.decode(proto.Message.encode(message).finish())

// 1 tokenizers and constants
{
	const blocks = tokenizeCode("const x = 42 // answer\nreturn call('hi')", 'javascript')
	const typed = blocks.map((block) => [block.highlightType, block.codeContent.trim()]).filter(([, text]) => text)
	assert.ok(typed.some(([type, text]) => type === CodeHighlightType.KEYWORD && text === 'const'))
	assert.ok(typed.some(([type, text]) => type === CodeHighlightType.COMMENT && text === '// answer'))
	assert.ok(typed.some(([type, text]) => type === CodeHighlightType.METHOD && text === 'call'))
	assert.equal(blocks.map((block) => block.codeContent).join(''), "const x = 42 // answer\nreturn call('hi')", 'tokens join back to the code')
	const v2 = tokenizeCodeV2('def f():\n    # note\n    return 1', 'python')
	assert.equal(v2.codeBlock.map((token) => token.codeContent).join(''), 'def f():\n    # note\n    return 1')
	assert.ok(v2.unified_codeBlock.some((token) => token.type === 'KEYWORD' && token.content === 'def'))
	assert.ok(v2.unified_codeBlock.some((token) => token.type === 'COMMENT'))
	throwsWith(() => tokenizeCode(42), 400, /code must be a string/)
	throwsWith(() => tokenizeCodeV2(undefined), 400)
	assert.deepEqual(CodeHighlightType, { DEFAULT: 0, KEYWORD: 1, METHOD: 2, STRING: 3, NUMBER: 4, COMMENT: 5 })
	assert.equal(RichSubMessageType.TABLE, 4)
	assert.equal(RichSubMessageType.LATEX, 8)
	ok('tokenizeCode, tokenizeCodeV2, CodeHighlightType, RichSubMessageType')
}

// 2 rich response generators (V1: submessages)
{
	const context = buildRichContextInfo(QUOTED)
	assert.deepEqual([context.isForwarded, context.forwardOrigin, context.stanzaId, context.participant], [true, 4, 'Q1', '212611111111@s.whatsapp.net'])
	assert.deepEqual(rich(buildBotForwardedMessage([{ messageType: 2, messageText: 'x' }], {})).submessages, [{ messageType: 2, messageText: 'x' }])

	const table = generateTableContent('Plans', ['Plan', 'Price'], [['Basic', 0], ['Pro', 9]], QUOTED, { headerText: 'Pricing', footer: 'Monthly' })
	assert.match(table.messageId, /^3EB0/)
	const tableSubs = rich(table.message).submessages
	assert.deepEqual(tableSubs.map((sub) => sub.messageType), [2, 4, 2])
	assert.deepEqual(tableSubs[1].tableMetadata.rows, [{ items: ['Plan', 'Price'], isHeading: true }, { items: ['Basic', '0'] }, { items: ['Pro', '9'] }])
	throwsWith(() => generateTableContent('T', [], [['a']]), 400, /headers must be a non-empty array/)
	throwsWith(() => generateTableContent('T', ['h'], ['a']), 400, /rows must be an array of arrays/)

	const list = generateListContent('Steps', ['One', ['Two', 'b']], undefined)
	assert.deepEqual(rich(list.message).submessages[0].tableMetadata.rows, [{ items: ['One'] }, { items: ['Two', 'b'] }])
	throwsWith(() => generateListContent('Steps', []), 400)

	const code = generateCodeBlockContent('let a = 1', undefined, { title: 'Example', language: 'js' })
	const codeSub = rich(code.message).submessages.find((sub) => sub.messageType === 5)
	assert.equal(codeSub.codeMetadata.codeLanguage, 'js')
	throwsWith(() => generateCodeBlockContent(null), 400)

	const custom = generateRichMessageContent([{ messageType: 2, messageText: 'Hello' }], QUOTED)
	assert.equal(rich(custom.message).contextInfo.stanzaId, 'Q1')
	throwsWith(() => generateRichMessageContent([]), 400, /submessages/)

	const htmlPage = generateHtmlContent('<div id="game">play</div>', 'Game', undefined, { footer: 'NABIL (NEO)' })
	const htmlRich = rich(htmlPage.message)
	assert.deepEqual(htmlRich.submessages.map((sub) => sub.messageText), ['Game', 'NABIL (NEO)'], 'html: title above, footer below')
	const htmlSections = JSON.parse(Buffer.from(htmlRich.unifiedResponse.data, 'base64').toString('utf8')).sections
	assert.equal(htmlSections[0].view_model.primitive.__typename, 'GenAIaeacdsnwHtmlPrimitive')
	assert.equal(htmlSections[0].view_model.primitive.payload, '<div id="game">play</div>')
	throwsWith(() => generateHtmlContent(''), 400, /html/)
	throwsWith(() => generateHtmlContent(null), 400, /html/)

	const latex = generateLatexContent(undefined, { text: 'Euler', expressions: [{ latexExpression: 'e^{i\\pi}+1=0', url: 'https://example.com/e.png', width: 120, height: 30 }] })
	assert.equal(rich(latex.message).submessages[0].latexMetadata.expressions[0].latexExpression, 'e^{i\\pi}+1=0')
	throwsWith(() => generateLatexContent(undefined, { expressions: [] }), 400, /expressions must be a non-empty array/)
	throwsWith(() => generateLatexContent(undefined, { expressions: [{}] }), 400, /latexExpression/)
	for (const message of [table.message, list.message, code.message, latex.message, htmlPage.message]) assert.ok(roundTrip(message).botForwardedMessage, 'encodes as protobuf')
	ok('buildRichContextInfo, buildBotForwardedMessage, table, list, code, rich, LaTeX and HTML generators and their 400s')
}

// 3 LaTeX images, rendered and uploaded
{
	const rendered = []
	const render = async (expression) => (rendered.push(expression), { buffer: Buffer.from(expression), width: 100, height: 20 })
	const upload = async (buffer, type) => ({ url: `https://mmg.whatsapp.net/${type}/${buffer.length}` })
	const options = { text: 'Formulas', expressions: [{ latexExpression: 'a^2' }, { latexExpression: 'b^2' }] }
	const image = await generateLatexImageContent(undefined, options, upload, render)
	assert.deepEqual(rich(image.message).submessages[0].latexMetadata.expressions.map((e) => [e.latexExpression, e.url, e.width]), [['a^2', 'https://mmg.whatsapp.net/image/3', 100], ['b^2', 'https://mmg.whatsapp.net/image/3', 100]])
	const inline = await generateLatexInlineImageContent(undefined, options, upload, render)
	assert.deepEqual(rich(inline.message).submessages.map((sub) => sub.messageType), [2, 3, 3], 'text, then one inline image per expression')
	assert.deepEqual(rendered, ['a^2', 'b^2', 'a^2', 'b^2'])
	await rejectsWith(generateLatexImageContent(undefined, options, upload), 400, /renderLatexToPng must be a function/)
	await rejectsWith(generateLatexInlineImageContent(undefined, options, undefined, render), 400, /uploadFn must be a function/)
	ok('generateLatexImageContent and generateLatexInlineImageContent: render, upload, 400s')
}

// 4 unified responses (V2), links, capture and resend
{
	assert.deepEqual(toTableMetadataV2(['Plans', 'Plan|Price', 'Basic|0;;Pro|9']).rows, [{ items: ['Plan', 'Price'], isHeading: true }, { items: ['Basic', '0'] }, { items: ['Pro', '9'] }])
	throwsWith(() => toTableMetadataV2([]), 400)
	const tableV2 = generateTableContentV2(['Plans', 'Plan,Price', 'Basic,0'], QUOTED, { title: 'Pricing' })
	assert.equal(rich(tableV2.message).contextInfo.stanzaId, 'Q1')
	assert.ok(unified(tableV2.message).sections.length >= 2)

	const codeV2 = generateCodeBlockContentV2('print(1)', undefined, { language: 'python', title: 'Run this', footer: 'Done' })
	assert.equal(unified(codeV2.message).sections.length, 3, 'title, code and footer sections')
	assert.equal(unified(codeV2.message).sections[0].primitives[0].text, 'Run this', 'the title is shown')
	throwsWith(() => generateCodeBlockContentV2(1), 400)

	const links = generateLinkContent('See the docs', ['https://example.com', { url: 'https://neo.example', displayName: 'Neo' }], QUOTED, { citations: [{ sourceTitle: 'Example' }] })
	assert.equal(links.message.messageContextInfo.botMetadata.richResponseSourcesMetadata.sources.length, 1)
	assert.equal(rich(links.message).contextInfo.stanzaId, 'Q1')
	throwsWith(() => generateLinkContent('x', []), 400, /links must be a non-empty array/)
	throwsWith(() => generateLinkContent('x', [{ displayName: 'no url' }]), 400, /links\[0\]/)
	const linksV2 = generateLinkContentV2('Sources', [{ url: 'https://example.com', sourceDisplayName: 'Example' }], QUOTED)
	assert.equal(rich(linksV2.message).contextInfo.stanzaId, 'Q1', 'a V2 link quote points at its message')
	assert.equal(unified(linksV2.message).sections.length, 2)

	const captured = captureUnifiedResponse(codeV2.message)
	assert.equal(captured.unifiedResponse.data, rich(codeV2.message).unifiedResponse.data)
	assert.equal(captureUnifiedResponse({ conversation: 'x' }), null)
	const resent = generateUnifiedResponseContent(QUOTED, captured)
	assert.equal(rich(resent.message).unifiedResponse.data, captured.unifiedResponse.data)
	throwsWith(() => generateUnifiedResponseContent(QUOTED, null), 400, /captureUnifiedResponse/)
	assert.deepEqual(decodeUnifiedResponse('not base64 json'), { decodeError: decodeUnifiedResponse('not base64 json').decodeError })
	ok('toTableMetadataV2, table/code/link V2, generateLinkContent, captureUnifiedResponse, generateUnifiedResponseContent, decodeUnifiedResponse')
}

// 5 socket send methods, read back from a channel (plaintext)
{
	const server = createMockServer({ respond: (node) => (node.tag === 'message' ? null : undefined) })
	const { sock } = server
	const sent = async (call) => {
		const next = server.next()
		const result = await call()
		const node = await next
		assert.equal(node.attrs.id, result.messageId, 'the stanza carries the returned id')
		return rich(proto.Message.decode(node.content[0].content))
	}
	assert.deepEqual((await sent(() => sock.sendTable(CHANNEL, 'T', ['A'], [['1']]))).submessages[0].tableMetadata.title, 'T')
	assert.ok((await sent(() => sock.sendTableV2(CHANNEL, ['T', 'A|B', '1|2']))).unifiedResponse.data)
	assert.equal((await sent(() => sock.sendList(CHANNEL, 'L', ['x']))).submessages[0].messageType, 4)
	assert.equal((await sent(() => sock.sendCodeBlock(CHANNEL, 'let a'))).submessages[0].messageType, 5)
	assert.ok((await sent(() => sock.sendCodeBlockV2(CHANNEL, 'let a'))).unifiedResponse.data)
	assert.equal((await sent(() => sock.sendLink(CHANNEL, 'Docs', ['https://example.com']))).submessages[0].messageText, 'Docs')
	assert.ok((await sent(() => sock.sendLinkV2(CHANNEL, 'Docs', ['https://example.com']))).unifiedResponse.data)
	assert.equal((await sent(() => sock.sendLatex(CHANNEL, undefined, { expressions: [{ latexExpression: 'x', url: 'https://e/x.png', width: 1, height: 1 }] }))).submessages[0].messageType, 8)
	const render = async () => ({ buffer: Buffer.from('png'), width: 1, height: 1 })
	const upload = async () => ({ directPath: '/v/x' })
	assert.equal((await sent(() => sock.sendLatexImage(CHANNEL, undefined, { expressions: [{ latexExpression: 'x' }] }, render, upload))).submessages[0].latexMetadata.expressions[0].url, '/v/x')
	assert.equal((await sent(() => sock.sendLatexInlineImage(CHANNEL, undefined, { expressions: [{ latexExpression: 'x' }] }, render, upload))).submessages[0].messageType, 3)
	assert.equal((await sent(() => sock.sendRichMessage(CHANNEL, [{ messageType: 2, messageText: 'Hi' }]))).submessages[0].messageText, 'Hi')
	const captured = captureUnifiedResponse(generateCodeBlockContentV2('x').message)
	const resentData = (await sent(() => sock.sendUnifiedResponse(CHANNEL, undefined, captured))).unifiedResponse.data
	assert.equal(Buffer.from(resentData).toString('base64'), captured.unifiedResponse.data, 'the captured response is sent unchanged')
	await rejectsWith(sock.sendTable(CHANNEL, 'T', 'not headers', []), 400)
	assert.equal(typeof sock.captureUnifiedResponse, 'function')
	assert.equal(typeof sock.messageBuilders.sendStatusWhatsApp, 'function', 'messageBuilders exposes the builders bound to the socket')
	await server.close()
	ok('sendTable, sendTableV2, sendList, sendCodeBlock(V2), sendLink(V2), sendLatex, sendLatexImage, sendLatexInlineImage, sendRichMessage, sendUnifiedResponse, messageBuilders')
}

// 6 builders: BUILDER_VERSION, extractIE, ButtonV2, Carousel, AIRich
{
	assert.match(BUILDER_VERSION, /^\d+\.\d+$/)
	const ie = extractIE('Read [the docs](https://example.com) and [](https://source.example)')
	assert.deepEqual(ie.ie.map((entry) => entry.type), ['hyperlink', 'citation'])
	assert.match(ie.text, /\{\{MBUILDER_HYPERLINK_0\}\}https:\/\/example\.com\{\{\/MBUILDER_HYPERLINK_0\}\}/)
	assert.deepEqual(extractIE('plain', { extract: false }), { text: 'plain', ie: [] })

	const client = { relayMessage: async () => 'sent' }
	const buttons = new ButtonV2(client).setBody('Pick one').setFooter('Neo').addButton('Yes', 'yes').addButton('No', 'no')
	const built = await buttons.build('212611111111@s.whatsapp.net')
	assert.deepEqual(built.message.buttonsMessage.buttons.map((b) => b.buttonId), ['yes', 'no'])
	throwsWith(() => buttons.addRawButton('x'), 400, /plain object/)
	await rejectsWith(new ButtonV2(client).send('212611111111@s.whatsapp.net'), 400, /at least one button/)
	throwsWith(() => new ButtonV2(), 400, /Socket is required/)

	const carousel = new Carousel(client).setBody('Cards')
	throwsWith(() => carousel.addCard({ header: {} }), 400, /must include an image or video/)
	await rejectsWith(carousel.send('212611111111@s.whatsapp.net'), 400, /at least one card/)

	const ai = new AIRich(client).setTitle('Answer').addText('Hello [world](https://example.com)').addCode('let a = 1').addTable([['Plan', 'Price'], ['Pro', '9']])
	const message = ai.build({ quoted: QUOTED })
	assert.equal(rich(message).contextInfo.stanzaId, 'Q1')
	assert.ok(decodeUnifiedResponse(rich(message).unifiedResponse.data).sections.length >= 3)
	ok('BUILDER_VERSION, extractIE, ButtonV2, Carousel, AIRich: build and 400s')
}

// 7 native flow buttons, biz node, flow kinds, payments
{
	assert.deepEqual(toNativeFlowButton({ text: 'Copy', copy: 'NEO10', icon: 'promotion' }), { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: 'Copy', copy_code: 'NEO10', icon: 'PROMOTION' }) })
	assert.equal(toNativeFlowButtons([{ text: 'Hi', id: '.hi' }])[0].name, 'quick_reply')
	throwsWith(() => toNativeFlowButton({ name: 'quick_reply', buttonParamsJson: '{broken', icon: 'x' }), 400, /not valid JSON/)
	throwsWith(() => toNativeFlowButtons('x'), 400, /must be an array/)
	assert.equal(NATIVE_FLOW_BUTTON_MAP.review_and_pay, 'order_details')
	assert.equal(getInteractiveBizType({ interactiveMessage: { nativeFlowMessage: { buttons: [{ name: 'review_and_pay' }] } } }), 'order_details')
	assert.equal(getInteractiveBizType({ listMessage: {} }), 'list')
	assert.equal(getInteractiveBizType({ conversation: 'x' }), null)
	assert.deepEqual([...FLOW_REPLY_KINDS], ['buttons', 'list', 'template', 'native_flow'])

	assert.equal(PAYMENT_SERVICES.UPI.currency, 'INR')
	assert.equal(PaymentServiceType.PIX, PAYMENT_SERVICES.PIX.type)
	const invite = buildPaymentInviteMessage({ service: 'pix', expiry: 3600 }).paymentInviteMessage
	assert.deepEqual([invite.serviceType, invite.inviteType], [PaymentServiceType.PIX, PaymentInviteType.DEFAULT])
	assert.ok(invite.expiryTimestamp > Date.now() / 1000)
	throwsWith(() => buildPaymentInviteMessage({ service: 'paypal' }), 400, /service must be one of/)
	assert.equal(resolveInvoiceAttachmentType('pdf'), InvoiceAttachmentType.PDF)
	assert.equal(resolveInvoiceAttachmentType(undefined, 'image/jpeg'), InvoiceAttachmentType.IMAGE)
	const invoice = buildInvoiceMessage({ note: 'Order 12', token: 'INV-12' }, { mimetype: 'application/pdf', directPath: '/v/inv', mediaKey: Buffer.alloc(32) }).invoiceMessage
	assert.deepEqual([invoice.note, invoice.attachmentType, invoice.attachmentDirectPath], ['Order 12', InvoiceAttachmentType.PDF, '/v/inv'])
	throwsWith(() => buildInvoiceMessage({}), 400, /needs a note, a token or an attachment/)
	ok('toNativeFlowButton(s), NATIVE_FLOW_BUTTON_MAP, getInteractiveBizType, FLOW_REPLY_KINDS, payment invites and invoices')
}

console.log('ALL PASS interactive-api')
