// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Chat wallpaper + themes: the stanzas these calls send, the events they emit, the colour
// conversion and the validation every call performs.
import assert from 'node:assert/strict'
import { proto } from '#vendor/protococktail'
import { createE2EServer, GROUP, PEER } from './helpers/peer.mjs'
import { CHAT_THEMES, CHAT_THEME_SET, toArgb } from '../src/Socket/chat-theme.js'

const ok = (label) => console.log(`ok ${label}`)
const THEME_TYPE = proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING
const settingOf = (message) => message.protocolMessage?.chatThemeSetting

// 1 the presets and the colour conversion
{
    assert.equal(CHAT_THEMES.length, 9)
    assert.ok(CHAT_THEMES.includes('Emerald@Minimal'))
    assert.ok(CHAT_THEME_SET.has('WhatsApp-Green@Minimal'))
    assert.equal(CHAT_THEME_SET.size, CHAT_THEMES.length)

    assert.equal(toArgb('#FF0000'), 0xffff0000, '#RRGGBB gains full opacity')
    assert.equal(toArgb('#fff'), 0xffffffff, '#RGB expands')
    assert.equal(toArgb('#80FF0000'), 0x80ff0000, '#AARRGGBB is kept as written')
    assert.equal(toArgb(0x12345678), 0x12345678, 'a number passes through')
    assert.equal(toArgb(-1), 0xffffffff, 'a negative number becomes unsigned')
    assert.equal(toArgb(undefined), undefined)
    assert.equal(toArgb(null), undefined)
    assert.equal(toArgb('nope'), undefined)
    assert.equal(toArgb('#GGGGGG'), undefined)
    ok('CHAT_THEMES, CHAT_THEME_SET and toArgb')
}

// 2 setChatTheme relays a CHAT_THEME_SETTING protocol message and emits chat-theme.update
{
    const e2e = createE2EServer()
    const sock = e2e.sock
    const events = []
    sock.ev.on('chat-theme.update', (payload) => events.push(payload))

    const before = e2e.sent.length
    const id = await sock.setChatTheme(GROUP, 'Emerald@Minimal')
    const [delivered] = await e2e.delivered(before)
    const setting = settingOf(delivered.message)
    assert.equal(delivered.message.protocolMessage.type, THEME_TYPE, 'the stanza is a chat theme setting')
    assert.equal(setting.colorSchemeId, 'Emerald@Minimal')
    assert.ok(setting.settingTimestampMs > 0, 'the setting carries a timestamp')
    assert.ok(id, 'the call returns the message id')
    assert.equal(events.length, 1)
    assert.deepEqual(
        { jid: events[0].jid, kind: events[0].kind, theme: events[0].theme },
        { jid: GROUP, kind: 'preset', theme: 'Emerald@Minimal' }
    )

    // a full setting object passes straight through
    const beforeObject = e2e.sent.length
    await sock.setChatTheme(GROUP, { colorSchemeId: 'Pink@Minimal', settingTimestampMs: 42 })
    const [objectDelivered] = await e2e.delivered(beforeObject)
    assert.equal(Number(settingOf(objectDelivered.message).settingTimestampMs), 42)

    await assert.rejects(() => sock.setChatTheme('not-a-jid', 'Emerald@Minimal'), (error) => error.code === 'INVALID_JID')
    await assert.rejects(() => sock.setChatTheme(GROUP, ''), (error) => error.code === 'INVALID_ARGUMENT')
    await assert.rejects(() => sock.setChatTheme(GROUP, 42), (error) => error.code === 'INVALID_ARGUMENT')
    await assert.rejects(
        () => sock.setChatTheme(GROUP, 'Unknown@Minimal', { strictPresets: true }),
        (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'theme',
        'a preset outside the list is refused when strictPresets is set'
    )
    // without strictPresets an unknown id is still relayed (WhatsApp adds presets over time)
    const beforeLoose = e2e.sent.length
    await sock.setChatTheme(GROUP, 'Future@Minimal')
    const [loose] = await e2e.delivered(beforeLoose)
    assert.equal(settingOf(loose.message).colorSchemeId, 'Future@Minimal')
    await e2e.close()
    ok('setChatTheme: stanza, event, validation, strictPresets')
}

// 3 setChatThemeColor sends a solid background and fills the missing side
{
    const e2e = createE2EServer()
    const sock = e2e.sock
    const events = []
    sock.ev.on('chat-theme.update', (payload) => events.push(payload))

    const before = e2e.sent.length
    await sock.setChatThemeColor(GROUP, { colorLight: '#FF69B4' })
    const [delivered] = await e2e.delivered(before)
    const { solidColor } = settingOf(delivered.message)
    assert.equal(solidColor.backgroundLightArgb, 0xffff69b4)
    assert.equal(solidColor.backgroundDarkArgb, 0xffff69b4, 'one colour fills both sides')
    assert.equal(solidColor.isDoodleEnabled, false)
    assert.equal(events.at(-1).kind, 'solid')

    const beforeBoth = e2e.sent.length
    await sock.setChatThemeColor(PEER, { backgroundLightArgb: 1, backgroundDarkArgb: 2, isDoodleEnabled: true })
    const [both] = await e2e.delivered(beforeBoth)
    const bothSetting = settingOf(both.message).solidColor
    assert.deepEqual(
        { light: bothSetting.backgroundLightArgb, dark: bothSetting.backgroundDarkArgb, doodle: bothSetting.isDoodleEnabled },
        { light: 1, dark: 2, doodle: true }
    )

    await assert.rejects(() => sock.setChatThemeColor(GROUP, {}), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'colorOptions')
    await assert.rejects(() => sock.setChatThemeColor('nope', { colorLight: '#fff' }), (error) => error.code === 'INVALID_JID')
    await e2e.close()
    ok('setChatThemeColor: solid colour, both sides, validation')
}

// 4 clearChatTheme restores the default
{
    const e2e = createE2EServer()
    const sock = e2e.sock
    const events = []
    sock.ev.on('chat-theme.update', (payload) => events.push(payload))

    const before = e2e.sent.length
    await sock.clearChatTheme(GROUP)
    const [delivered] = await e2e.delivered(before)
    assert.equal(settingOf(delivered.message).clearTheme, true)
    assert.equal(events.at(-1).kind, 'clear')
    await assert.rejects(() => sock.clearChatTheme(''), (error) => error.code === 'INVALID_JID')
    await e2e.close()
    ok('clearChatTheme: clearTheme flag, event, validation')
}

// 5 setChatWallpaper uploads a picture, or reuses pre-uploaded media
{
    const e2e = createE2EServer()
    const sock = e2e.sock
    const events = []
    sock.ev.on('chat-theme.update', (payload) => events.push(payload))

    const before = e2e.sent.length
    const uploadsBefore = e2e.uploads.length
    await sock.setChatWallpaper(GROUP, Buffer.from('not-really-a-png'), { dimLevel: 5 })
    const [delivered] = await e2e.delivered(before)
    const { customImage } = settingOf(delivered.message)
    assert.ok(customImage.directPath, 'the upload returned a directPath')
    assert.ok(Buffer.isBuffer(customImage.mediaKey) && customImage.mediaKey.length === 32, 'a 32 byte media key')
    assert.equal(customImage.dimLevel, 1, 'dimLevel is clamped to 1')
    assert.equal(e2e.uploads.length, uploadsBefore + 1, 'exactly one upload')
    assert.equal(events.at(-1).kind, 'wallpaper')

    // pre-uploaded media is relayed without a second upload
    const preuploaded = {
        directPath: '/v/t62/pre',
        mediaKey: Buffer.alloc(32, 7),
        fileEncSha256: Buffer.alloc(32, 8),
        fileSha256: Buffer.alloc(32, 9),
        dimLevel: 0.25
    }
    const beforePre = e2e.sent.length
    const uploadsPre = e2e.uploads.length
    await sock.setChatWallpaper(PEER, preuploaded)
    const [pre] = await e2e.delivered(beforePre)
    const preImage = settingOf(pre.message).customImage
    assert.equal(preImage.directPath, '/v/t62/pre')
    assert.equal(preImage.dimLevel, 0.25, 'the media keeps its own dim level')
    assert.equal(e2e.uploads.length, uploadsPre, 'nothing is uploaded again')

    await assert.rejects(() => sock.setChatWallpaper(GROUP, null), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'image')
    await assert.rejects(() => sock.setChatWallpaper(GROUP, 12), (error) => error.code === 'INVALID_ARGUMENT')
    await assert.rejects(() => sock.setChatWallpaper('nope', Buffer.from('x')), (error) => error.code === 'INVALID_JID')
    await e2e.close()
    ok('setChatWallpaper: upload, pre-uploaded media, dimLevel, validation')
}

// 6 applyChatThemeBatch reports one result per chat
{
    const e2e = createE2EServer()
    const sock = e2e.sock
    const results = await sock.applyChatThemeBatch([GROUP, 'not-a-jid'], { kind: 'preset', theme: 'Red@Minimal', options: { delayMs: 0 } })
    assert.equal(results.length, 2)
    assert.equal(results[0].ok, true)
    assert.equal(results[0].jid, GROUP)
    assert.ok(results[0].id)
    assert.equal(results[1].ok, false, 'a bad jid fails on its own')
    assert.equal(results[1].error.code, 'INVALID_JID')

    const cleared = await sock.applyChatThemeBatch([GROUP], { kind: 'clear', options: { delayMs: 0 } })
    assert.equal(cleared[0].ok, true)

    await assert.rejects(() => sock.applyChatThemeBatch([], { kind: 'clear' }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'jids')
    await assert.rejects(() => sock.applyChatThemeBatch([GROUP], {}), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'spec.kind')
    const unknown = await sock.applyChatThemeBatch([GROUP], { kind: 'nope' })
    assert.equal(unknown[0].ok, false, 'an unknown kind fails that chat instead of throwing')
    assert.equal(unknown[0].error.code, 'INVALID_ARGUMENT')
    await e2e.close()
    ok('applyChatThemeBatch: per-chat results, validation')
}

// 7 the preset list is re-exported on the socket
{
    const e2e = createE2EServer()
    assert.deepEqual([...e2e.sock.CHAT_THEMES], [...CHAT_THEMES])
    await e2e.close()
    ok('socket.CHAT_THEMES matches the module export')
}

console.log('ALL PASS chat-theme')
