// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// End-to-end harness for the send and receive pipelines. A peer account with its own Signal
// repository stands on the other side of the mock server: the server answers device lists, key
// bundles, group metadata and media uploads, so `sendMessage` (and every other send path) runs
// for real down to the encrypted stanza, which the peer then decrypts. The peer can also encrypt
// a message to the socket and push it in, to drive the receive pipeline to `messages.upsert`.
import { addTransactionCapability, Curve, getBinaryNodeChild, getBinaryNodeChildren, initAuthCreds, proto } from '../../src/index.js'
import { makeLibSignalRepository } from '../../src/Signal/libsignal.js'
import { xmppPreKey, xmppSignedPreKey } from '../../src/Utils/signal.js'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import { PassThrough, Readable } from 'node:stream'
import { createMockServer, ME, silentLogger } from './mock-server.mjs'

export const PEER = '212611111111@s.whatsapp.net'
export const PEER_LID = '100000000011@lid'
export const OTHER = '212622222222@s.whatsapp.net'
export const OTHER_LID = '100000000022@lid'
export const GROUP = '120363000000000001@g.us'
export const CHANNEL = '120363000000000002@newsletter'

const memoryKeys = () => {
	const store = {}
	return {
		get: async (type, ids) => Object.fromEntries(ids.filter((id) => store[`${type}-${id}`] !== undefined).map((id) => [id, store[`${type}-${id}`]])),
		set: async (data) => {
			for (const type in data) {
				for (const id in data[type]) {
					if (data[type][id] === null || data[type][id] === undefined) delete store[`${type}-${id}`]
					else store[`${type}-${id}`] = data[type][id]
				}
			}
		}
	}
}
const withVersion = (key) => Buffer.concat([Buffer.from([5]), Buffer.from(key)])
const transactional = () => addTransactionCapability(memoryKeys(), silentLogger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 })

/** WhatsApp pads a plaintext message with n bytes of value n */
export const pad = (bytes, length = 3) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(length, length)])
export const unpad = (bytes) => {
	const buffer = Buffer.from(bytes)
	return buffer.subarray(0, buffer.length - buffer[buffer.length - 1])
}

/** A peer account: its Signal repository and the key bundle the server hands out for it */
export const makePeer = (jid = PEER, lid = PEER_LID) => {
	const creds = initAuthCreds()
	creds.me = { id: jid }
	const keys = transactional()
	const repo = makeLibSignalRepository({ creds, keys }, silentLogger)
	let nextPreKeyId = 1
	/** One-time pre-key bundle, as the server's <user> node */
	const bundle = async () => {
		const preKey = Curve.generateKeyPair()
		const id = nextPreKeyId++
		await keys.set({ 'pre-key': { [id]: preKey } })
		return {
			tag: 'user',
			attrs: { jid },
			content: [
				{ tag: 'registration', attrs: {}, content: Buffer.from([(creds.registrationId >>> 24) & 0xff, (creds.registrationId >>> 16) & 0xff, (creds.registrationId >>> 8) & 0xff, creds.registrationId & 0xff]) },
				{ tag: 'type', attrs: {}, content: Buffer.from([5]) },
				{ tag: 'identity', attrs: {}, content: Buffer.from(creds.signedIdentityKey.public) },
				xmppSignedPreKey(creds.signedPreKey),
				xmppPreKey(preKey, id)
			]
		}
	}
	/** Decrypts one <enc> addressed to this peer; returns the proto.Message */
	const decrypt = async (enc, { from = ME, group } = {}) => {
		const { type } = enc.attrs
		let plaintext
		if (type === 'skmsg') plaintext = await repo.decryptGroupMessage({ group, authorJid: from, msg: enc.content })
		else plaintext = await repo.decryptMessage({ jid: from, type, ciphertext: enc.content })
		const message = proto.Message.decode(unpad(plaintext))
		if (message.senderKeyDistributionMessage?.groupId) {
			await repo.processSenderKeyDistributionMessage({ item: message.senderKeyDistributionMessage, authorJid: from })
		}
		return message
	}
	return { jid, lid, creds, keys, repo, bundle, decrypt }
}

const userNode = (jid, lid, ids) => ({
	tag: 'user',
	attrs: { jid },
	content: [
		...(lid ? [{ tag: 'lid', attrs: { val: lid } }] : []),
		{ tag: 'devices', attrs: {}, content: [{ tag: 'device-list', attrs: {}, content: ids.map((id) => ({ tag: 'device', attrs: { id: String(id) } })) }] }
	]
})
const bareUser = (jid) => jid.replace(/:\d+@/, '@')

/**
 * A mock server with peers behind it. Every peer has one device (0); the account itself has no
 * other device. GROUP holds the account and every peer.
 */
export const createE2EServer = (options = {}) => {
	const peers = new Map([[PEER, makePeer(PEER, PEER_LID)], [OTHER, makePeer(OTHER, OTHER_LID)]])
	/** a peer by its PN or LID, with or without a device */
	const peerOf = (jid) => {
		const bare = bareUser(jid)
		return peers.get(bare) ?? [...peers.values()].find((peer) => peer.lid === bare)
	}
	const meUser = ME.split(':')[0]
	const uploads = []
	const respond = async (node) => {
		const { xmlns } = node.attrs
		if (xmlns === 'usync') {
			const list = getBinaryNodeChild(getBinaryNodeChild(node, 'usync'), 'list')
			const users = getBinaryNodeChildren(list, 'user').map((user) => user.attrs.jid)
			return { tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {}, content: users.map((jid) => userNode(jid, peerOf(jid)?.lid, jid.startsWith(meUser) ? [] : [0])) }] }
		}
		if (xmlns === 'encrypt') {
			const wanted = getBinaryNodeChildren(getBinaryNodeChild(node, 'key'), 'user').map((user) => user.attrs.jid)
			const bundles = await Promise.all(wanted.filter((jid) => peerOf(jid)).map(async (jid) => ({ ...(await peerOf(jid).bundle()), attrs: { jid } })))
			return { tag: 'list', attrs: {}, content: bundles }
		}
		if (xmlns === 'w:g2') {
			return {
				tag: 'group',
				attrs: { id: GROUP.split('@')[0], subject: 'Neo E2E', creation: '1700000000', creator: ME.replace(':7', ''), addressing_mode: 'pn' },
				content: [
					{ tag: 'participant', attrs: { jid: ME.replace(':7', ''), type: 'superadmin' } },
					...[...peers.values()].map((peer) => ({ tag: 'participant', attrs: { jid: peer.jid, lid: peer.lid } }))
				]
			}
		}
		if (xmlns === 'w:m') {
			return { tag: 'media_conn', attrs: { auth: 'AUTH', ttl: '300' }, content: [{ tag: 'host', attrs: { hostname: 'mmg.whatsapp.net', maxContentLengthBytes: '104857600' } }] }
		}
		if (node.tag === 'iq') return null
		return undefined
	}
	// answers are async here (key bundles); the mock server expects a value, so reply ourselves
	const server = createMockServer({
		...options,
		respond: (node) => {
			Promise.resolve(respond(node)).then((answer) => {
				if (answer !== undefined) server.reply(node, answer)
			})
			return undefined
		}
	})
	// media uploads go to mmg.whatsapp.net over node:https: answer them here, never on the network
	const originalRequest = https.request
	https.request = (options, callback) => {
		if (options?.hostname !== 'mmg.whatsapp.net') return originalRequest(options, callback)
		const request = new PassThrough()
		const chunks = []
		request.on('data', (chunk) => chunks.push(chunk))
		request.on('finish', () => {
			const path = options.path.split('?')[0]
			uploads.push({ path, bytes: Buffer.concat(chunks) })
			const response = Readable.from([JSON.stringify({ url: `https://mmg.whatsapp.net${path}`, direct_path: path })])
			response.statusCode = 200
			response.headers = {}
			callback(response)
		})
		return request
	}
	syncBuiltinESMExports()
	/** Every message stanza sent since `from`, decrypted by the peers (or read as plaintext for channels) */
	const delivered = async (from = 0) => {
		await server.flush()
		const out = []
		for (const node of server.sent.slice(from)) {
			if (node.tag !== 'message') continue
			const to = node.attrs.to
			const plaintext = getBinaryNodeChild(node, 'plaintext')
			if (plaintext) {
				out.push({ to, node, message: proto.Message.decode(plaintext.content) })
				continue
			}
			const isGroup = to.endsWith('@g.us') || to === 'status@broadcast'
			const direct = getBinaryNodeChildren(getBinaryNodeChild(node, 'participants'), 'to')
			const perPeer = new Map()
			for (const entry of direct) {
				const peer = peerOf(entry.attrs.jid)
				if (!peer) continue
				perPeer.set(peer.jid, await peer.decrypt(getBinaryNodeChild(entry, 'enc'), { group: to }))
			}
			const groupEnc = getBinaryNodeChildren(node, 'enc').find((enc) => enc.attrs.type === 'skmsg')
			if (isGroup && groupEnc) {
				const peer = peers.get(PEER)
				out.push({ to, node, message: await peer.decrypt(groupEnc, { group: to }) })
			} else if (!isGroup) {
				const message = perPeer.get(peerOf(to)?.jid)
				if (message) out.push({ to, node, message })
			}
		}
		return out
	}
	/** The peer encrypts `message` to the account and the server delivers it; resolves with the upsert */
	const receive = async (message, { from = PEER, id = `PEER${Date.now()}`, type = 'text' } = {}) => {
		const peer = peerOf(from)
		const { creds, sock } = server
		if (!receive.sessions?.has(from)) {
			const preKey = Curve.generateKeyPair()
			const preKeyId = 9000 + (receive.sessions?.size ?? 0)
			await sock.authState.keys.set({ 'pre-key': { [preKeyId]: preKey } })
			await peer.repo.injectE2ESession({
				jid: ME,
				session: {
					registrationId: creds.registrationId,
					identityKey: withVersion(creds.signedIdentityKey.public),
					signedPreKey: { keyId: creds.signedPreKey.keyId, publicKey: withVersion(creds.signedPreKey.keyPair.public), signature: creds.signedPreKey.signature },
					preKey: { keyId: preKeyId, publicKey: withVersion(preKey.public) }
				}
			})
			receive.sessions = receive.sessions ?? new Set()
			receive.sessions.add(from)
		}
		const encrypted = await peer.repo.encryptMessage({ jid: ME, data: pad(proto.Message.encode(message).finish()) })
		const upsert = new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(`no messages.upsert for ${id}`)), 3_000)
			const listener = (update) => {
				if (!update.messages.some((m) => m.key.id === id)) return
				clearTimeout(timer)
				sock.ev.off('messages.upsert', listener)
				resolve(update)
			}
			sock.ev.on('messages.upsert', listener)
		})
		sock.ws.emit('CB:message', {
			tag: 'message',
			attrs: { from, id, type, t: String(Math.floor(Date.now() / 1000)), notify: 'Peer' },
			content: [{ tag: 'enc', attrs: { v: '2', type: encrypted.type }, content: encrypted.ciphertext }]
		})
		return upsert
	}
	const close = async () => {
		https.request = originalRequest
		syncBuiltinESMExports()
		await server.close()
	}
	return { ...server, server, peers, uploads, delivered, receive, close }
}
