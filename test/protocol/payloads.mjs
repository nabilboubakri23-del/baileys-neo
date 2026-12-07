// Protocol compatibility catalog (NABIL).
//
// One entry per message feature: the sendMessage content and the WhatsApp message it must build.
// test/protocol-compat.test.mjs reduces every built payload to its shape (field paths and value
// types, no random values) and compares it with test/protocol/snapshots.json.
import { generateWAMessageContent, inspectMessage, proto } from '../../src/index.js'

const chat = '212600000000@s.whatsapp.net'
const target = { remoteJid: chat, fromMe: true, id: '3EB0PROTOCOL0001' }
const fakeUpload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/protocol', directPath: '/v/t62/protocol' })
const pdf = Buffer.from('%PDF-1.4\n%protocol fixture\n')

/** name -> sendMessage content */
export const PAYLOADS = {
	text: { text: 'Baileys-Neo protocol fixture' },
	mentions: { text: '@212600000001 hello', mentions: ['212600000001@s.whatsapp.net'] },
	location: { location: { degreesLatitude: 34.0209, degreesLongitude: -6.8416, name: 'Rabat' } },
	contact: { contacts: { displayName: 'NABIL', contacts: [{ vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:NABIL\nTEL;type=CELL;waid=212600000000:+212600000000\nEND:VCARD' }] } },
	reaction: { react: { text: '✅', key: target } },
	poll: { poll: { name: 'Protocol', values: ['A', 'B'], selectableCount: 1 } },
	edit: { text: 'edited', edit: target },
	delete: { delete: target },
	pin: { pin: target, type: 1, time: 86400 },
	document: { document: pdf, mimetype: 'application/pdf', fileName: 'fixture.pdf' },
	ephemeral: { text: 'ephemeral', ephemeral: true },
	keepInChat: { keepInChat: target },
	keepInChatUndo: { keepInChat: target, undo: true },
	paymentInvite: { paymentInvite: { service: 'UPI', expiry: 3600 } },
	invoice: { invoice: { note: 'Order 1', token: 'INV-1', attachment: pdf, attachmentType: 'pdf', mimetype: 'application/pdf' } },
	flowReplyNativeFlow: { flowReply: { id: '.menu', text: 'Menu' } },
	flowReplyButtons: { flowReply: { kind: 'buttons', id: '.yes', text: 'Yes' } },
	flowReplyList: { flowReply: { kind: 'list', id: '.row1', title: 'Row 1' } },
	aliasKeep: { keep: target, type: 1 },
	aliasPaymentInvite: { paymentInviteServiceType: 4 }
}

const isBytes = value => value instanceof Uint8Array
const isLong = value => value && typeof value === 'object' && typeof value.low === 'number' && typeof value.high === 'number'

/** Sorted `path:type` lines of a message; arrays use `[]`, random values only keep their type. */
export const shapeOf = (value, path = '', out = new Set()) => {
	if (value === null || value === undefined) return out
	if (isBytes(value)) out.add(`${path}:bytes`)
	else if (isLong(value)) out.add(`${path}:int64`)
	else if (Array.isArray(value)) value.forEach(item => shapeOf(item, `${path}[]`, out))
	else if (typeof value === 'object') {
		for (const key of Object.keys(value)) shapeOf(value[key], path ? `${path}.${key}` : key, out)
	}
	else out.add(`${path}:${typeof value}`)
	return out
}

const pathsOf = message => new Set([...shapeOf(message)].map(line => line.slice(0, line.lastIndexOf(':'))))

/** Build one payload, round-trip it through the bundled WAProto and describe it. */
export const describePayload = async name => {
	const built = await generateWAMessageContent({ ...PAYLOADS[name] }, { upload: fakeUpload })
	const decoded = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(built)).finish())
	const plain = proto.Message.toObject(decoded, { longs: Number, enums: Number })
	// fields the bundled proto does not know are dropped by fromObject; report them
	const kept = pathsOf(plain)
	const dropped = [...pathsOf(built)].filter(path => !kept.has(path))
	return {
		type: inspectMessage(decoded)?.type,
		shape: [...shapeOf(plain)].sort(),
		dropped
	}
}
