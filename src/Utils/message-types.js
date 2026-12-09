// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo message type registry.
 *
 * One table of every message the library sends, in the order `sendMessage` checks them: the Neo
 * handlers first, then the core content builder. Each entry names the content key that selects
 * it, the WhatsApp message it becomes and the other entry points that reach it. The registry
 * describes the existing pipeline; it does not build messages itself.
 *
 *   detectMessageTypes({ text: 'hi' })                  -> ['text']
 *   detectMessageTypes({ text: 'hi', poll: { ... } })   -> ['text', 'poll'] (the first is sent)
 *
 * docs/MESSAGES.md is generated from this table (`node scripts/generate-message-docs.mjs`).
 */

const freeze = (entries) => Object.freeze(entries.map((entry) => Object.freeze({ also: [], ...entry })))

/** Content that selects what `sendMessage` sends; one per message, first match wins. */
export const MESSAGE_TYPES = freeze([
	// Neo handlers (Socket/message-builders.js), checked before the core builder
	{ type: 'requestPayment', key: 'requestPaymentMessage', rich: 'Rich.requestPayment', group: 'neo', builds: 'requestPaymentMessage', also: ['requestPaymentFrom alias'] },
	{ type: 'productCard', key: 'productMessage', rich: 'Rich.productCard', group: 'neo', builds: 'interactiveMessage.header.productMessage' },
	{ type: 'nativeFlowButtons', key: 'interactiveButtons', rich: 'Rich.buttons, Rich.list', group: 'neo', builds: 'interactiveMessage.nativeFlowMessage', also: ['sendAdvancedMessage interactive / list', 'Button builder'] },
	{ type: 'carousel', key: 'interactiveMessage.carouselMessage', rich: 'Rich.carousel', group: 'neo', builds: 'interactiveMessage.carouselMessage', also: ['sendAdvancedMessage carousel', 'Carousel builder'] },
	{ type: 'interactive', key: 'interactiveMessage', rich: 'Rich.interactive', group: 'neo', builds: 'interactiveMessage' },
	{ type: 'albumArray', key: 'album[]', rich: 'Rich.album', group: 'neo', builds: 'albumMessage + one message per item', also: ['sendAdvancedMessage album'] },
	{ type: 'eventMessage', key: 'eventMessage', rich: 'Rich.eventMessage', group: 'neo', builds: 'eventMessage (view once)' },
	{ type: 'pollResult', key: 'pollResultMessage', rich: 'Rich.pollResult', group: 'neo', builds: 'pollResultSnapshotMessage' },
	{ type: 'groupStory', key: 'groupStatusMessage', rich: 'Rich.groupStory', group: 'neo', builds: 'groupStatusMessageV2' },
	{ type: 'aiRich', key: 'aiRich', rich: 'Rich.ai.*', group: 'neo', builds: 'botForwardedMessage (AI rich response)', also: ['sendAdvancedMessage table / code', 'AI rich helpers'] },
	// core builder (Utils/messages.js generateWAMessageContent)
	{ type: 'text', key: 'text', rich: 'Rich.text', group: 'content', builds: 'extendedTextMessage', also: ['sendAdvancedMessage text'] },
	{ type: 'contacts', key: 'contacts', rich: 'Rich.contact', group: 'content', builds: 'contactMessage / contactsArrayMessage', also: ['sendAdvancedMessage contact'] },
	{ type: 'location', key: 'location', rich: 'Rich.location', group: 'content', builds: 'locationMessage', also: ['sendAdvancedMessage location'] },
	{ type: 'reaction', key: 'react', rich: 'Rich.reaction', group: 'content', builds: 'reactionMessage', also: ['sendAdvancedMessage reaction'] },
	{ type: 'delete', key: 'delete', rich: 'Rich.delete', group: 'content', builds: 'protocolMessage REVOKE' },
	{ type: 'forward', key: 'forward', rich: 'Rich.forward', group: 'content', builds: 'the forwarded message' },
	{ type: 'disappearingMessages', key: 'disappearingMessagesInChat', rich: 'Rich.disappearing', group: 'content', builds: 'protocolMessage EPHEMERAL_SETTING (groups: a group setting)' },
	{ type: 'groupInvite', key: 'groupInvite', rich: 'Rich.groupInvite', group: 'content', builds: 'groupInviteMessage' },
	{ type: 'keepInChat', key: 'keepInChat', rich: 'Rich.keepInChat', group: 'content', builds: 'keepInChatMessage', also: ['keep alias'] },
	{ type: 'paymentInvite', key: 'paymentInvite', rich: 'Rich.paymentInvite', group: 'content', builds: 'paymentInviteMessage', also: ['paymentInviteServiceType alias'] },
	{ type: 'invoice', key: 'invoice', rich: 'Rich.invoice', group: 'content', builds: 'invoiceMessage', also: ['invoiceNote alias'] },
	{ type: 'flowReply', key: 'flowReply', rich: 'Rich.flowReply', group: 'reply', builds: 'interactiveResponseMessage / buttonsResponseMessage / listResponseMessage' },
	{ type: 'pin', key: 'pin', rich: 'Rich.pin', group: 'content', builds: 'pinInChatMessage' },
	{ type: 'buttonReply', key: 'buttonReply', rich: 'Rich.buttonReply', group: 'reply', builds: 'buttonsResponseMessage / templateButtonReplyMessage' },
	{ type: 'ptv', key: 'ptv', rich: 'Rich.ptv', group: 'content', builds: 'ptvMessage' },
	{ type: 'product', key: 'product', rich: 'Rich.product', group: 'content', builds: 'productMessage' },
	{ type: 'listReply', key: 'listReply', rich: 'Rich.listReply', group: 'reply', builds: 'listResponseMessage' },
	{ type: 'event', key: 'event', rich: 'Rich.event', group: 'content', builds: 'eventMessage' },
	{ type: 'poll', key: 'poll', rich: 'Rich.poll', group: 'content', builds: 'pollCreationMessage (V1 to V3)', also: ['sendAdvancedMessage poll'] },
	{ type: 'stickerPack', key: 'stickerPack', rich: 'Rich.stickerPack', group: 'content', builds: 'stickerPackMessage' },
	{ type: 'album', key: 'album', rich: 'Rich.albumParent', group: 'content', builds: 'albumMessage' },
	{ type: 'sharePhoneNumber', key: 'sharePhoneNumber', rich: 'Rich.sharePhoneNumber', group: 'content', builds: 'protocolMessage SHARE_PHONE_NUMBER' },
	{ type: 'requestPhoneNumber', key: 'requestPhoneNumber', rich: 'Rich.requestPhoneNumber', group: 'content', builds: 'requestPhoneNumberMessage' },
	{ type: 'limitSharing', key: 'limitSharing', rich: 'Rich.limitSharing', group: 'content', builds: 'protocolMessage LIMIT_SHARING' },
	{ type: 'image', key: 'image', rich: 'Rich.image', group: 'media', builds: 'imageMessage', also: ['sendAdvancedMessage image'] },
	{ type: 'video', key: 'video', rich: 'Rich.video', group: 'media', builds: 'videoMessage', also: ['sendAdvancedMessage video'] },
	{ type: 'audio', key: 'audio', rich: 'Rich.audio, Rich.voice', group: 'media', builds: 'audioMessage (ptt: voice note)', also: ['sendAdvancedMessage audio / voice'] },
	{ type: 'document', key: 'document', rich: 'Rich.document', group: 'media', builds: 'documentMessage', also: ['sendAdvancedMessage document'] },
	{ type: 'sticker', key: 'sticker', rich: 'Rich.sticker', group: 'media', builds: 'stickerMessage', also: ['sendAdvancedMessage sticker'] }
])

/** Fields that change how any of the types above is sent, rather than selecting a type. */
export const MESSAGE_MODIFIERS = freeze([
	{ type: 'viewOnce', key: 'viewOnce', builds: 'viewOnceMessage wrapper' },
	{ type: 'ephemeral', key: 'ephemeral', builds: 'ephemeralMessage wrapper' },
	{ type: 'mentions', key: 'mentions', builds: 'contextInfo.mentionedJid' },
	{ type: 'mentionAll', key: 'mentionAll', builds: 'contextInfo.nonJidMentions' },
	{ type: 'edit', key: 'edit', builds: 'protocolMessage MESSAGE_EDIT' },
	{ type: 'contextInfo', key: 'contextInfo', builds: 'contextInfo of the message' },
	{ type: 'albumParentKey', key: 'albumParentKey', builds: 'messageContextInfo.messageAssociation' },
	{ type: 'association', key: 'association', builds: 'messageContextInfo.messageAssociation (HD, dual upload, media poll)' },
	{ type: 'flags', key: 'spoiler | groupStatus | isLottie | viewOnceV2 | viewOnceV2Extension | interactiveAsTemplate', builds: 'wrappers and contextInfo flags (Utils/message-flags.js)' },
	{ type: 'labels', key: 'ai | secureMetaServiceLabel', builds: 'stanza nodes (Utils/message-labels.js)' }
])

/** Other entry points; each relays through `sendPreparedMessage`, the step `sendMessage` uses. */
export const MESSAGE_ENTRY_POINTS = freeze([
	{ type: 'sendAdvancedMessage', key: 'spec.type', builds: 'sendMessage content, or an AI rich response' },
	{ type: 'AI rich helpers', key: 'sendTable, sendTableV2, sendList, sendCodeBlock(V2), sendLink(V2), sendLatex, sendLatexImage, sendLatexInlineImage, sendRichMessage, sendUnifiedResponse', builds: 'botForwardedMessage (AI rich response)' },
	{ type: 'builders', key: 'Button, ButtonV2, Carousel, AIRich', builds: 'interactiveMessage, buttonsMessage, carousel, AI rich response' },
	{ type: 'status', key: 'sendMessage([jids], content), sendStatusMentions', builds: 'status@broadcast message + statusMentionMessage per chat' },
	{ type: 'sendPreparedMessage', key: 'a proto message or a WAMessage', builds: 'relayed as given' }
])

const hasValue = (value) => value !== undefined && value !== null

/** The registry types a content object names, in the order sendMessage checks them. */
export const detectMessageTypes = (content) => {
	if (!content || typeof content !== 'object') return []
	const found = []
	for (const entry of MESSAGE_TYPES) {
		if (entry.type === 'albumArray') {
			if (Array.isArray(content.album) || Array.isArray(content.albumMessage)) found.push(entry.type)
		} else if (entry.type === 'carousel') {
			if (hasValue(content.interactiveMessage?.carouselMessage)) found.push(entry.type)
		} else if (entry.type === 'interactive') {
			if (hasValue(content.interactiveMessage) && !hasValue(content.interactiveMessage.carouselMessage)) found.push(entry.type)
		} else if (entry.type === 'album') {
			if (hasValue(content.album) && !Array.isArray(content.album)) found.push(entry.type)
		} else if (entry.type === 'ptv') {
			if (content.ptv === true && hasValue(content.video)) found.push(entry.type)
		} else if (entry.type === 'video') {
			if (hasValue(content.video) && content.ptv !== true) found.push(entry.type)
		} else if (hasValue(content[entry.key])) {
			found.push(entry.type)
		}
	}
	return found
}

/** The registry entry for a type name. */
export const getMessageTypeEntry = (type) => MESSAGE_TYPES.find((entry) => entry.type === type)
