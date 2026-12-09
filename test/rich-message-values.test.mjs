// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Regression coverage for the actual rich-message payload values, not shape-only snapshots.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AIRich, Button, ButtonV2, Carousel } from '../src/index.js'
import { generateLinkContent, generateLinkContentV2, generateTableContent, generateTableContentV2 } from '../src/Utils/rich-messages.js'
import { createE2EServer, PEER } from './helpers/peer.mjs'

const e2e = createE2EServer()
const { sock } = e2e
const jpeg = readFileSync(new URL('./live/fixtures/card.jpg', import.meta.url))
const quoted = {
	key: { id: 'Q0001', remoteJid: PEER, participant: PEER },
	message: { conversation: 'quoted source' }
}

const unwrapInteractive = (message) => message.viewOnceMessage?.message?.interactiveMessage || message.interactiveMessage
const rich = (message) => message.botForwardedMessage.message.richResponseMessage

// 1 actual sendMessage payload values and quote retention
{
	let from = e2e.sent.length
	await sock.sendMessage(PEER, {
		text: 'Choose',
		footer: 'Neo',
		interactiveButtons: [{ text: 'Menu', id: '.menu' }]
	}, { quoted })
	const [delivered] = await e2e.delivered(from)
	const interactive = unwrapInteractive(delivered.message)
	assert.ok(delivered.message.viewOnceMessage, 'interactiveButtons stays inside viewOnceMessage')
	assert.equal(interactive.body.text, 'Choose')
	assert.equal(interactive.footer.text, 'Neo')
	assert.equal(interactive.nativeFlowMessage.buttons[0].name, 'quick_reply')
	assert.equal(interactive.nativeFlowMessage.buttons[0].buttonParamsJson, JSON.stringify({ display_text: 'Menu', id: '.menu' }))
	assert.equal(interactive.contextInfo.stanzaId, 'Q0001', 'interactiveButtons keeps quoted stanzaId')
	assert.equal(interactive.contextInfo.quotedMessage.conversation, 'quoted source', 'interactiveButtons keeps quoted message')
}

{
	const from = e2e.sent.length
	await sock.sendMessage(PEER, {
		productMessage: {
			title: 'Neo product',
			description: 'Product description',
			thumbnail: jpeg,
			productId: 'PRODUCT1',
			retailerId: 'RETAILER1',
			url: 'https://example.com/product',
			buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Buy', id: '.buy' }) }]
		}
	}, { quoted })
	const [delivered] = await e2e.delivered(from)
	const product = delivered.message.viewOnceMessage.message.interactiveMessage
	assert.equal(product.contextInfo.stanzaId, 'Q0001', 'product keeps quoted stanzaId')
	assert.equal(product.contextInfo.quotedMessage.conversation, 'quoted source', 'product keeps quoted message')
	assert.equal(product.nativeFlowMessage.buttons[0].buttonParamsJson, JSON.stringify({ display_text: 'Buy', id: '.buy' }))
	assert.equal(Boolean(delivered.message.viewOnceMessage), true, 'product uses the shared viewOnce entry point')
}

{
	let from = e2e.sent.length
	await sock.sendMessage(PEER, {
		interactiveMessage: {
			body: { text: 'Raw body' },
			header: { title: 'Raw title', subtitle: 'Raw subtitle', hasMediaAttachment: false },
			footer: { text: 'Raw footer' },
			buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'OK', id: '.ok' }) }]
		}
	}, { quoted })
	const [delivered] = await e2e.delivered(from)
	const interactive = unwrapInteractive(delivered.message)
	assert.equal(Boolean(delivered.message.viewOnceMessage), false, 'raw interactiveMessage keeps its current non-viewOnce form')
	assert.equal(interactive.header.title, 'Raw title')
	assert.equal(interactive.header.subtitle, 'Raw subtitle')
	assert.equal(interactive.nativeFlowMessage.buttons[0].buttonParamsJson, JSON.stringify({ display_text: 'OK', id: '.ok' }))
	assert.equal(interactive.contextInfo.stanzaId, 'Q0001', 'raw interactiveMessage keeps quoted stanzaId')
	assert.equal(interactive.contextInfo.quotedMessage.conversation, 'quoted source', 'raw interactiveMessage keeps quoted message')
}

{
	let from = e2e.sent.length
	await sock.sendMessage(PEER, {
		interactiveMessage: {
			body: { text: 'Cards' },
			carouselMessage: {
				cards: [{
					header: { title: 'Card', subtitle: 'Card subtitle', hasMediaAttachment: false },
					body: { text: 'One' },
					nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Pick', id: '.pick' }) }] }
				}]
			}
		}
	}, { quoted })
	const [delivered] = await e2e.delivered(from)
	const interactive = unwrapInteractive(delivered.message)
	assert.ok(delivered.message.viewOnceMessage, 'carousel stays inside viewOnceMessage')
	assert.equal(interactive.carouselMessage.cards[0].header.subtitle, 'Card subtitle', 'sendMessage carousel preserves card subtitle')
	assert.equal(interactive.contextInfo.stanzaId, 'Q0001', 'carousel keeps quoted stanzaId')
	assert.equal(interactive.contextInfo.quotedMessage.conversation, 'quoted source', 'carousel keeps quoted message')
}

// 2 direct AIRich generators: values are intentionally asserted explicitly.
{
	const v1 = generateTableContent('Plans', ['Plan', 'Price'], [['Pro', '9']], quoted).message
	const v1Context = rich(v1).contextInfo
	assert.equal(v1Context.forwardedAiBotMessageInfo.botJid, '867051314767696@bot')
	assert.equal(v1Context.forwardingScore, 1)
	assert.equal(v1Context.stanzaId, 'Q0001')
	assert.equal(v1Context.quotedMessage.conversation, 'quoted source')

	const v2 = generateTableContentV2(['Plans', 'Plan|Price', 'Pro|9'], quoted).message
	const v2Context = rich(v2).contextInfo
	assert.equal(v2Context.forwardedAiBotMessageInfo.botJid, '259786046210223@bot')
	assert.equal(v2Context.forwardingScore, 2)
	assert.equal(v2Context.stanzaId, 'Q0001')
	assert.equal(v2Context.quotedMessage.conversation, 'quoted source')

	const linkV1 = generateLinkContent('Read', [{ url: 'https://example.com', displayName: 'Docs' }], quoted).message
	const linkV1Context = rich(linkV1).contextInfo
	assert.equal(linkV1Context.forwardedAiBotMessageInfo.botJid, '867051314767696@bot')
	assert.equal(linkV1Context.forwardingScore, 1)
	assert.equal(linkV1Context.stanzaId, 'Q0001')
	assert.equal(linkV1Context.quotedMessage.conversation, 'quoted source')

	const linkV2 = generateLinkContentV2('Read', [{ url: 'https://example.com', displayName: 'Docs' }], quoted).message
	const linkV2Context = rich(linkV2).contextInfo
	assert.equal(linkV2Context.isForwarded, true)
	assert.equal(linkV2Context.forwardOrigin, 4)
	assert.equal(linkV2Context.stanzaId, 'Q0001')
	assert.equal(linkV2Context.quotedMessage.conversation, 'quoted source')
	assert.equal(linkV2Context.forwardedAiBotMessageInfo.botJid, '259786046210223@bot')
	assert.equal(linkV2Context.forwardingScore, 2)
}

// 3 Carousel builder keeps the same card values as the sendMessage path.
{
	const bare = { waUploadToServer: sock.waUploadToServer, relayMessage: async () => {} }
	const card = await new Button(bare)
		.setTitle('Builder card')
		.setSubtitle('Builder subtitle')
		.setBody('Builder body')
		.setImage(jpeg)
		.addReply('Pick', '.pick')
		.toCard()
	const built = new Carousel(bare)
		.setBody('Builder carousel')
		.addCard(card)
		.build(PEER)
	const carousel = built.message.interactiveMessage.carouselMessage
	assert.equal(carousel.cards[0].header.subtitle, 'Builder subtitle', 'Carousel builder preserves card subtitle')
	assert.equal(carousel.cards[0].header.title, 'Builder card')
	assert.equal(carousel.cards[0].body.text, 'Builder body')
}

// 4 AIRich builder quoted values are explicit and must not silently disappear.
{
	const built = new AIRich({ sendPreparedMessage: async () => ({ key: { id: 'BUILDER' } }) })
		.setTitle('Answer')
		.addText('Hello')
		.build({ quoted })
	const context = rich(built).contextInfo
	assert.equal(context.stanzaId, 'Q0001')
	assert.equal(context.quotedMessage.conversation, 'quoted source')
	assert.equal(context.forwardedAiBotMessageInfo.botJid, '0@bot')
	assert.equal(context.forwardingScore, 1)
}

{
	const button = new Button({ waUploadToServer: sock.waUploadToServer, relayMessage: async () => {} })
		.setBody('Button quote')
		.addReply('Open', '.open')
	const built = await button.build(PEER, { quoted })
	assert.equal(built.message.interactiveMessage.contextInfo.stanzaId, 'Q0001', 'Button keeps quoted stanzaId')
	assert.equal(built.message.interactiveMessage.contextInfo.quotedMessage.conversation, 'quoted source', 'Button keeps quoted message')

	const buttonV2 = await new ButtonV2({ relayMessage: async () => {} })
		.setBody('Button V2 quote')
		.addButton('Open', '.open')
		.build(PEER, { quoted })
	assert.equal(buttonV2.message.buttonsMessage.contextInfo.stanzaId, 'Q0001', 'ButtonV2 keeps quoted stanzaId')
	assert.equal(buttonV2.message.buttonsMessage.contextInfo.quotedMessage.conversation, 'quoted source', 'ButtonV2 keeps quoted message')
	assert.equal(buttonV2.message.buttonsMessage.viewOnce, true, 'ButtonV2 keeps its explicit viewOnce behavior')
}

await e2e.close()
console.log('ALL PASS rich-message-values')
