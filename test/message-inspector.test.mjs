// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Advanced Message Inspector: type and wrappers, sender LID/PN, context info, interactive,
// native flow, replies, AI unified responses, media metadata, protocol, formatting.
// Messages go through a protobuf encode/decode round trip, so they look like received ones.
import assert from 'node:assert/strict'
import {
	MESSAGE_WRAPPERS,
	decodeUnifiedResponse,
	formatInspection,
	generateTableContentV2,
	generateWAMessageContent,
	inspectMessage,
	proto,
	toNativeFlowButtons,
	unwrapMessage
} from '../src/index.js'

const ok = name => console.log('ok', name)
const received = message => proto.Message.decode(proto.Message.encode(proto.Message.fromObject(message)).finish())
const wa = (message, key = {}, extra = {}) => ({
	key: { remoteJid: '212600000001@s.whatsapp.net', fromMe: false, id: '3EB0C0FFEE1234567890AB', ...key },
	message: received(message),
	messageTimestamp: 1765100000,
	...extra
})

// 1. plain text, sender identity in a 1:1 chat with LID addressing
let report = inspectMessage(wa({ conversation: 'hello neo' }, {
	remoteJid: '123456789012345@lid', remoteJidAlt: '212600000001@s.whatsapp.net', addressingMode: 'lid'
}, { pushName: 'Nabil' }))
assert.equal(report.type, 'conversation')
assert.equal(report.category, 'text')
assert.equal(report.text, 'hello neo')
assert.equal(report.path, 'message.conversation')
assert.deepEqual(report.wrappers, [])
assert.equal(report.timestamp, 1765100000)
assert.equal(report.sender.chatType, 'user-lid')
assert.equal(report.sender.lid, '123456789012345@lid')
assert.equal(report.sender.pn, '212600000001@s.whatsapp.net')
assert.equal(report.sender.addressingMode, 'lid')
assert.equal(report.sender.pushName, 'Nabil')
assert.equal(report.sender.device, 'web')
ok('text message with LID/PN identity, device and push name')

// 2. group sender: participant and participantAlt, device id from the jid
report = inspectMessage(wa({ extendedTextMessage: { text: 'hi @all', contextInfo: { mentionedJid: ['212600000002@s.whatsapp.net'] } } }, {
	remoteJid: '120363000000000000@g.us', participant: '987654321098765:12@lid', participantAlt: '212600000003@s.whatsapp.net', addressingMode: 'lid', id: 'ABCDEF0123456789ABCDE'
}))
assert.equal(report.sender.chatType, 'group')
assert.equal(report.sender.sender, '987654321098765:12@lid')
assert.equal(report.sender.deviceId, 12)
assert.equal(report.sender.lid, '987654321098765:12@lid')
assert.equal(report.sender.pn, '212600000003@s.whatsapp.net')
assert.equal(report.sender.device, 'android')
assert.deepEqual(report.contextInfo.mentions, ['212600000002@s.whatsapp.net'])
ok('group sender with participant LID/PN and mentions')

// 3. nested wrappers: ephemeral > viewOnceV2 > image, with media metadata
report = inspectMessage(wa({
	ephemeralMessage: { message: { viewOnceMessageV2: { message: { imageMessage: {
		url: 'https://mmg.whatsapp.net/o1/v/t62/abc', directPath: '/o1/v/t62/abc', mimetype: 'image/jpeg',
		fileLength: 204800, width: 1280, height: 720, caption: 'look', viewOnce: true,
		jpegThumbnail: Buffer.from('thumb'), mediaKey: Buffer.alloc(32, 1), fileSha256: Buffer.alloc(32, 2), mediaKeyTimestamp: 1765000000,
		contextInfo: { expiration: 604800, isForwarded: true, forwardingScore: 3 }
	} } } } }
}))
assert.equal(report.type, 'imageMessage')
assert.equal(report.category, 'media')
assert.deepEqual(report.wrappers.map(w => w.name), ['ephemeralMessage', 'viewOnceMessageV2'])
assert.equal(report.path, 'message.ephemeralMessage.message.viewOnceMessageV2.message.imageMessage')
assert.equal(report.text, 'look')
assert.deepEqual(report.media, {
	type: 'image', mimetype: 'image/jpeg', fileLength: 204800, caption: 'look', width: 1280, height: 720, viewOnce: true,
	hasThumbnail: true, directPath: '/o1/v/t62/abc', host: 'mmg.whatsapp.net', mediaKeyTimestamp: 1765000000,
	fileSha256: Buffer.alloc(32, 2).toString('base64'), hasMediaKey: true
})
assert.equal(report.contextInfo.expiration, 604800)
assert.deepEqual(report.contextInfo.forwarded, { score: 3 })
assert.equal(unwrapMessage(received({ documentWithCaptionMessage: { message: { documentMessage: { fileName: 'a.pdf' } } } })).wrappers[0].name, 'documentWithCaptionMessage')
assert.ok(MESSAGE_WRAPPERS.includes('botForwardedMessage'))
ok('nested wrappers peeled with their path; media metadata (Long -> number, bytes -> base64)')

// 4. audio: voice note duration and waveform
report = inspectMessage(wa({ audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 12, waveform: Buffer.alloc(64, 5), fileLength: 9000 } }))
assert.deepEqual([report.media.type, report.media.ptt, report.media.seconds, report.media.hasWaveform], ['audio', true, 12, true])
ok('voice note: ptt, seconds, waveform')

// 5. interactive native flow built by the library's own button helper, quoted reply, ad reply
const buttons = toNativeFlowButtons([{ text: 'Menu', id: '.menu' }, { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: 'Site', url: 'https://example.com' }) }])
report = inspectMessage(wa({
	viewOnceMessage: { message: {
		messageContextInfo: { deviceListMetadataVersion: 2, messageSecret: Buffer.alloc(32, 9) },
		interactiveMessage: {
			header: { title: 'NEO-BOT', hasMediaAttachment: false },
			body: { text: 'Choose one' },
			footer: { text: 'Baileys-Neo' },
			nativeFlowMessage: { buttons, messageParamsJson: JSON.stringify({ bottom_sheet: { in_thread_buttons_limit: 2 } }), messageVersion: 1 },
			contextInfo: {
				stanzaId: 'QUOTED1', participant: '212600000009@s.whatsapp.net', quotedMessage: { conversation: 'menu?' },
				externalAdReply: { title: 'Ad', body: 'Body', sourceUrl: 'https://example.com', mediaType: 1, showAdAttribution: true, thumbnailUrl: 'https://example.com/t.jpg' }
			}
		}
	} }
}))
assert.equal(report.type, 'interactiveMessage')
assert.equal(report.category, 'interactive')
assert.deepEqual(report.interactive, { kind: 'native-flow', header: { title: 'NEO-BOT' }, body: 'Choose one', footer: 'Baileys-Neo' })
assert.equal(report.text, 'Choose one')
assert.equal(report.nativeFlow.version, 1)
assert.deepEqual(report.nativeFlow.messageParams, { bottom_sheet: { in_thread_buttons_limit: 2 } })
assert.equal(report.nativeFlow.buttons[0].name, 'quick_reply')
assert.equal(report.nativeFlow.buttons[0].params.id, '.menu')
assert.deepEqual(report.nativeFlow.buttons[1], { name: 'cta_url', params: { display_text: 'Site', url: 'https://example.com' } })
assert.deepEqual(report.contextInfo.quoted, { id: 'QUOTED1', participant: '212600000009@s.whatsapp.net', type: 'conversation' })
assert.equal(report.contextInfo.externalAdReply.title, 'Ad')
assert.equal(report.contextInfo.externalAdReply.mediaType, 'IMAGE')
assert.equal(report.contextInfo.externalAdReply.hasThumbnail, true)
assert.equal(report.messageContextInfo.hasMessageSecret, true)
assert.equal(report.messageContextInfo.deviceListMetadataVersion, 2)
ok('interactive native flow: header/body/footer, parsed button params, quote, ad reply, message secret')

// 6. carousel with native flow on every card; bad JSON is reported, not thrown
report = inspectMessage(wa({ interactiveMessage: { body: { text: 'Cards' }, carouselMessage: { cards: [
	{ header: { title: 'A', hasMediaAttachment: true, imageMessage: { mimetype: 'image/jpeg' } }, body: { text: 'one' }, nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: '{"id":"a"}' }] } },
	{ header: { title: 'B' }, body: { text: 'two' }, nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: '{broken' }] } }
] } } }))
assert.equal(report.interactive.kind, 'carousel')
assert.equal(report.interactive.cards.length, 2)
assert.equal(report.interactive.cards[0].header.mediaType, 'imageMessage')
assert.deepEqual(report.nativeFlow.cards[0].buttons[0].params, { id: 'a' })
assert.deepEqual(report.nativeFlow.cards[1].buttons[0].params, { invalidJson: '{broken' })
ok('carousel cards and per-card native flow; invalid JSON reported safely')

// 7. replies: native flow response, buttons, list, template
report = inspectMessage(wa({ interactiveResponseMessage: { body: { text: 'Menu' }, nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: '{"id":".menu"}', version: 3 }, contextInfo: { stanzaId: 'BOTMSG' } } }))
assert.equal(report.category, 'interactive-response')
assert.deepEqual(report.response, { kind: 'native-flow-response', body: 'Menu', name: 'quick_reply', version: 3, params: { id: '.menu' } })
assert.deepEqual(report.nativeFlow, report.response)
assert.equal(report.contextInfo.quoted.id, 'BOTMSG')
assert.deepEqual(inspectMessage(wa({ buttonsResponseMessage: { selectedButtonId: 'b1', selectedDisplayText: 'Yes' } })).response, { kind: 'buttons-response', selectedId: 'b1', selectedText: 'Yes' })
assert.deepEqual(inspectMessage(wa({ listResponseMessage: { title: 'Row', singleSelectReply: { selectedRowId: 'r1' } } })).response, { kind: 'list-response', selectedId: 'r1', title: 'Row' })
assert.equal(inspectMessage(wa({ templateButtonReplyMessage: { selectedId: 't1', selectedDisplayText: 'Go', selectedIndex: 1 } })).response.selectedId, 't1')
ok('replies: native flow, buttons, list and template responses')

// 8. legacy buttons and list payloads
report = inspectMessage(wa({ buttonsMessage: { contentText: 'Pick', footerText: 'f', headerType: 1, buttons: [{ buttonId: 'x', buttonText: { displayText: 'X' }, type: 1 }] } }))
assert.deepEqual(report.interactive, { kind: 'buttons', header: 'EMPTY', body: 'Pick', footer: 'f', buttons: [{ id: 'x', text: 'X', type: 'RESPONSE' }] })
report = inspectMessage(wa({ listMessage: { title: 'Menu', description: 'Choose', buttonText: 'Open', listType: 1, sections: [{ title: 'S', rows: [{ rowId: 'r1', title: 'One' }] }] } }))
assert.deepEqual(report.interactive.sections, [{ title: 'S', rows: [{ id: 'r1', title: 'One' }] }])
assert.equal(report.interactive.listType, 'SINGLE_SELECT')
ok('legacy buttons and list payloads with enum names')

// 9. AI unified response generated by the library itself
const table = generateTableContentV2(['Scores', 'Name|Score', 'NEO|10'], null, { title: 'Scores', footer: 'by NEO' })
report = inspectMessage(wa(table.message))
assert.equal(report.type, 'richResponseMessage')
assert.equal(report.category, 'ai-rich')
assert.deepEqual(report.wrappers.map(w => w.name), ['botForwardedMessage'])
assert.equal(report.unifiedResponse.messageType, 1)
assert.equal(report.unifiedResponse.unified.sectionCount, 3)
const primitives = report.unifiedResponse.unified.sections.map(s => s.primitives[0].type)
assert.deepEqual(primitives, ['GenAIMarkdownTextUXPrimitive', 'GenATableUXPrimitive', 'GenAIMarkdownTextUXPrimitive'])
assert.equal(report.unifiedResponse.unified.sections[0].primitives[0].text, 'Scores')
assert.equal(report.unifiedResponse.unified.sections[1].primitives[0].rows, 2)
assert.ok(report.unifiedResponse.unified.responseId)
assert.equal(report.contextInfo.aiBot.botJid, '259786046210223@bot')
assert.equal(report.contextInfo.forwarded.score, 2)
assert.deepEqual(decodeUnifiedResponse('not-base64-json'), { decodeError: decodeUnifiedResponse('not-base64-json').decodeError })
ok('AI unified response decoded: sections, primitive types, table rows, bot info')

// 10. protocol: edit with the new content inspected, and revoke
report = inspectMessage(wa({ protocolMessage: { type: 14, key: { id: 'OLD1', remoteJid: '212600000001@s.whatsapp.net' }, editedMessage: { extendedTextMessage: { text: 'fixed typo' } } } }))
assert.equal(report.category, 'protocol')
assert.deepEqual(report.protocol, { type: 'MESSAGE_EDIT', targetId: 'OLD1', targetChat: '212600000001@s.whatsapp.net', edited: { type: 'extendedTextMessage', category: 'text', text: 'fixed typo' } })
assert.equal(inspectMessage(wa({ protocolMessage: { type: 0, key: { id: 'GONE' } } })).protocol.type, 'REVOKE')
ok('protocol messages: edit (with nested content) and revoke')

// 11. messages from the library's generator, bare content, raw dump, formatting
const generated = await generateWAMessageContent({ text: 'secret', spoiler: true }, {})
report = inspectMessage(generated)
assert.equal(report.sender, undefined, 'bare content has no sender')
assert.ok(report.type)
report = inspectMessage(wa({ conversation: 'raw please', messageContextInfo: { messageSecret: Buffer.alloc(32) } }), { raw: true })
assert.deepEqual(report.raw, { conversation: 'raw please', messageContextInfo: { messageSecret: '<32 bytes>' } })
assert.doesNotThrow(() => JSON.stringify(inspectMessage(wa(table.message), { raw: true })))
const unknown = inspectMessage({ key: { remoteJid: 'x@s.whatsapp.net', id: '1' }, message: {} })
assert.equal(unknown.category, 'unknown')
assert.throws(() => inspectMessage(null), /expects a message object/)

const text = formatInspection(inspectMessage(wa({
	ephemeralMessage: { message: { interactiveMessage: { body: { text: 'Choose' }, nativeFlowMessage: { buttons } } } }
}, { remoteJid: '123456789012345@lid', remoteJidAlt: '212600000001@s.whatsapp.net' })))
assert.match(text, /^Message Inspector\nType: interactiveMessage \(interactive\)/)
assert.match(text, /Wrappers: ephemeralMessage/)
assert.match(text, /\[Sender\][\s\S]*lid: 123456789012345@lid[\s\S]*pn: 212600000001@s\.whatsapp\.net/)
assert.match(text, /\[Native Flow\][\s\S]*name: quick_reply[\s\S]*id: \.menu/)
assert.doesNotMatch(text, /[*_`#]{2}/, 'plain text, no markdown')
assert.throws(() => formatInspection(undefined), /expects a report/)
ok('generator output, bare content, JSON-safe raw dump, readable plain-text format')

// 12. versioned content keys (pollCreationMessageV3 from the library's own poll builder)
report = inspectMessage(wa(await generateWAMessageContent({ poll: { name: 'Lunch?', values: ['Tacos', 'Sushi'], selectableCount: 1 } }, {})))
assert.equal(report.type, 'pollCreationMessageV3')
assert.equal(report.category, 'poll')
assert.equal(report.text, 'Lunch?')
ok('versioned content keys such as pollCreationMessageV3 are detected')

console.log('ALL PASS message-inspector')
