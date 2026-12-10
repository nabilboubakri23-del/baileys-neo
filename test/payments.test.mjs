// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Payments: the builders against the payloads toxic-baileys relays (test/fixtures/payments-toxic.json),
// the socket methods (secret, send step, events, defaults, results), and every validation error.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import {
	ISO_4217_CURRENCIES,
	PAYMENT_LIMITS,
	buildCancelPaymentRequestMessage,
	buildDeclinePaymentRequestMessage,
	buildRequestPaymentMessage,
	buildSendPaymentMessage,
	getCurrencyDecimals
} from '../src/Utils/index.js'
import { bindPaymentSuite, makePaymentSocket } from '../src/Socket/payments.js'
import { Rift } from '../src/Rift/index.js'
import { proto } from '../WAProto/index.js'

const ok = (label) => console.log(`ok ${label}`)
const toxic = JSON.parse(readFileSync(new URL('./fixtures/payments-toxic.json', import.meta.url), 'utf8'))
const plain = (value) => JSON.parse(JSON.stringify(value))
const PEER = '212611111111@s.whatsapp.net'
const FROM = '212600000000@s.whatsapp.net'
const ME = '212600000000:5@s.whatsapp.net'
const GROUP = '120363000000000001@g.us'
const EXP = new Date(toxic.expiryTimestamp * 1000)
const NOW = EXP.getTime() - 3 * 86400 * 1000
const KEY = { remoteJid: PEER, fromMe: false, id: '3EB0REQUEST' }
const MINE = { remoteJid: PEER, fromMe: true, id: '3EB0MINE' }
const toxicPayload = (name) => { const { secretBytes, ...payload } = toxic.payloads[name]; return payload }

// builders are compared with a fixed clock: the expiry is in the future relative to NOW
const realNow = Date.now
const withClock = (fn) => { Date.now = () => NOW; try { return fn() } finally { Date.now = realNow } }

// 1 the payloads match what toxic relays for the same request
{
	const cases = [
		['requestUSD', { amount1000: 10500, currency: 'usd', note: 'lunch', from: FROM, expiryTimestamp: EXP }],
		['requestJPY', { amount1000: 1500000, currency: 'JPY', from: FROM, expiryTimestamp: EXP }],
		['requestKWD', { amount1000: 1234, currency: 'KWD', from: FROM, expiry: EXP, background: { id: 'BG1', placeholderArgb: 4278190335 } }],
		['requestINR', { amount1000: 250000, currency: 'INR', note: 'rent share', from: FROM, expiryTimestamp: toxic.expiryTimestamp }]
	]
	for (const [name, options] of cases) {
		assert.deepEqual(plain(withClock(() => buildRequestPaymentMessage(options))), toxicPayload(name), `${name} matches toxic`)
	}
	assert.deepEqual(plain(buildSendPaymentMessage({ requestMessageKey: KEY, note: 'paid', transactionData: 'TXN-1' })), toxicPayload('send'))
	assert.deepEqual(plain(buildSendPaymentMessage({ requestMessageKey: KEY })), toxicPayload('sendBare'))
	assert.deepEqual(plain(buildDeclinePaymentRequestMessage(KEY)), toxicPayload('decline'))
	assert.deepEqual(plain(buildCancelPaymentRequestMessage(MINE)), toxicPayload('cancel'))
	for (const name of Object.keys(toxic.payloads)) assert.equal(toxic.payloads[name].secretBytes, 32, `toxic sends a 32-byte secret for ${name}`)
	ok('buildRequestPaymentMessage, buildSendPaymentMessage, buildDeclinePaymentRequestMessage, buildCancelPaymentRequestMessage match toxic')
}

// 2 the payloads are valid protobuf and survive encode / decode
{
	const content = withClock(() => buildRequestPaymentMessage({ amount1000: 10500, currency: 'USD', from: ME, note: 'x' }))
	const decoded = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(content)).finish())
	assert.equal(decoded.requestPaymentMessage.requestFrom, FROM, 'the device part of from is dropped')
	assert.equal(Number(decoded.requestPaymentMessage.amount1000), 10500)
	assert.equal(Number(decoded.requestPaymentMessage.amount.value), 1050)
	assert.equal(decoded.requestPaymentMessage.expiryTimestamp.toString(), String(Math.floor(NOW / 1000) + PAYMENT_LIMITS.defaultExpirySeconds), 'default expiry is 7 days')
	const declined = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(buildDeclinePaymentRequestMessage({ ...KEY, extra: 'dropped' }))).finish())
	assert.deepEqual(plain(declined.declinePaymentRequestMessage.key), KEY, 'only the key fields are kept')
	ok('payloads encode as proto.Message')
}

// 3 currencies: ISO 4217 minor units, not a short list
{
	assert.equal(getCurrencyDecimals('usd'), 2)
	assert.equal(getCurrencyDecimals('JPY'), 0)
	assert.equal(getCurrencyDecimals('KWD'), 3)
	assert.equal(getCurrencyDecimals('RWF'), 0, 'currencies toxic treats as two-decimal are right here')
	assert.ok(ISO_4217_CURRENCIES.includes('MAD') && ISO_4217_CURRENCIES.includes('INR') && ISO_4217_CURRENCIES.includes('BRL'))
	assert.ok(!ISO_4217_CURRENCIES.includes('XAU') && !ISO_4217_CURRENCIES.includes('XXX'), 'metals and test codes are not payable')
	assert.ok(Object.isFrozen(ISO_4217_CURRENCIES) && Object.isFrozen(PAYMENT_LIMITS))
	const rwf = withClock(() => buildRequestPaymentMessage({ amount1000: 5000000, currency: 'RWF', from: FROM }))
	assert.deepEqual(plain(rwf.requestPaymentMessage.amount), { value: 5000, offset: 0, currencyCode: 'RWF' })
	ok('getCurrencyDecimals, ISO_4217_CURRENCIES, PAYMENT_LIMITS')
}

// 4 the socket methods: secret, single send step, result, events, defaults
const makeHost = (overrides = {}) => {
	const sent = []
	const events = []
	const ev = new EventEmitter()
	for (const name of ['payment.requested', 'payment.sent', 'payment.declined', 'payment.cancelled', 'payment.invite']) ev.on(name, (payload) => events.push([name, payload]))
	let n = 0
	const host = {
		ev,
		authState: { creds: { me: { id: ME } } },
		sendPreparedMessage: async (jid, message) => {
			sent.push({ jid, message })
			return { key: { remoteJid: jid, fromMe: true, id: `OUT${++n}` }, message }
		},
		...overrides
	}
	return { host, sent, events, suite: bindPaymentSuite(host, { now: () => NOW }) }
}
{
	const { suite, sent, events } = makeHost()
	const request = await suite.requestPayment(PEER, { amount1000: 10500, currency: 'USD', note: 'lunch', expiryTimestamp: EXP })
	assert.deepEqual(request.key, { remoteJid: PEER, fromMe: true, id: 'OUT1' })
	assert.equal(request.message.key.id, 'OUT1')
	const { messageContextInfo, ...content } = sent[0].message
	assert.equal(messageContextInfo.messageSecret.length, 32, 'each payment carries a 32-byte message secret')
	assert.deepEqual(plain(content), toxicPayload('requestUSD'), 'requestPayment sends what toxic sends, from = signed-in user')
	assert.deepEqual(events[0], ['payment.requested', { jid: PEER, key: request.key, amount1000: 10500, currency: 'USD', from: FROM, expiryTimestamp: toxic.expiryTimestamp }])

	const paid = await suite.sendPayment(PEER, { requestMessageKey: KEY, note: 'paid', transactionData: 'TXN-1' })
	assert.deepEqual(plain(sent[1].message.sendPaymentMessage), toxicPayload('send').sendPaymentMessage)
	assert.deepEqual(events[1], ['payment.sent', { jid: PEER, key: paid.key, requestKey: KEY }])

	const declined = await suite.declinePaymentRequest(PEER, KEY)
	assert.deepEqual(plain(sent[2].message.declinePaymentRequestMessage), toxicPayload('decline').declinePaymentRequestMessage)
	assert.deepEqual(events[2], ['payment.declined', { jid: PEER, key: declined.key, requestKey: KEY }])

	const cancelled = await suite.cancelPaymentRequest(GROUP, MINE)
	assert.equal(sent[3].jid, GROUP, 'payments go to groups too')
	assert.deepEqual(plain(sent[3].message.cancelPaymentRequestMessage), toxicPayload('cancel').cancelPaymentRequestMessage)
	assert.deepEqual(events[3], ['payment.cancelled', { jid: GROUP, key: cancelled.key, requestKey: MINE }])

	const invite = await suite.sendPaymentInvite(PEER, { serviceType: 3, expiry: EXP })
	// Neo's existing invite builder also writes the default inviteType (0); toxic leaves it unset
	assert.deepEqual(plain(sent[4].message.paymentInviteMessage), { ...toxicPayload('invite').paymentInviteMessage, inviteType: 0 })
	assert.deepEqual(events[4], ['payment.invite', { jid: PEER, key: invite.key, serviceType: 3, expiryTimestamp: toxic.expiryTimestamp }])
	await suite.sendPaymentInvite(PEER, { service: 'fbpay', expiryTimestamp: EXP })
	assert.deepEqual(plain(sent[5].message.paymentInviteMessage), { ...toxicPayload('inviteFbpay').paymentInviteMessage, inviteType: 0 })
	await suite.sendPaymentInvite(PEER)
	assert.deepEqual(plain(sent[6].message.paymentInviteMessage), { serviceType: 3, inviteType: 0, expiryTimestamp: Math.floor(NOW / 1000) + PAYMENT_LIMITS.defaultExpirySeconds }, 'invite defaults: UPI, 7 days')
	assert.notDeepEqual(sent[0].message.messageContextInfo.messageSecret, sent[1].message.messageContextInfo.messageSecret, 'a fresh secret per message')
	assert.equal(suite.PAYMENT_LIMITS, PAYMENT_LIMITS)
	ok('requestPayment, sendPayment, declinePaymentRequest, cancelPaymentRequest, sendPaymentInvite and their events')
}

// 5 a bare relay socket, a throwing listener, and send failures as Rift errors
{
	const relayed = []
	const ev = new EventEmitter()
	ev.on('payment.declined', () => { throw new Error('listener bug') })
	const warnings = []
	const suite = bindPaymentSuite({ ev, relayMessage: async (jid, message) => { relayed.push(message); return 'RELAYED' } }, { logger: { warn: (...args) => warnings.push(args) } })
	const result = await suite.declinePaymentRequest(PEER, KEY)
	assert.deepEqual(result.key, { remoteJid: PEER, fromMe: true, id: 'RELAYED' })
	assert.equal(relayed.length, 1)
	assert.equal(warnings.length, 1, 'a throwing listener is logged, the payment still resolves')

	const failing = bindPaymentSuite({ sendPreparedMessage: async () => { throw new Error('socket closed') } })
	await assert.rejects(failing.cancelPaymentRequest(PEER, MINE), (error) => Rift.isRift(error, 'MESSAGE_REJECTED') && error.operation === 'cancelPaymentRequest' && error.jid === PEER && error.cause.message === 'socket closed')
	const closed = bindPaymentSuite({ sendPreparedMessage: async () => { throw new Rift('CONNECTION_CLOSED', 'closed') } })
	await assert.rejects(closed.sendPayment(PEER, { requestMessageKey: KEY }), (error) => Rift.isRift(error, 'CONNECTION_CLOSED'), 'a Rift from the send step keeps its code')
	const noFrom = bindPaymentSuite({ relayMessage: async () => 'X' })
	await assert.rejects(noFrom.requestPayment(PEER, { amount1000: 1000, currency: 'USD' }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'from', 'from is required when the socket has no signed-in user')
	assert.throws(() => bindPaymentSuite({}), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'bindPaymentSuite' && error.field === 'sock')
	assert.equal(typeof makePaymentSocket, 'function')
	ok('relay fallback, listener isolation, MESSAGE_REJECTED wrapping, makePaymentSocket')
}

// 6 every validation error names its code, operation and field, and nothing is sent
{
	const { suite, sent } = makeHost()
	const base = { amount1000: 10500, currency: 'USD', from: FROM }
	const far = Math.floor(NOW / 1000) + PAYMENT_LIMITS.maxExpirySeconds + 60
	const cases = [
		// builders
		[() => buildRequestPaymentMessage(), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'options'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: undefined }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: 10.5 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: 0 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: -10 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: '10500' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: 2 ** 60 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, amount1000: 10505 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ ...base, currency: 'JPY', amount1000: 1500 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount1000'],
		[() => buildRequestPaymentMessage({ amount: 10.5, currency: 'USD', from: FROM }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'amount'],
		[() => buildRequestPaymentMessage({ ...base, currency: undefined }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'currency'],
		[() => buildRequestPaymentMessage({ ...base, currency: 'US' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'currency'],
		[() => buildRequestPaymentMessage({ ...base, currency: 'ABC' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'currency'],
		[() => buildRequestPaymentMessage({ ...base, currency: 'XAU' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'currency'],
		[() => buildRequestPaymentMessage({ ...base, from: undefined }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'from'],
		[() => buildRequestPaymentMessage({ ...base, from: GROUP }), 'INVALID_JID', 'buildRequestPaymentMessage', 'from'],
		[() => buildRequestPaymentMessage({ ...base, from: 'nobody' }), 'INVALID_JID', 'buildRequestPaymentMessage', 'from'],
		[() => buildRequestPaymentMessage({ ...base, note: '' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'note'],
		[() => buildRequestPaymentMessage({ ...base, note: 42 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'note'],
		[() => buildRequestPaymentMessage({ ...base, note: 'x'.repeat(PAYMENT_LIMITS.noteMaxLength + 1) }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'note'],
		[() => buildRequestPaymentMessage({ ...base, expiry: -5 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiry'],
		[() => buildRequestPaymentMessage({ ...base, expiry: 'tomorrow' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiry'],
		[() => buildRequestPaymentMessage({ ...base, expiryTimestamp: 1.5 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiryTimestamp'],
		[() => buildRequestPaymentMessage({ ...base, expiryTimestamp: 1000 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiryTimestamp'],
		[() => buildRequestPaymentMessage({ ...base, expiryTimestamp: NOW + 86400000 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiryTimestamp'],
		[() => buildRequestPaymentMessage({ ...base, expiryTimestamp: far }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'expiryTimestamp'],
		[() => buildRequestPaymentMessage({ ...base, background: 'blue' }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'background'],
		[() => buildRequestPaymentMessage({ ...base, background: { id: '' } }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'background.id'],
		[() => buildRequestPaymentMessage({ ...base, background: { placeholderArgb: -1 } }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'background.placeholderArgb'],
		[() => buildRequestPaymentMessage({ ...base, background: { textArgb: 0x1ffffffff } }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'background.textArgb'],
		[() => buildRequestPaymentMessage({ ...base, background: { color: 1 } }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'background.color'],
		[() => buildRequestPaymentMessage({ ...base, amout1000: 1 }), 'INVALID_ARGUMENT', 'buildRequestPaymentMessage', 'options.amout1000'],
		[() => buildSendPaymentMessage(null), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'options'],
		[() => buildSendPaymentMessage({}), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'requestMessageKey'],
		[() => buildSendPaymentMessage({ requestMessageKey: { remoteJid: PEER } }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'requestMessageKey.id'],
		[() => buildSendPaymentMessage({ requestMessageKey: { id: 'x'.repeat(PAYMENT_LIMITS.keyIdMaxLength + 1) } }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'requestMessageKey.id'],
		[() => buildSendPaymentMessage({ requestMessageKey: { ...KEY, remoteJid: 'nope' } }), 'INVALID_JID', 'buildSendPaymentMessage', 'requestMessageKey.remoteJid'],
		[() => buildSendPaymentMessage({ requestMessageKey: { ...KEY, participant: 7 } }), 'INVALID_JID', 'buildSendPaymentMessage', 'requestMessageKey.participant'],
		[() => buildSendPaymentMessage({ requestMessageKey: { ...KEY, fromMe: 'no' } }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'requestMessageKey.fromMe'],
		[() => buildSendPaymentMessage({ requestMessageKey: MINE }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'requestMessageKey.fromMe'],
		[() => buildSendPaymentMessage({ requestMessageKey: KEY, transactionData: '' }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'transactionData'],
		[() => buildSendPaymentMessage({ requestMessageKey: KEY, transactionData: 'x'.repeat(PAYMENT_LIMITS.transactionDataMaxLength + 1) }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'transactionData'],
		[() => buildSendPaymentMessage({ requestMessageKey: KEY, note: ' ' }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'note'],
		[() => buildSendPaymentMessage({ requestMessageKey: KEY, amount: 5 }), 'INVALID_ARGUMENT', 'buildSendPaymentMessage', 'options.amount'],
		[() => buildDeclinePaymentRequestMessage(), 'INVALID_ARGUMENT', 'buildDeclinePaymentRequestMessage', 'key'],
		[() => buildDeclinePaymentRequestMessage(MINE), 'INVALID_ARGUMENT', 'buildDeclinePaymentRequestMessage', 'key.fromMe'],
		[() => buildCancelPaymentRequestMessage('3EB0'), 'INVALID_ARGUMENT', 'buildCancelPaymentRequestMessage', 'key'],
		[() => buildCancelPaymentRequestMessage(KEY), 'INVALID_ARGUMENT', 'buildCancelPaymentRequestMessage', 'key.fromMe'],
		[() => getCurrencyDecimals('EURO'), 'INVALID_ARGUMENT', 'getCurrencyDecimals', 'currency'],
		// socket methods: the chat, then each option, under the method's own name
		[() => suite.requestPayment(undefined, base), 'INVALID_JID', 'requestPayment', 'jid'],
		[() => suite.requestPayment('212611111111:3@s.whatsapp.net', base), 'INVALID_JID', 'requestPayment', 'jid'],
		[() => suite.requestPayment('120363000000000001@newsletter', base), 'INVALID_JID', 'requestPayment', 'jid'],
		[() => suite.requestPayment('status@broadcast', base), 'INVALID_JID', 'requestPayment', 'jid'],
		[() => suite.requestPayment('abc@s.whatsapp.net', base), 'INVALID_JID', 'requestPayment', 'jid'],
		[() => suite.requestPayment(PEER, { ...base, amount1000: 1.5 }), 'INVALID_ARGUMENT', 'requestPayment', 'amount1000'],
		[() => suite.requestPayment(PEER, { ...base, currency: 'zzz' }), 'INVALID_ARGUMENT', 'requestPayment', 'currency'],
		[() => suite.requestPayment(PEER, 'ten dollars'), 'INVALID_ARGUMENT', 'requestPayment', 'options'],
		[() => suite.sendPayment(GROUP + 'x', { requestMessageKey: KEY }), 'INVALID_JID', 'sendPayment', 'jid'],
		[() => suite.sendPayment(PEER, { requestMessageKey: {} }), 'INVALID_ARGUMENT', 'sendPayment', 'requestMessageKey.id'],
		[() => suite.declinePaymentRequest(PEER, undefined), 'INVALID_ARGUMENT', 'declinePaymentRequest', 'key'],
		[() => suite.cancelPaymentRequest(PEER, KEY), 'INVALID_ARGUMENT', 'cancelPaymentRequest', 'key.fromMe'],
		[() => suite.sendPaymentInvite('x@lid', {}), 'INVALID_JID', 'sendPaymentInvite', 'jid'],
		[() => suite.sendPaymentInvite(PEER, 'UPI'), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'options'],
		[() => suite.sendPaymentInvite(PEER, { service: 'PAYPAL' }), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'service'],
		[() => suite.sendPaymentInvite(PEER, { inviteType: 'FRIEND' }), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'inviteType'],
		[() => suite.sendPaymentInvite(PEER, { expiry: 0 }), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'expiry'],
		[() => suite.sendPaymentInvite(PEER, { expiryTimestamp: NOW }), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'expiryTimestamp'],
		[() => suite.sendPaymentInvite(PEER, { serviceTyp: 3 }), 'INVALID_ARGUMENT', 'sendPaymentInvite', 'options.serviceTyp']
	]
	for (const [run, code, operation, field] of cases) {
		await assert.rejects(async () => withClock(run), (error) => {
			assert.ok(error instanceof Rift, `${operation} ${field}: a Rift`)
			assert.deepEqual([error.code, error.operation, error.field], [code, operation, field], `${operation} ${field}`)
			assert.notEqual(error.field, error.operation)
			assert.ok(error.message.startsWith(`${operation}: `), `${operation} ${field}: message names the operation`)
			return true
		})
	}
	assert.equal(sent.length, 0, 'nothing is sent when validation fails')
	ok(`${cases.length} validation errors with code, operation and field`)
}

// 7 LID chats and LID requesters are accepted
{
	const { suite, sent } = makeHost({ authState: { creds: { me: { id: '99887766554433:7@lid' } } } })
	await suite.requestPayment('11223344556677@lid', { amount1000: 99000, currency: 'BRL' })
	assert.equal(sent[0].message.requestPaymentMessage.requestFrom, '99887766554433@lid')
	ok('LID chats and requesters')
}

console.log('ALL PASS payments')
