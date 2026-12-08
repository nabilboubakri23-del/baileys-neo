// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 2: the Messaging category. Every API in docs/api/messaging.md is exercised
// here, socket methods against the mock WhatsApp server, with their behaviour and their errors.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { proto } from 'protococktail'
import {
	KeepType,
	MESSAGE_ALIASES,
	MESSAGE_EDIT_WINDOW_SECONDS,
	MESSAGE_FLAGS,
	MESSAGE_WRAPPERS,
	applyMessageFlags,
	buildKeepInChatMessage,
	cleanMessage,
	decryptEventResponse,
	decryptPollVote,
	extractMessageContent,
	generateForwardMessageContent,
	generateMessageID,
	generateMessageIDV2,
	generateWAMessage,
	generateWAMessageContent,
	generateWAMessageFromContent,
	getAggregateResponsesInEventMessage,
	getAggregateVotesInPollMessage,
	getContentType,
	getKeepInChatEditAttribute,
	hasMessageFlags,
	isKeptInChat,
	isRealMessage,
	keepInChatUpdate,
	normalizeMessageAliases,
	normalizeMessageContent,
	parseKeepInChat,
	unwrapMessage,
	updateMessageWithEventResponse,
	updateMessageWithPollUpdate,
	updateMessageWithReaction,
	updateMessageWithReceipt
} from '../src/index.js'
import { messageSecretCrypto } from '../src/Utils/message-secret-crypto.js'
import { ME, createMockServer, roundTrip } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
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

const CHANNEL = '120363000000000001@newsletter'
const ALICE = '212611111111@s.whatsapp.net'
const BOB = '212622222222@s.whatsapp.net'
const GROUP = '120363000000000002@g.us'
const ME_USER = '212600000001@s.whatsapp.net'
const privacyNode = (readreceipts) => ({ tag: 'privacy', attrs: {}, content: [{ tag: 'category', attrs: { name: 'readreceipts', value: readreceipts } }] })
const sha256 = (text) => createHash('sha256').update(text).digest()

// 1 sendMessage and relayMessage: a channel takes plaintext, so the stanza can be read back
{
	const server = createMockServer()
	const { sock } = server
	const [sent, node] = await roundTrip(server, () => sock.sendMessage(CHANNEL, { text: 'Hello channel' }), null)
	assert.equal(node.tag, 'message')
	assert.equal(node.attrs.to, CHANNEL)
	assert.equal(node.attrs.type, 'text')
	assert.equal(proto.Message.decode(node.content[0].content).extendedTextMessage.text, 'Hello channel')
	assert.equal(sent.key.remoteJid, CHANNEL)
	assert.equal(sent.key.fromMe, true)
	assert.equal(sent.key.id, node.attrs.id)
	const [relayedId, relayed] = await roundTrip(server, () => sock.relayMessage(CHANNEL, { conversation: 'raw' }, { messageId: 'NEO-RELAY-1' }), null)
	assert.equal(relayedId, 'NEO-RELAY-1')
	assert.equal(relayed.attrs.id, 'NEO-RELAY-1')
	assert.equal(proto.Message.decode(relayed.content[0].content).conversation, 'raw')
	await server.close()
	ok('sendMessage and relayMessage: stanza, content and key')
}

// 2 receipts: sendReceipt, sendReceipts, readMessages
{
	const server = createMockServer({ respond: (node) => (node.attrs.xmlns === 'privacy' ? privacyNode('all') : undefined) })
	const { sock } = server
	let next = server.next()
	await sock.sendReceipt(ALICE, undefined, ['ID1', 'ID2', 'ID3'], 'read')
	let node = await next
	assert.equal(node.tag, 'receipt')
	assert.deepEqual([node.attrs.id, node.attrs.to, node.attrs.type], ['ID1', ALICE, 'read'])
	assert.match(node.attrs.t, /^\d+$/, 'a read receipt carries its time')
	assert.deepEqual(node.content[0].content.map((item) => item.attrs.id), ['ID2', 'ID3'])
	next = server.next()
	await sock.sendReceipt(GROUP, BOB, ['ID4'])
	node = await next
	assert.deepEqual([node.attrs.to, node.attrs.participant, node.attrs.type], [GROUP, BOB, undefined], 'delivery receipt in a group')
	await rejectsWith(sock.sendReceipt(ALICE, undefined, [], 'read'), 400, /missing ids/)
	await rejectsWith(sock.sendReceipt(undefined, undefined, ['ID'], 'read'), 400, /chat jid/)

	const before = server.sent.length
	await sock.sendReceipts(
		[
			{ remoteJid: ALICE, id: 'A1', fromMe: false },
			{ remoteJid: ALICE, id: 'A2', fromMe: false },
			{ remoteJid: GROUP, id: 'G1', participant: BOB, fromMe: false },
			{ remoteJid: ALICE, id: 'MINE', fromMe: true }
		],
		'played'
	)
	await server.flush()
	const receipts = server.sent.slice(before)
	assert.equal(receipts.length, 2, 'one stanza per chat and sender, own messages skipped')
	assert.deepEqual(receipts.map((receipt) => [receipt.attrs.to, receipt.attrs.type]), [[ALICE, 'played'], [GROUP, 'played']])

	const readBefore = server.sent.length
	await sock.readMessages([{ remoteJid: ALICE, id: 'R1', fromMe: false }])
	await server.flush()
	const readReceipt = server.sent.slice(readBefore).find((stanza) => stanza.tag === 'receipt')
	assert.equal(readReceipt.attrs.type, 'read', 'read receipts on: read')
	await server.close()

	const hidden = createMockServer({ respond: (stanza) => (stanza.attrs.xmlns === 'privacy' ? privacyNode('none') : undefined) })
	await hidden.sock.readMessages([{ remoteJid: ALICE, id: 'R2', fromMe: false }])
	await hidden.flush()
	assert.equal(hidden.sent.find((stanza) => stanza.tag === 'receipt').attrs.type, 'read-self', 'read receipts off: read-self')
	await hidden.close()
	ok('sendReceipt, sendReceipts, readMessages: stanzas, grouping, privacy, 400 for missing ids or jid')
}

// 3 presence: sendPresenceUpdate, presenceSubscribe
{
	const server = createMockServer()
	const { sock } = server
	const online = []
	sock.ev.on('connection.update', ({ isOnline }) => isOnline !== undefined && online.push(isOnline))
	let next = server.next()
	await sock.sendPresenceUpdate('unavailable')
	let node = await next
	assert.deepEqual([node.tag, node.attrs.type, node.attrs.name], ['presence', 'unavailable', 'Neo Test'])
	assert.deepEqual(online, [false])
	next = server.next()
	await sock.sendPresenceUpdate('recording', ALICE)
	node = await next
	assert.equal(node.tag, 'chatstate')
	assert.deepEqual([node.attrs.from, node.attrs.to], [ME, ALICE])
	assert.deepEqual([node.content[0].tag, node.content[0].attrs.media], ['composing', 'audio'])
	next = server.next()
	await sock.sendPresenceUpdate('paused', '100000000009@lid')
	node = await next
	assert.equal(node.attrs.from, '100000000001:7@lid', 'a LID chat gets the LID sender')
	await rejectsWith(sock.sendPresenceUpdate('typing', ALICE), 400, /Unknown presence type/)
	await rejectsWith(sock.sendPresenceUpdate('composing'), 400, /needs the chat jid/)
	next = server.next()
	await sock.presenceSubscribe(GROUP)
	node = await next
	assert.deepEqual([node.tag, node.attrs.type, node.attrs.to], ['presence', 'subscribe', GROUP])
	await rejectsWith(sock.presenceSubscribe('not-a-jid'), 400, /needs a jid/)
	await server.close()

	const unpaired = createMockServer({ registered: false })
	await rejectsWith(unpaired.sock.sendPresenceUpdate('available'), 428, /Not authenticated/)
	await unpaired.close()
	ok('sendPresenceUpdate and presenceSubscribe: presence, chat states, LID sender, 400 and 428')
}

// 4 rejectCall
{
	const server = createMockServer()
	const { sock } = server
	const [, node] = await roundTrip(server, () => sock.rejectCall('CALL-1', ALICE), null)
	assert.equal(node.tag, 'call')
	assert.deepEqual([node.attrs.from, node.attrs.to], [ME, ALICE])
	assert.deepEqual(node.content[0].attrs, { 'call-id': 'CALL-1', 'call-creator': ALICE, count: '0' })
	await rejectsWith(sock.rejectCall('CALL-2'), 400, /call id and the caller/)
	await server.close()
	ok('rejectCall: reject stanza, 400 without call id or caller')
}

// 5 fetchMessageHistory, requestPlaceholderResend, sendStatusMentions: validation and dedupe
{
	const store = new Map()
	const placeholderResendCache = {
		get: (key) => store.get(key),
		set: (key, value) => void store.set(key, value),
		del: (key) => void store.delete(key),
		flushAll: () => store.clear()
	}
	const server = createMockServer({ config: { placeholderResendCache } })
	const { sock } = server
	await rejectsWith(sock.fetchMessageHistory(0, { remoteJid: ALICE, id: 'X', fromMe: false }, 1), 400, /positive whole count/)
	await rejectsWith(sock.fetchMessageHistory(50, { remoteJid: ALICE }, 1), 400, /oldest message/)
	assert.equal(await sock.requestPlaceholderResend({ remoteJid: ALICE, fromMe: false }), undefined, 'no id: nothing requested')
	const key = { remoteJid: ALICE, id: 'PLACEHOLDER-1', fromMe: false }
	const first = sock.requestPlaceholderResend(key)
	assert.equal(await sock.requestPlaceholderResend(key), undefined, 'a second request for the same message is skipped')
	store.delete('PLACEHOLDER-1') // the message arrives while the request waits
	assert.equal(await first, 'RESOLVED')
	await rejectsWith(sock.sendStatusMentions(undefined, [ALICE]), 400, /message content/)
	await rejectsWith(sock.sendStatusMentions({ text: 'hi' }, []), 400, /jids to mention/)
	await rejectsWith(sock.sendStatusMentions({ text: 'hi' }, ['nobody']), 400, /jids to mention/)
	await server.close()

	const unpaired = createMockServer({ registered: false })
	await rejectsWith(unpaired.sock.fetchMessageHistory(10, { remoteJid: ALICE, id: 'X', fromMe: false }, 1), 428, /Not authenticated/)
	await rejectsWith(unpaired.sock.requestPlaceholderResend(key), 428, /Not authenticated/)
	await rejectsWith(unpaired.sock.sendStatusMentions({ text: 'hi' }, [ALICE]), 428, /Not authenticated/)
	await unpaired.close()
	ok('fetchMessageHistory, requestPlaceholderResend, sendStatusMentions: 400, 428, dedupe and RESOLVED')
}

// 6 message ids
{
	assert.match(generateMessageID(), /^3EB0[0-9A-F]{36}$/)
	assert.match(generateMessageIDV2(ME_USER), /^3EB0[0-9A-F]{18}$/)
	assert.match(generateMessageIDV2(), /^3EB0[0-9A-F]{18}$/)
	assert.notEqual(generateMessageIDV2(ME_USER), generateMessageIDV2(ME_USER))
	ok('generateMessageID and generateMessageIDV2: format and uniqueness')
}

// 7 generating messages
{
	const options = { userJid: ME_USER, upload: async () => assert.fail('no upload for text') }
	const content = await generateWAMessageContent({ text: 'hi' }, options)
	assert.equal(content.extendedTextMessage.text, 'hi')
	const message = await generateWAMessage(ALICE, { text: 'hi' }, options)
	assert.equal(message.key.remoteJid, ALICE)
	assert.equal(message.key.fromMe, true)
	assert.equal(message.status, proto.WebMessageInfo.Status.PENDING)
	assert.equal(getContentType(message.message), 'extendedTextMessage')
	assert.ok(isRealMessage(message))

	const quotedText = generateWAMessageFromContent(BOB, { conversation: 'reply' }, { userJid: ME_USER, quoted: message })
	assert.equal(quotedText.message.extendedTextMessage.text, 'reply', 'a quoted conversation becomes extendedTextMessage')
	assert.equal(quotedText.message.extendedTextMessage.contextInfo.stanzaId, message.key.id)
	assert.equal(quotedText.message.extendedTextMessage.contextInfo.remoteJid, ALICE)
	const expiring = generateWAMessageFromContent(ALICE, { conversation: 'bye' }, { userJid: ME_USER, ephemeralExpiration: 86_400 })
	assert.equal(expiring.message.extendedTextMessage.contextInfo.expiration, 86_400)
	const inGroup = generateWAMessageFromContent(GROUP, { conversation: 'all' }, { userJid: ME_USER, messageId: 'FIXED' })
	assert.deepEqual([inGroup.key.id, inGroup.participant, inGroup.message.conversation], ['FIXED', ME_USER, 'all'])

	const forwarded = generateForwardMessageContent({ key: { ...message.key, fromMe: false }, message: message.message })
	assert.equal(forwarded.extendedTextMessage.contextInfo.forwardingScore, 1)
	assert.equal(forwarded.extendedTextMessage.contextInfo.isForwarded, true)
	assert.ok(!forwarded.messageContextInfo?.messageSecret?.length, 'a forward does not reuse the original secret')
	assert.deepEqual(generateForwardMessageContent(message).extendedTextMessage.contextInfo, {}, 'own message: no score')
	assert.equal(generateForwardMessageContent(message, true).extendedTextMessage.contextInfo.forwardingScore, 1)
	const plain = generateForwardMessageContent({ key: { remoteJid: ALICE, fromMe: false, id: 'P' }, message: { conversation: 'plain' } })
	assert.equal(plain.extendedTextMessage.text, 'plain')
	throwsWith(() => generateForwardMessageContent({ key: message.key }), 400, /no content/)
	ok('generateWAMessageContent, generateWAMessage, generateWAMessageFromContent, generateForwardMessageContent')
}

// 8 reading content: normalise, extract, type, unwrap, clean
{
	const wrapped = { ephemeralMessage: { message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'x' } } } } } }
	assert.deepEqual(normalizeMessageContent(wrapped), { imageMessage: { caption: 'x' } })
	assert.equal(normalizeMessageContent(undefined), undefined)
	assert.deepEqual(extractMessageContent(wrapped), { imageMessage: { caption: 'x' } })
	assert.equal(getContentType({ messageContextInfo: {}, conversation: 'x' }), 'conversation')
	assert.equal(getContentType(undefined), undefined)
	const unwrapped = unwrapMessage(wrapped)
	assert.deepEqual(unwrapped.wrappers.map((step) => step.name), ['ephemeralMessage', 'viewOnceMessageV2'])
	assert.deepEqual(unwrapped.content, { imageMessage: { caption: 'x' } })
	assert.ok(MESSAGE_WRAPPERS.includes('ephemeralMessage') && MESSAGE_WRAPPERS.includes('spoilerMessage'))

	const received = {
		key: { remoteJid: ME_USER, fromMe: false, id: 'R' },
		message: { reactionMessage: { key: { remoteJid: ME_USER, fromMe: true, id: 'T' }, text: 'x' } }
	}
	cleanMessage(received, ME_USER, '100000000001@lid')
	assert.equal(received.message.reactionMessage.key.fromMe, false, 'a reaction key is turned to our point of view')
	assert.equal(isRealMessage({ key: { remoteJid: ALICE, id: 'S' }, message: { protocolMessage: { type: 0 } } }), false)
	ok('normalizeMessageContent, extractMessageContent, getContentType, unwrapMessage, cleanMessage, isRealMessage')
}

// 9 flags and aliases
{
	assert.deepEqual([...MESSAGE_FLAGS], ['spoiler', 'groupStatus', 'isLottie', 'viewOnceV2', 'viewOnceV2Extension', 'interactiveAsTemplate'])
	assert.equal(hasMessageFlags({ text: 'x', spoiler: true }), true)
	assert.equal(hasMessageFlags({ text: 'x' }), false)
	const spoiler = applyMessageFlags({ extendedTextMessage: { text: 'x' } }, { spoiler: true })
	assert.equal(spoiler.spoilerMessage.message.extendedTextMessage.contextInfo.isSpoiler, true)
	const same = { conversation: 'x' }
	assert.equal(applyMessageFlags(same, {}), same, 'no flag: unchanged')
	throwsWith(() => applyMessageFlags({ extendedTextMessage: { text: 'x' } }, { viewOnceV2: true, viewOnceV2Extension: true }), 400, /only one of/)
	assert.deepEqual([...MESSAGE_ALIASES], ['keep', 'paymentInviteServiceType', 'invoiceNote', 'requestPaymentFrom'])
	assert.deepEqual(normalizeMessageAliases({ keep: { remoteJid: ALICE, id: 'K', fromMe: true }, type: 2 }), { keepInChat: { remoteJid: ALICE, id: 'K', fromMe: true }, undo: true })
	assert.deepEqual(normalizeMessageAliases({ text: 'untouched' }), { text: 'untouched' })
	assert.equal(MESSAGE_EDIT_WINDOW_SECONDS, 20 * 60)
	ok('MESSAGE_FLAGS, hasMessageFlags, applyMessageFlags, MESSAGE_ALIASES, normalizeMessageAliases, MESSAGE_EDIT_WINDOW_SECONDS')
}

// 10 keep in chat
{
	const target = { remoteJid: GROUP, id: 'KEEP-1', fromMe: true, participant: ME_USER }
	const keep = buildKeepInChatMessage(target, { timestampMs: 1_700_000_000_000 })
	assert.equal(keep.keepInChatMessage.keepType, KeepType.KEEP_FOR_ALL)
	const undo = buildKeepInChatMessage(target, { undo: true })
	assert.equal(undo.keepInChatMessage.keepType, KeepType.UNDO_KEEP_FOR_ALL)
	throwsWith(() => buildKeepInChatMessage({ id: 'no-jid' }), 400, /needs the key/)
	assert.deepEqual(parseKeepInChat(keep), { key: keep.keepInChatMessage.key, keepType: KeepType.KEEP_FOR_ALL, kept: true, timestampMs: 1_700_000_000_000 })
	assert.equal(parseKeepInChat({ conversation: 'x' }), undefined)
	const received = { key: { remoteJid: GROUP, id: 'K-MSG', participant: BOB, fromMe: false }, message: keep, messageTimestamp: 1_700_000_001 }
	const update = keepInChatUpdate(received)
	assert.equal(update.key.id, 'KEEP-1')
	assert.deepEqual([update.update.keepInChat.deviceJid, update.update.keepInChat.keepType], [BOB, KeepType.KEEP_FOR_ALL])
	assert.equal(keepInChatUpdate({ key: received.key, message: { conversation: 'x' } }), undefined)
	assert.equal(isKeptInChat({ keepInChat: { keepType: KeepType.KEEP_FOR_ALL } }), true)
	assert.equal(isKeptInChat({}), false)
	assert.equal(getKeepInChatEditAttribute(undo), '7', 'releasing a keep on your own message is a sender revoke')
	assert.equal(getKeepInChatEditAttribute(keep), undefined)
	ok('KeepType, buildKeepInChatMessage, parseKeepInChat, keepInChatUpdate, isKeptInChat, getKeepInChatEditAttribute')
}

// 11 receipts and reactions on a stored message
{
	const stored = {}
	updateMessageWithReceipt(stored, { userJid: ALICE, receiptTimestamp: 1 })
	updateMessageWithReceipt(stored, { userJid: ALICE, readTimestamp: 2 })
	updateMessageWithReceipt(stored, { userJid: BOB, receiptTimestamp: 3 })
	assert.deepEqual(stored.userReceipt, [{ userJid: ALICE, receiptTimestamp: 1, readTimestamp: 2 }, { userJid: BOB, receiptTimestamp: 3 }])
	updateMessageWithReaction(stored, { key: { remoteJid: GROUP, participant: ALICE, id: 'r1' }, text: 'x' })
	updateMessageWithReaction(stored, { key: { remoteJid: GROUP, participant: ALICE, id: 'r2' }, text: 'y' })
	updateMessageWithReaction(stored, { key: { remoteJid: GROUP, participant: BOB, id: 'r3' } })
	assert.deepEqual(stored.reactions.map((reaction) => [reaction.key.participant, reaction.text]), [[ALICE, 'y'], [BOB, '']], 'one reaction per sender; a removed reaction is empty text')
	ok('updateMessageWithReceipt and updateMessageWithReaction: one entry per user')
}

// 12 polls: decryptPollVote, updateMessageWithPollUpdate, getAggregateVotesInPollMessage
{
	const pollEncKey = randomBytes(32)
	const poll = { key: { remoteJid: GROUP, id: 'POLL-1', fromMe: true }, message: { pollCreationMessageV3: { name: 'Lunch?', options: [{ optionName: 'Tajine' }, { optionName: 'Couscous' }], selectableOptionsCount: 1 } } }
	const vote = (voter, options) => {
		const encIv = randomBytes(12)
		const plaintext = proto.Message.PollVoteMessage.encode({ selectedOptions: options.map(sha256) }).finish()
		const encPayload = messageSecretCrypto.encryptAddon(plaintext, pollEncKey, encIv, 'POLL-1', { originalSender: ME_USER, addonSender: voter }, 'Poll Vote')
		return decryptPollVote({ encPayload, encIv }, { pollCreatorJid: ME_USER, pollMsgId: 'POLL-1', pollEncKey, voterJid: voter })
	}
	const aliceVote = vote(ALICE, ['Tajine'])
	assert.equal(Buffer.from(aliceVote.selectedOptions[0]).toString('hex'), sha256('Tajine').toString('hex'))
	assert.throws(() => decryptPollVote({ encPayload: randomBytes(18), encIv: randomBytes(12) }, { pollCreatorJid: ME_USER, pollMsgId: 'POLL-1', pollEncKey, voterJid: ALICE }))
	updateMessageWithPollUpdate(poll, { pollUpdateMessageKey: { remoteJid: GROUP, participant: ALICE, id: 'v1' }, vote: aliceVote })
	updateMessageWithPollUpdate(poll, { pollUpdateMessageKey: { remoteJid: GROUP, participant: BOB, id: 'v2' }, vote: vote(BOB, ['Tajine']) })
	updateMessageWithPollUpdate(poll, { pollUpdateMessageKey: { remoteJid: GROUP, participant: BOB, id: 'v3' }, vote: vote(BOB, ['Couscous']) })
	updateMessageWithPollUpdate(poll, { pollUpdateMessageKey: { remoteJid: GROUP, fromMe: true, id: 'v4' }, vote: { selectedOptions: [new Uint8Array(sha256('Couscous'))] } })
	assert.equal(poll.pollUpdates.length, 3, 'a changed vote replaces the earlier one')
	assert.deepEqual(getAggregateVotesInPollMessage(poll, ME_USER), [
		{ name: 'Tajine', voters: [ALICE] },
		{ name: 'Couscous', voters: [BOB, ME_USER] }
	], 'a Uint8Array hash counts the same as a Buffer')
	updateMessageWithPollUpdate(poll, { pollUpdateMessageKey: { remoteJid: GROUP, participant: ALICE, id: 'v5' }, vote: { selectedOptions: [] } })
	assert.deepEqual(getAggregateVotesInPollMessage(poll, ME_USER)[0].voters, [], 'an empty vote withdraws')
	assert.deepEqual(getAggregateVotesInPollMessage({ message: poll.message, pollUpdates: [{ pollUpdateMessageKey: { remoteJid: ALICE }, vote: { selectedOptions: [sha256('Pizza')] } }] }).at(-1), { name: 'Unknown', voters: [ALICE] })
	ok('decryptPollVote, updateMessageWithPollUpdate, getAggregateVotesInPollMessage')
}

// 13 events: decryptEventResponse, updateMessageWithEventResponse, getAggregateResponsesInEventMessage
{
	const eventEncKey = randomBytes(32)
	const respond = (responder, response) => {
		const encIv = randomBytes(12)
		const plaintext = proto.Message.EventResponseMessage.encode({ response, timestampMs: 1_700_000_000_000 }).finish()
		const encPayload = messageSecretCrypto.encryptAddon(plaintext, eventEncKey, encIv, 'EVENT-1', { originalSender: ME_USER, addonSender: responder }, 'Event Response')
		return decryptEventResponse({ encPayload, encIv }, { eventCreatorJid: ME_USER, eventMsgId: 'EVENT-1', eventEncKey, responderJid: responder })
	}
	const GOING = proto.Message.EventResponseMessage.EventResponseType.GOING
	const MAYBE = proto.Message.EventResponseMessage.EventResponseType.MAYBE
	const aliceResponse = respond(ALICE, GOING)
	assert.equal(aliceResponse.response, GOING)
	const event = {}
	// the shape `messages.update` emits, the protobuf EventResponse shape, and a response name
	updateMessageWithEventResponse(event, { eventResponseMessageKey: { remoteJid: GROUP, participant: ALICE, id: 'e1' }, response: aliceResponse })
	updateMessageWithEventResponse(event, { eventResponseMessageKey: { remoteJid: GROUP, participant: BOB, id: 'e2' }, eventResponseMessage: respond(BOB, MAYBE) })
	updateMessageWithEventResponse(event, { eventResponseMessageKey: { remoteJid: GROUP, fromMe: true, id: 'e3' }, eventResponse: 'NOT_GOING' })
	updateMessageWithEventResponse(event, { eventResponseMessageKey: { remoteJid: GROUP, participant: ALICE, id: 'e4' }, response: respond(ALICE, GOING) })
	assert.equal(event.eventResponses.length, 3, 'one response per responder')
	assert.deepEqual(getAggregateResponsesInEventMessage(event, ME_USER), [
		{ response: 'GOING', responders: [ALICE] },
		{ response: 'NOT_GOING', responders: [ME_USER] },
		{ response: 'MAYBE', responders: [BOB] }
	])
	assert.deepEqual(getAggregateResponsesInEventMessage({}).map((entry) => entry.responders.length), [0, 0, 0])
	ok('decryptEventResponse, updateMessageWithEventResponse, getAggregateResponsesInEventMessage in every stored shape')
}

console.log('ALL PASS messaging-api')
