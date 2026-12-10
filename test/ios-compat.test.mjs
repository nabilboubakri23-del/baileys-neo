// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// iOS interactive compatibility: the platform detection, the text formatter and sendInteractive,
// which sends native flow buttons or a readable text menu depending on the paired device.
import assert from 'node:assert/strict'
import { createE2EServer, PEER } from './helpers/peer.mjs'
import {
	IOS_PLATFORMS,
	formatInteractiveAsText,
	getPairedPlatform,
	isIOSDevice
} from '../src/Socket/ios-compat.js'

const ok = (label) => console.log(`ok ${label}`)
const BUTTONS = [
	{ text: 'Site', buttonParamsJson: JSON.stringify({ display_text: 'Open site', url: 'https://example.com' }) },
	{ text: 'Code', buttonParamsJson: JSON.stringify({ display_text: 'Copy code', copy_code: 'NEO-1' }) },
	{ text: 'Call', buttonParamsJson: JSON.stringify({ display_text: 'Call us', phone_number: '+212600000000' }) },
	{ text: 'Plain', id: '.plain' }
]

/** Neo wraps interactive content in viewOnceMessage; unwrap it for assertions. */
const interactiveOf = (message) => {
	const inner = message.viewOnceMessage?.message ?? message.viewOnceMessageV2?.message ?? message
	return inner.interactiveMessage
}

// 1 the platform rules
{
	assert.deepEqual([...IOS_PLATFORMS], ['ios', 'smbi', 'iphone', 'ipad'])
	assert.equal(getPairedPlatform({ platform: ' IOS ' }), 'ios')
	assert.equal(getPairedPlatform({}), '')
	assert.equal(getPairedPlatform(undefined), '')
	assert.equal(getPairedPlatform({ platform: 7 }), '')
	assert.equal(isIOSDevice({ platform: 'ios' }), true)
	assert.equal(isIOSDevice({ platform: 'smbi' }), true)
	assert.equal(isIOSDevice({ platform: 'iPhone 15' }), true)
	assert.equal(isIOSDevice({ platform: 'android' }), false)
	assert.equal(isIOSDevice({}), false)
	ok('IOS_PLATFORMS, getPairedPlatform, isIOSDevice')
}

// 2 the text formatter lists every action
{
	const text = formatInteractiveAsText({ title: 'Menu', text: 'Choose one', footer: 'Neo', buttons: BUTTONS })
	const lines = text.split('\n')
	assert.equal(lines[0], 'Menu')
	assert.equal(lines[1], 'Choose one')
	assert.ok(lines.includes('— options —'))
	assert.ok(text.includes('1. Open site → https://example.com'))
	assert.ok(text.includes('2. Copy code → copy: NEO-1'))
	assert.ok(text.includes('3. Call us → call: +212600000000'))
	assert.ok(text.includes('4. Plain [.plain]'))
	assert.equal(lines.at(-1), 'Neo')

	assert.equal(formatInteractiveAsText({ body: 'Only body' }), 'Only body')
	assert.equal(formatInteractiveAsText({}), '')
	assert.equal(formatInteractiveAsText({ text: 'Hi', interactiveButtons: [{ text: 'A' }] }).includes('1. A'), true)
	const broken = formatInteractiveAsText({ text: 'Hi', buttons: [{ text: 'B', buttonParamsJson: 'not json' }] })
	assert.ok(broken.includes('1. B'), 'an unparseable buttonParamsJson falls back to the label')
	ok('formatInteractiveAsText: title, body, url, copy, phone, id, footer, broken params')
}

// 3 a non-iOS socket sends native flow buttons
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const before = e2e.sent.length
	const result = await sock.sendInteractive(PEER, 'Choose one', { buttons: BUTTONS, footer: 'Neo' })
	assert.equal(result.mode, 'interactive')
	assert.equal(result.iosFallback, false)
	assert.equal(result.platform, null)
	const [delivered] = await e2e.delivered(before)
	const interactive = interactiveOf(delivered.message)
	assert.ok(interactive, 'an interactiveMessage is on the wire')
	assert.equal(interactive.body.text, 'Choose one')
	assert.equal(interactive.footer.text, 'Neo')
	assert.equal(interactive.nativeFlowMessage.buttons.length, 4)
	assert.ok(interactive.nativeFlowMessage.buttons[0].name, 'the first button keeps its native flow name')
	await e2e.close()
	ok('sendInteractive on a non-iOS device: an interactiveMessage with native flow buttons')
}

// 4 an iOS device gets the text menu
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	sock.authState.creds.platform = 'ios'
	assert.equal(sock.isIOSDevice(), true)
	assert.equal(sock.getPairedPlatform(), 'ios')
	const before = e2e.sent.length
	const result = await sock.sendInteractive(PEER, { title: 'Menu', text: 'Choose one', buttons: BUTTONS })
	assert.equal(result.mode, 'text')
	assert.equal(result.iosFallback, true)
	assert.equal(result.platform, 'ios')
	const [delivered] = await e2e.delivered(before)
	const text = delivered.message.conversation ?? delivered.message.extendedTextMessage?.text ?? ''
	assert.ok(text.includes('Choose one'), text)
	assert.ok(text.includes('Open site'), 'the options are listed')
	assert.ok(!interactiveOf(delivered.message), 'no interactive payload is sent to iOS')
	await e2e.close()
	ok('sendInteractive on iOS: a text menu with every option')
}

// 5 the modes override the device
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	sock.authState.creds.platform = 'ios'
	const before = e2e.sent.length
	const forced = await sock.sendInteractive(PEER, 'Choose one', { mode: 'forceInteractive', buttons: BUTTONS })
	assert.equal(forced.mode, 'interactive')
	assert.equal(forced.iosFallback, false)
	assert.equal(forced.platform, 'ios')
	const [delivered] = await e2e.delivered(before)
	assert.ok(interactiveOf(delivered.message), 'forceInteractive sends buttons even on iOS')

	const beforeText = e2e.sent.length
	const text = await sock.sendInteractive(PEER, 'Choose one', { mode: 'forceText', buttons: BUTTONS })
	assert.equal(text.mode, 'text')
	assert.equal(text.iosFallback, false, 'a forced text send is not a fallback')
	const [plain] = await e2e.delivered(beforeText)
	assert.ok(!interactiveOf(plain.message))

	await assert.rejects(() => sock.sendInteractive(PEER, 'x', { mode: 'other' }), (error) => error.statusCode === 400 && error.field === 'mode')
	await assert.rejects(() => sock.sendInteractive('nope', 'x'), (error) => error.statusCode === 400 && error.field === 'jid')
	await assert.rejects(() => sock.sendInteractive(PEER, 42), (error) => error.statusCode === 400 && error.field === 'contentOrText')
	await e2e.close()
	ok('sendInteractive: forceInteractive, forceText and the validation')
}

// 6 the button helper and the aliases
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const before = e2e.sent.length
	const result = await sock.sendInteractiveButtons(PEER, { text: 'Pick', buttons: BUTTONS })
	assert.equal(result.mode, 'interactive')
	const [delivered] = await e2e.delivered(before)
	assert.equal(interactiveOf(delivered.message).nativeFlowMessage.buttons.length, 4)
	await assert.rejects(() => sock.sendInteractiveButtons(PEER, 'text'), (error) => error.statusCode === 400 && error.field === 'content')

	const beforeAlias = e2e.sent.length
	await sock.inappsignup(PEER, 'Sign up', { buttonName: 'inapp_signup' })
	const [alias] = await e2e.delivered(beforeAlias)
	const buttons = interactiveOf(alias.message).nativeFlowMessage.buttons
	assert.equal(buttons.length, 1)
	assert.equal(buttons[0].name, 'inapp_signup')
	assert.ok(buttons[0].buttonParamsJson.includes('Sign up'))
	assert.equal(typeof sock.inapp_signup, 'function')
	await e2e.close()
	ok('sendInteractiveButtons, inappsignup, inapp_signup')
}

console.log('ALL PASS ios-compat (platform, text menu, modes, aliases)')
