// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Every way the library sends a message, by entry point: core `sendMessage` content, the Neo
// handlers inside `sendMessage`, `sendAdvancedMessage` specs, the AI rich helpers, the fluent
// builders and status mentions. test/message-pipeline.test.mjs runs each one through the real
// send pipeline (Signal encryption included), lets a peer decrypt what went out, and compares the
// shape of every delivered message with test/protocol/send-paths.json.
import { readFileSync } from 'node:fs'
import { AIRich, Button, ButtonV2, Carousel } from '../../src/index.js'
import { CHANNEL, GROUP, OTHER, PEER } from '../helpers/peer.mjs'

const jpeg = readFileSync(new URL('../live/fixtures/card.jpg', import.meta.url))
const pdf = Buffer.from('%PDF-1.4\n%send path fixture\n')
const webp = Buffer.from('52494646240000005745425056503820180000003001009d012a0100010002003425a400037000fefb940000', 'hex')
const ogg = Buffer.from('OggS fixture')
const target = { remoteJid: PEER, fromMe: true, id: '3EB0SENDPATH0001' }
const vcard = 'BEGIN:VCARD\nVERSION:3.0\nFN:NABIL\nTEL;type=CELL;waid=212600000000:+212600000000\nEND:VCARD'

/** name -> { via, to, send(sock) } */
export const SEND_PATHS = {
	// core content through sendMessage
	'sendMessage text': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'Baileys-Neo send path' }) },
	'sendMessage text (group)': { via: 'sendMessage', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { text: 'group send path' }) },
	'sendMessage text (channel)': { via: 'sendMessage', to: CHANNEL, send: (sock) => sock.sendMessage(CHANNEL, { text: 'channel send path' }) },
	'sendMessage mentions': { via: 'sendMessage', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { text: '@212611111111 hi', mentions: [PEER] }) },
	'sendMessage mentionAll': { via: 'sendMessage', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { text: 'everyone', mentionAll: true }) },
	'sendMessage image': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { image: jpeg, caption: 'image' }) },
	'sendMessage image viewOnce': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { image: jpeg, viewOnce: true }) },
	'sendMessage document': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { document: pdf, mimetype: 'application/pdf', fileName: 'fixture.pdf' }) },
	'sendMessage sticker': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { sticker: webp }) },
	'sendMessage audio': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', seconds: 1 }) },
	'sendMessage voice note': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 1, waveform: new Uint8Array(64) }) },
	'sendMessage location': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { location: { degreesLatitude: 34.0209, degreesLongitude: -6.8416, name: 'Rabat' } }) },
	'sendMessage contact': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { contacts: { displayName: 'NABIL', contacts: [{ vcard }] } }) },
	'sendMessage contacts': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { contacts: { displayName: 'Two', contacts: [{ vcard }, { vcard }] } }) },
	'sendMessage reaction': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { react: { text: '✅', key: target } }) },
	'sendMessage edit': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'edited', edit: target }) },
	'sendMessage delete': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { delete: target }) },
	'sendMessage pin': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { pin: target, type: 1, time: 86400 }) },
	'sendMessage poll': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { poll: { name: 'Poll', values: ['A', 'B'], selectableCount: 1 } }) },
	'sendMessage event': { via: 'sendMessage', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { event: { name: 'Meetup', description: 'Neo', startDate: new Date(1_900_000_000_000), endDate: new Date(1_900_003_600_000) } }) },
	'sendMessage forward': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { forward: { key: target, message: { conversation: 'forwarded' } } }) },
	'sendMessage ephemeral': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'ephemeral', ephemeral: true }) },
	'sendMessage disappearing (chat)': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { disappearingMessagesInChat: 86400 }) },
	'sendMessage keepInChat': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { keepInChat: target }) },
	'sendMessage sharePhoneNumber': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { sharePhoneNumber: true }) },
	'sendMessage requestPhoneNumber': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { requestPhoneNumber: true }) },
	'sendMessage paymentInvite': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { paymentInvite: { service: 'UPI', expiry: 3600 } }) },
	'sendMessage invoice': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { invoice: { note: 'Order 1', token: 'INV-1', attachment: pdf, attachmentType: 'pdf', mimetype: 'application/pdf' } }) },
	'sendMessage flowReply': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { flowReply: { id: '.menu', text: 'Menu' } }) },
	'sendMessage buttonReply': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { buttonReply: { displayText: 'Yes', id: '.yes', index: 0 }, type: 'template' }) },
	'sendMessage listReply': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { listReply: { title: 'Row', singleSelectReply: { selectedRowId: '.row' } } }) },
	'sendMessage flag spoiler': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'hidden', spoiler: true }) },
	'sendMessage flag viewOnceV2': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { image: jpeg, viewOnceV2: true }) },
	'sendMessage flag ai': { via: 'sendMessage', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'from AI', ai: true }) },
	// Neo handlers inside sendMessage
	'sendMessage interactiveButtons': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { text: 'Choose', footer: 'Neo', interactiveButtons: [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }] }) },
	'sendMessage interactiveMessage': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { interactiveMessage: { title: 'Body', footer: 'Neo', buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Ok', id: '.ok' }) }] } }) },
	'sendMessage carousel': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { interactiveMessage: { body: { text: 'Cards' }, carouselMessage: { cards: [{ header: { title: 'Card', hasMediaAttachment: true, imageMessage: jpeg }, body: { text: 'One' }, nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Pick', id: '.pick' }) }] } }] } } }) },
	'sendMessage requestPaymentMessage': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { requestPaymentMessage: { amount: 50000, currency: 'USD', from: PEER, note: 'Pay me', expiry: 0 } }) },
	'sendMessage album': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { album: [{ image: jpeg, caption: 'one' }, { image: jpeg, caption: 'two' }] }) },
	'sendMessage eventMessage': { via: 'neo', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { eventMessage: { name: 'Neo event', description: 'Details', startTime: 1_900_000_000, endTime: 1_900_003_600 } }) },
	'sendMessage pollResultMessage': { via: 'neo', to: PEER, send: (sock) => sock.sendMessage(PEER, { pollResultMessage: { name: 'Result', pollVotes: [{ optionName: 'A', optionVoteCount: 3 }, { optionName: 'B', optionVoteCount: 1 }] } }) },
	'sendMessage groupStatusMessage': { via: 'neo', to: GROUP, send: (sock) => sock.sendMessage(GROUP, { groupStatusMessage: { text: 'group story' } }) },
	// sendAdvancedMessage specs
	'compat text': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'text', text: 'compat text' }) },
	'compat image': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'image', media: jpeg, caption: 'compat image' }) },
	'compat document': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'document', media: pdf, mimetype: 'application/pdf', fileName: 'fixture.pdf' }) },
	'compat interactive': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'interactive', title: 'NEO', body: 'Choose', footer: 'Neo', buttons: [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }] }) },
	'compat list': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'list', body: 'Pick', buttonText: 'Open', sections: [{ title: 'S', rows: [{ id: '.a', title: 'A' }] }] }) },
	'compat poll': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'poll', name: 'Poll', options: ['A', 'B'] }) },
	'compat location': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'location', latitude: 34.0209, longitude: -6.8416, name: 'Rabat' }) },
	'compat contact': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'contact', name: 'NABIL', phone: '212600000000' }) },
	'compat reaction': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'reaction', key: target, emoji: '✅' }) },
	'compat table': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'table', title: 'Plans', headers: ['Plan', 'Price'], rows: [['Pro', '9']] }) },
	'compat code': { via: 'compat', to: PEER, send: (sock) => sock.sendAdvancedMessage(PEER, { type: 'code', code: 'const a = 1', language: 'javascript' }) },
	// AI rich helpers
	'sendTable': { via: 'rich', to: PEER, send: (sock) => sock.sendTable(PEER, 'Plans', ['Plan', 'Price'], [['Pro', '9']]) },
	'sendList': { via: 'rich', to: PEER, send: (sock) => sock.sendList(PEER, 'Steps', ['One', 'Two']) },
	'sendCodeBlock': { via: 'rich', to: PEER, send: (sock) => sock.sendCodeBlock(PEER, 'const a = 1') },
	'sendLink': { via: 'rich', to: PEER, send: (sock) => sock.sendLink(PEER, 'Read the docs', [{ title: 'Docs', url: 'https://example.com' }]) },
	'sendRichMessage': { via: 'rich', to: PEER, send: (sock) => sock.sendRichMessage(PEER, [{ messageType: 2, messageText: 'Rich text' }]) },
	// fluent builders
	'Button': { via: 'builder', to: PEER, send: (sock) => new Button(sock).setBody('Choose').setFooter('Neo').addReply('Menu', '.menu').addUrl('Site', 'https://example.com').send(PEER) },
	'Button list': { via: 'builder', to: PEER, send: (sock) => new Button(sock).setBody('Pick').addSelection('Open').makeSection('Section').makeRow('', 'Row', 'Desc', '.row').send(PEER) },
	'ButtonV2': { via: 'builder', to: PEER, send: (sock) => new ButtonV2(sock).setBody('Pick one').setFooter('Neo').addButton('Yes', 'yes').addButton('No', 'no').send(PEER) },
	'Carousel': { via: 'builder', to: PEER, send: async (sock) => new Carousel(sock).setBody('Cards').addCard(await new Button(sock).setBody('Card').setImage(jpeg).addReply('Pick', '.pick').toCard()).send(PEER) },
	'AIRich': { via: 'builder', to: PEER, send: (sock) => new AIRich(sock).setTitle('Answer').addText('Hello [world](https://example.com)').addCode('let a = 1').addTable([['Plan', 'Price'], ['Pro', '9']]).send(PEER) },
	// status
	'sendStatusMentions': { via: 'status', to: 'status@broadcast', send: (sock) => sock.sendStatusMentions({ text: 'status', font: 2, backgroundColor: '#FF128C7E' }, [PEER, OTHER]) }
}
