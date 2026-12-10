// Keep in Chat, Payment Invitation, Invoice and Flow Reply Helpers (NABIL).
// Payloads go through generateWAMessageContent, round-trip through protobuf and are read back.
import assert from 'node:assert/strict'
import {
	buildFlowReply,
	buildKeepInChatMessage,
	createFlowReplyRouter,
	generateWAMessageContent,
	getFlowReplyId,
	getInvoiceAttachment,
	getPaymentSupport,
	initAuthCreds,
	inspectMessage,
	isFlowReply,
	isKeptInChat,
	KeepType,
	parseFlowReply,
	parseKeepInChat,
	parsePaymentMessage,
	PaymentServiceType,
	proto,
	ensureCrypto
} from '../src/index.js'
import processMessage, { cleanMessage, isRealMessage } from '../src/Utils/process-message.js'

await ensureCrypto()

const ok = name => console.log('ok', name)
const roundTrip = message => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(message)).finish())
const fakeUpload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/v/t62/invoice' })
const build = async content => roundTrip(await generateWAMessageContent(content, { upload: fakeUpload }))
const badRequest = pattern => error => error?.statusCode === 400 && pattern.test(error.message)
const chat = '212600000000@s.whatsapp.net'
const target = { remoteJid: chat, fromMe: false, id: 'TARGET1' }

// 1. keep in chat: send content, undo, parse
{
	const kept = await build({ keepInChat: target })
	assert.equal(kept.keepInChatMessage.key.id, 'TARGET1')
	assert.equal(kept.keepInChatMessage.keepType, KeepType.KEEP_FOR_ALL)
	assert.ok(Number(kept.keepInChatMessage.timestampMs) > 0)
	assert.equal(kept.messageContextInfo?.messageSecret, undefined, 'no reporting secret on a keep')
	const released = await build({ keepInChat: target, undo: true })
	assert.equal(released.keepInChatMessage.keepType, KeepType.UNDO_KEEP_FOR_ALL)
	assert.deepEqual(parseKeepInChat(kept).kept, true)
	assert.deepEqual(parseKeepInChat(released).kept, false)
	assert.equal(parseKeepInChat({ conversation: 'hi' }), undefined)
	assert.throws(() => buildKeepInChatMessage({ id: 'x' }), badRequest(/keepInChat/))
	assert.equal(inspectMessage({ key: target, message: kept }).category, 'protocol')
	assert.equal(isKeptInChat({ keepInChat: { keepType: KeepType.KEEP_FOR_ALL } }), true)
	assert.equal(isKeptInChat({}), false)
	ok('keep in chat: keep, undo, parse and validation')
}

// 2. keep in chat: a received keep updates the target and is not a real message
{
	const creds = initAuthCreds()
	creds.me = { id: '212611111111:1@s.whatsapp.net', name: 'me' }
	const events = []
	const ev = { emit: (name, data) => events.push([name, data]) }
	const received = {
		key: { remoteJid: chat, fromMe: false, id: 'KEEP1' },
		messageTimestamp: 1765000000,
		message: { ephemeralMessage: { message: buildKeepInChatMessage({ remoteJid: chat, fromMe: true, id: 'MINE1' }) } }
	}
	assert.equal(isRealMessage(received), false)
	cleanMessage(received, creds.me.id, undefined)
	await processMessage(received, { ev, creds, signalRepository: {}, keyStore: {}, logger: undefined, options: {}, getMessage: async () => undefined })
	const update = events.find(([name]) => name === 'messages.update')?.[1]?.[0]
	assert.ok(update, 'messages.update emitted')
	assert.equal(update.key.id, 'MINE1')
	assert.equal(update.key.fromMe, false, 'their "fromMe" is mapped to our perspective')
	assert.equal(update.update.keepInChat.keepType, KeepType.KEEP_FOR_ALL)
	assert.equal(update.update.keepInChat.deviceJid, chat)
	ok('keep in chat: received keep emits messages.update on the target')
}

// 3. payment invitation
{
	const before = Math.floor(Date.now() / 1000)
	const invite = await build({ paymentInvite: { service: 'pix', expiry: 3600, referralId: 'NEO' } })
	const p = invite.paymentInviteMessage
	assert.equal(p.serviceType, PaymentServiceType.PIX)
	assert.ok(Number(p.expiryTimestamp) >= before + 3600)
	assert.equal(p.referralId, 'NEO')
	const parsed = parsePaymentMessage(invite)
	assert.equal(parsed.type, 'payment-invite')
	assert.equal(parsed.service, 'PIX')
	assert.equal(parsed.inviteType, 'DEFAULT')
	assert.equal((await build({ paymentInvite: {} })).paymentInviteMessage.serviceType, PaymentServiceType.UPI)
	assert.throws(() => getPaymentSupport('PAYPAL'), badRequest(/service/))
	await assert.rejects(build({ paymentInvite: { expiry: -1 } }), badRequest(/expiry/))
	assert.deepEqual(getPaymentSupport('UPI').regions, ['IN'])
	assert.equal(getPaymentSupport(PaymentServiceType.NOVI).status, 'discontinued')
	assert.equal(inspectMessage({ key: target, message: invite }).category, 'payment')
	ok('payment invitation: services, expiry, parse and support matrix')
}

// 4. invoice: text only, PDF and image attachments
{
	const plain = await build({ invoice: { note: 'Order #123', token: 'INV-123' } })
	assert.deepEqual(parsePaymentMessage(plain), { type: 'invoice', note: 'Order #123', token: 'INV-123', attachment: undefined })
	assert.equal(getInvoiceAttachment(plain.invoiceMessage), undefined)

	const pdf = await build({ invoice: { note: 'Order #124', attachment: Buffer.from('%PDF-1.4 test'), attachmentType: 'pdf' } })
	const inv = pdf.invoiceMessage
	assert.equal(inv.attachmentType, proto.Message.InvoiceMessage.AttachmentType.PDF)
	assert.equal(inv.attachmentMimetype, 'application/pdf')
	assert.equal(inv.attachmentDirectPath, '/v/t62/invoice')
	assert.equal(inv.attachmentMediaKey.length, 32)
	assert.equal(parsePaymentMessage(pdf).attachment.kind, 'pdf')
	const download = getInvoiceAttachment(inv)
	assert.equal(download.mediaType, 'document')
	assert.equal(download.media.directPath, '/v/t62/invoice')

	await assert.rejects(build({ invoice: {} }), badRequest(/invoice/))
	await assert.rejects(build({ invoice: { note: 'x', attachment: Buffer.from('x'), attachmentType: 'gif' } }), badRequest(/attachmentType/))
	ok('invoice: note, token, PDF attachment and download fields')
}

// 5. flow replies: build and parse every kind
{
	const buttons = await build({ flowReply: { kind: 'buttons', id: '.menu', text: 'Menu' } })
	assert.deepEqual(parseFlowReply(buttons), { kind: 'buttons', id: '.menu', text: 'Menu', params: {} })
	const list = await build({ flowReply: { kind: 'list', id: 'row-2', text: 'Option 2', description: 'second' } })
	assert.deepEqual(parseFlowReply(list), { kind: 'list', id: 'row-2', text: 'Option 2', description: 'second', params: {} })
	const template = await build({ flowReply: { kind: 'template', id: 'tpl', text: 'Yes', index: 1 } })
	assert.equal(parseFlowReply(template).index, 1)
	const quick = await build({ flowReply: { id: '.ping', text: 'Ping' } })
	const q = parseFlowReply(quick)
	assert.equal(q.kind, 'native_flow')
	assert.equal(q.name, 'quick_reply')
	assert.equal(q.id, '.ping')
	assert.equal(q.version, 1)
	const select = buildFlowReply({ name: 'single_select', params: { selected_row_id: 'r9' } })
	assert.equal(getFlowReplyId(select), 'r9')
	assert.throws(() => buildFlowReply({ kind: 'carousel' }), badRequest(/kind/))
	assert.throws(() => buildFlowReply({ kind: 'list' }), badRequest(/id/))
	ok('flow replies: buttons, list, template, quick_reply and single_select')
}

// 6. flow replies: WhatsApp Flow submissions, wrappers, quoted context and non-replies
{
	const submission = buildFlowReply({ name: 'flow', flowToken: 'signup', params: { name: 'Nabil', plan: 'pro' } })
	const wrapped = {
		key: { remoteJid: chat, fromMe: false, id: 'R1' },
		message: { ephemeralMessage: { message: { ...submission, interactiveResponseMessage: { ...submission.interactiveResponseMessage, contextInfo: { stanzaId: 'MENU1', participant: chat } } } } }
	}
	const reply = parseFlowReply(wrapped)
	assert.equal(reply.version, 3)
	assert.deepEqual(reply.flow, { token: 'signup', fields: { name: 'Nabil', plan: 'pro' } })
	assert.deepEqual(reply.quoted, { id: 'MENU1', participant: chat })
	const broken = { interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'x', paramsJson: '{bad' } } }
	assert.deepEqual(parseFlowReply(broken).params, { raw: '{bad' })
	assert.equal(isFlowReply({ conversation: 'hello' }), false)
	assert.equal(parseFlowReply(undefined), undefined)
	ok('flow replies: flow submissions, wrappers, quoted and malformed params')
}

// 7. reply router
{
	const seen = []
	const router = createFlowReplyRouter()
		.on('.menu', r => seen.push(['menu', r.id]))
		.on(/^buy:/, r => seen.push(['buy', r.id]))
		.onFlow('signup', r => seen.push(['flow', r.flow.fields.name]))
		.onKind('list', r => seen.push(['list', r.id]))
		.otherwise(r => seen.push(['other', r.id]))
	assert.equal(await router.handle(buildFlowReply({ id: '.menu' })), true)
	await router.handle(buildFlowReply({ kind: 'buttons', id: 'buy:42' }))
	await router.handle(buildFlowReply({ name: 'flow', flowToken: 'signup', params: { name: 'N' } }))
	await router.handle(buildFlowReply({ kind: 'list', id: 'row' }))
	await router.handle(buildFlowReply({ id: 'unknown' }))
	assert.equal(await router.handle({ conversation: 'not a reply' }), false)
	assert.deepEqual(seen, [['menu', '.menu'], ['buy', 'buy:42'], ['flow', 'N'], ['list', 'row'], ['other', 'unknown']])
	assert.throws(() => createFlowReplyRouter().on('.x'), (error) => error.statusCode === 400)
	ok('flow replies: router by id, pattern, flow token, kind and fallback')
}

console.log('ALL PASS commerce-replies')
