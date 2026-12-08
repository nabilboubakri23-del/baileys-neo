// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Message features: flags (spoiler, groupStatus, isLottie, viewOnceV2, interactiveAsTemplate),
// labels (ai, secureMetaServiceLabel) and native flow buttons with icons.
import assert from 'node:assert/strict'
import {
	applyMessageFlags,
	BIZ_BOT_SUPPORT_PAYLOAD,
	generateWAMessageContent,
	getMessageLabelNodes,
	normalizeMessageContent,
	proto,
	toNativeFlowButton,
	toNativeFlowButtons
} from '../src/index.js'

const ok = (name) => console.log('ok', name)
const roundTrip = (m) => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(m)).finish())

// spoiler
let m = await generateWAMessageContent({ text: 'secret', spoiler: true }, {})
assert.ok(m.spoilerMessage)
assert.equal(m.spoilerMessage.message.extendedTextMessage.contextInfo.isSpoiler, true)
assert.equal(normalizeMessageContent(roundTrip(m)).extendedTextMessage.text, 'secret')
ok('spoiler: contextInfo.isSpoiler + spoilerMessage, survives encode and unwraps')

// group status
m = await generateWAMessageContent({ text: 'hello group', groupStatus: true }, {})
assert.equal(m.groupStatusMessageV2.message.extendedTextMessage.contextInfo.isGroupStatus, true)
ok('groupStatus: contextInfo.isGroupStatus + groupStatusMessageV2')

// spoiler inside group status, context flags on the real content
m = applyMessageFlags({ extendedTextMessage: { text: 'x' } }, { spoiler: true, groupStatus: true })
const inner = m.groupStatusMessageV2.message.spoilerMessage.message.extendedTextMessage
assert.deepEqual({ ...inner.contextInfo }, { isSpoiler: true, isGroupStatus: true })
ok('spoiler + groupStatus: group status is the outer wrapper')

// flags reach the content inside an existing view once wrapper
m = applyMessageFlags({ viewOnceMessage: { message: { imageMessage: { mimetype: 'image/jpeg' } } } }, { spoiler: true })
assert.equal(m.spoilerMessage.message.viewOnceMessage.message.imageMessage.contextInfo.isSpoiler, true)
ok('context flags go through existing wrappers')

// lottie
m = applyMessageFlags({ stickerMessage: { mimetype: 'application/was' } }, { isLottie: true })
assert.equal(m.lottieStickerMessage.message.stickerMessage.isLottie, true)
assert.equal(normalizeMessageContent(roundTrip(m)).stickerMessage.isLottie, true)
assert.throws(() => applyMessageFlags({ imageMessage: {} }, { isLottie: true }), /only for stickers/)
ok('isLottie: lottieStickerMessage with isLottie, stickers only')

// view once V2
m = applyMessageFlags({ imageMessage: { mimetype: 'image/jpeg' }, messageContextInfo: { messageSecret: Buffer.alloc(32) } }, { viewOnceV2: true })
assert.equal(m.viewOnceMessageV2.message.imageMessage.viewOnce, true)
assert.ok(m.messageContextInfo && !m.viewOnceMessageV2.message.messageContextInfo)
m = applyMessageFlags({ videoMessage: {} }, { viewOnceV2Extension: true })
assert.equal(m.viewOnceMessageV2Extension.message.videoMessage.viewOnce, true)
assert.throws(() => applyMessageFlags({ imageMessage: {} }, { viewOnce: true, viewOnceV2: true }), /only one of/)
assert.throws(() => applyMessageFlags({ extendedTextMessage: { text: 'a' } }, { viewOnceV2: true }), /image, video and audio/)
ok('viewOnceV2 / viewOnceV2Extension: marked viewOnce, messageContextInfo kept outside, validated')

// interactive as template
m = applyMessageFlags({ interactiveMessage: { body: { text: 'menu' }, nativeFlowMessage: { buttons: [] } } }, { interactiveAsTemplate: true, templateId: 'menu-1' })
assert.equal(m.templateMessage.templateId, 'menu-1')
assert.equal(m.templateMessage.interactiveMessageTemplate.body.text, 'menu')
assert.equal(roundTrip(m).templateMessage.interactiveMessageTemplate.body.text, 'menu')
assert.ok(applyMessageFlags({ interactiveMessage: {} }, { interactiveAsTemplate: true }).templateMessage.templateId.length > 10)
assert.throws(() => applyMessageFlags({ extendedTextMessage: {} }, { interactiveAsTemplate: true }), /needs an interactive message/)
// interactive builders (interactiveButtons) wrap in viewOnceMessage: converted inside the wrapper
m = applyMessageFlags({ viewOnceMessage: { message: { messageContextInfo: { deviceListMetadataVersion: 2 }, interactiveMessage: { body: { text: 'menu' } } } } }, { interactiveAsTemplate: true, templateId: 'menu-2' })
assert.equal(m.viewOnceMessage.message.templateMessage.templateId, 'menu-2')
assert.equal(m.viewOnceMessage.message.templateMessage.interactiveMessageTemplate.body.text, 'menu')
assert.equal(m.viewOnceMessage.message.interactiveMessage, undefined)
assert.equal(m.viewOnceMessage.message.messageContextInfo.deviceListMetadataVersion, 2)
ok('interactiveAsTemplate: templateMessage.interactiveMessageTemplate with templateId')

// no flags: untouched
const plain = { conversation: 'hi' }
assert.equal(applyMessageFlags(plain, { text: 'hi' }), plain)
assert.throws(() => applyMessageFlags({ protocolMessage: {} }, { spoiler: true }), /cannot be combined/)
ok('no flags leaves the message as is; flags refuse protocol messages')

// labels
const msg = {}
let nodes = getMessageLabelNodes('212600000000@s.whatsapp.net', { ai: true }, msg)
assert.deepEqual(nodes, [{ tag: 'bot', attrs: { biz_bot: '1' } }])
assert.equal(JSON.parse(msg.messageContextInfo.supportPayload).is_ai_message, true)
assert.equal(msg.messageContextInfo.supportPayload, BIZ_BOT_SUPPORT_PAYLOAD)
assert.ok(getMessageLabelNodes('123@lid', { ai: true }, {}).length === 1)
assert.throws(() => getMessageLabelNodes('123@g.us', { ai: true }, {}), /only allowed in private chats/)
ok('ai: bot node + support payload, private chats (PN and LID) only')

nodes = getMessageLabelNodes('123@g.us', { secureMetaServiceLabel: true }, {})
assert.equal(nodes[0].tag, 'biz')
assert.equal(getMessageLabelNodes('123@g.us', { secureMetaServiceLabel: true }, {}, { hasBizNode: true }).length, 0)
assert.equal(getMessageLabelNodes('123@s.whatsapp.net', { text: 'x' }, {}).length, 0)
ok('secureMetaServiceLabel: biz node, never twice; nothing without labels')

// buttons with icons
const params = (b) => JSON.parse(b.buttonParamsJson)
let b = toNativeFlowButton({ text: 'Menu', id: '.menu', icon: 'document' })
assert.equal(b.name, 'quick_reply')
assert.deepEqual(params(b), { display_text: 'Menu', id: '.menu', icon: 'DOCUMENT' })
b = toNativeFlowButton({ text: 'Site', url: 'https://x.y', useWebview: true })
assert.deepEqual([b.name, params(b).webview_interaction, 'icon' in params(b)], ['cta_url', true, false])
assert.equal(toNativeFlowButton({ text: 'Code', copy: 'ABC' }).name, 'cta_copy')
assert.equal(toNativeFlowButton({ text: 'Call', call: '+212600000000' }).name, 'cta_call')
assert.equal(toNativeFlowButton({ text: 'Pick', sections: [{ title: 's', rows: [] }], icon: 'review' }).name, 'single_select')
const raw = { name: 'quick_reply', buttonParamsJson: '{"display_text":"A","id":"a"}' }
assert.equal(toNativeFlowButton(raw).buttonParamsJson, raw.buttonParamsJson)
assert.equal(params(toNativeFlowButton({ ...raw, icon: 'promotion' })).icon, 'PROMOTION')
assert.equal(params(toNativeFlowButton({ name: 'cta_copy', buttonParamsJson: { display_text: 'C', copy_code: '1' } })).copy_code, '1')
assert.throws(() => toNativeFlowButton({ id: 'x' }), /needs a text/)
assert.throws(() => toNativeFlowButton({ text: 'x' }), /needs a name, or one of/)
assert.equal(toNativeFlowButtons([raw, { text: 'B', id: 'b' }]).length, 2)
ok('buttons: shorthand + raw, icons upper-cased, raw params untouched without icon')

console.log('ALL PASS message-features')
