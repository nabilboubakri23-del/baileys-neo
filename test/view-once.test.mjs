// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// View-once recovery: detection in every envelope, direct downloads, copies from the sender matched
// by type, chat, fingerprint and LID mapping, the wait, the byte budget, events, stats and Rift errors.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
	VIEW_ONCE_MEDIA_TYPES,
	downloadViewOnceMessage,
	getViewOnceMedia,
	handleViewOnce,
	isViewOnceMessage
} from '../src/Utils/view-once.js'
import { Rift } from '../src/Rift/index.js'

const ok = (label) => console.log(`ok ${label}`)
const PEER = '212611111111@s.whatsapp.net'
const PEER_DEVICE = '212611111111:3@s.whatsapp.net'
const PEER_LID = '99887766554433@lid'
const OTHER = '212622222222@s.whatsapp.net'
const GROUP = '120363000000000001@g.us'
const KEYS = { url: 'https://mmg.whatsapp.net/v/x', directPath: '/v/x', mediaKey: Buffer.alloc(32, 1) }
const sha = (n) => Buffer.alloc(32, n)

let ids = 0
const msg = (remoteJid, message, extra = {}) => ({ key: { remoteJid, id: `M${++ids}`, fromMe: false, ...extra }, message })
const viewOnce = (field, media) => ({ viewOnceMessageV2: { message: { [field]: { viewOnce: true, ...media } } } })

const makeSock = (mapping = {}) => {
	const ev = new EventEmitter()
	ev.off = ev.removeListener
	const events = []
	for (const name of ['view-once.recovered', 'view-once.pending', 'view-once.failed']) ev.on(name, (payload) => events.push([name, payload]))
	const lidMapping = {
		getPNForLID: async (lid) => mapping[lid] ?? null,
		getLIDForPN: async (pn) => Object.keys(mapping).find((lid) => mapping[lid] === pn) ?? null
	}
	return { ev, events, signalRepository: { lidMapping } }
}
const bytes = (message) => Buffer.from(`media:${message.key.id}`)
const downloader = (calls = []) => async (message) => { calls.push(message.key.id); return bytes(message) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 1 detection
{
	assert.deepEqual(VIEW_ONCE_MEDIA_TYPES, { imageMessage: 'image', videoMessage: 'video', ptvMessage: 'ptv', audioMessage: 'audio' })
	for (const envelope of ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
		const info = getViewOnceMedia({ [envelope]: { message: { imageMessage: { ...KEYS } } } })
		assert.deepEqual([info.type, info.field, info.keys], ['image', 'imageMessage', true], envelope)
	}
	assert.equal(getViewOnceMedia({ ephemeralMessage: { message: viewOnce('videoMessage', {}) } }).type, 'video', 'inside a disappearing message')
	assert.equal(getViewOnceMedia({ audioMessage: { viewOnce: true } }).type, 'audio', 'the flag alone')
	assert.equal(getViewOnceMedia({ imageMessage: { ...KEYS } }), null, 'ordinary media is not view-once')
	assert.equal(getViewOnceMedia({ conversation: 'hi' }), null)
	assert.equal(getViewOnceMedia(null), null)
	assert.equal(getViewOnceMedia(viewOnce('imageMessage', { url: KEYS.url })).keys, false, 'a url without a media key cannot be downloaded')
	assert.equal(isViewOnceMessage(viewOnce('ptvMessage', {})), true)
	assert.equal(isViewOnceMessage({ videoMessage: {} }), false)
	ok('detection: every envelope, disappearing messages, the flag, keys')
}

// 2 downloadViewOnceMessage
{
	assert.equal(await downloadViewOnceMessage({}, msg(PEER, viewOnce('imageMessage', {}))), null, 'no keys: null')
	assert.equal(await downloadViewOnceMessage({}, msg(PEER, { imageMessage: { ...KEYS } })), null, 'not view-once: null')
	const missing = await downloadViewOnceMessage(null, msg(PEER, {})).catch((error) => error)
	assert.ok(missing instanceof Rift)
	assert.deepEqual([missing.code, missing.operation, missing.field], ['INVALID_ARGUMENT', 'downloadViewOnceMessage', 'sock'])
	ok('downloadViewOnceMessage: null without keys, Rift without a socket')
}

// 3 option validation
{
	const sock = makeSock()
	const cases = [
		[() => handleViewOnce(null), 'sock'],
		[() => handleViewOnce({}), 'sock'],
		[() => handleViewOnce(sock, 'x'), 'options'],
		[() => handleViewOnce(sock, { onViewOnce: 1 }), 'onViewOnce'],
		[() => handleViewOnce(sock, { onError: 'x' }), 'onError'],
		[() => handleViewOnce(sock, { download: true }), 'download'],
		[() => handleViewOnce(sock, { waitMs: -1 }), 'waitMs'],
		[() => handleViewOnce(sock, { maxCacheBytes: Number.NaN }), 'maxCacheBytes']
	]
	for (const [run, field] of cases) {
		const error = (() => { try { run() } catch (caught) { return caught } })()
		assert.ok(error instanceof Rift, field)
		assert.deepEqual([error.code, error.operation, error.field], ['INVALID_ARGUMENT', 'handleViewOnce', field])
	}
	assert.equal(sock.ev.listenerCount('messages.upsert'), 0, 'a rejected call installs nothing')
	ok('handleViewOnce: every option validated with its field')
}

// 4 direct download
{
	const sock = makeSock()
	const results = []
	const calls = []
	const handler = handleViewOnce(sock, { onViewOnce: (result) => results.push(result), download: downloader(calls) })
	const message = msg(PEER_DEVICE, viewOnce('imageMessage', { ...KEYS, caption: 'hi', mimetype: 'image/jpeg' }))
	sock.ev.emit('messages.upsert', { messages: [message], type: 'notify' })
	await handler.idle()
	assert.equal(results.length, 1)
	const [result] = results
	assert.deepEqual([result.via, result.verified, result.type, result.sender, result.caption, result.mimetype], ['direct', true, 'image', PEER, 'hi', 'image/jpeg'])
	assert.deepEqual(result.buffer, bytes(message))
	assert.equal(sock.events[0][0], 'view-once.recovered')
	assert.equal(handler.getStats().direct, 1)
	handler.stop()
	ok('direct: keys present, downloaded once, sender without its device, event emitted')
}

// 5 a copy that arrives later, same type only, never another type
{
	const sock = makeSock()
	const results = []
	const errors = []
	const calls = []
	const handler = handleViewOnce(sock, { onViewOnce: (r) => results.push(r), onError: (e) => errors.push(e), download: downloader(calls), waitMs: 120 })
	const pending = msg(PEER, viewOnce('videoMessage', {}))
	sock.ev.emit('messages.upsert', { messages: [pending] })
	await handler.idle()
	assert.equal(handler.listPending().length, 1)
	assert.equal(sock.events.at(-1)[0], 'view-once.pending')
	// an image does not stand in for a video
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, { imageMessage: { ...KEYS } })] })
	await handler.idle()
	assert.equal(results.length, 0, 'wrong type ignored')
	const copy = msg(PEER, { videoMessage: { ...KEYS, mimetype: 'video/mp4' } })
	sock.ev.emit('messages.upsert', { messages: [copy] })
	await handler.idle()
	assert.equal(results.length, 1)
	assert.deepEqual([results[0].via, results[0].verified, results[0].copyKey.id, results[0].mimetype], ['sender-copy', false, copy.key.id, 'video/mp4'])
	assert.equal(handler.listPending().length, 0)
	await sleep(160)
	assert.equal(errors.length, 0, 'a recovered view-once never also fails')
	handler.stop()
	ok('sender copy: waits, takes the same type only, unverified without a fingerprint')
}

// 6 fingerprints: a matching hash wins; a different hash is never guessed
{
	const sock = makeSock()
	const results = []
	const errors = []
	const handler = handleViewOnce(sock, { onViewOnce: (r) => results.push(r), onError: (e) => errors.push(e), download: downloader(), waitMs: 60 })
	const right = msg(PEER, { imageMessage: { ...KEYS, fileSha256: sha(7) } })
	const newer = msg(PEER, { imageMessage: { ...KEYS, fileSha256: sha(8) } })
	sock.ev.emit('messages.upsert', { messages: [right, newer] })
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { fileSha256: sha(7) }))] })
	await handler.idle()
	assert.deepEqual([results[0].copyKey.id, results[0].verified], [right.key.id, true], 'the matching copy, not the newest')
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { fileSha256: sha(9) }))] })
	await handler.idle()
	await sleep(100)
	assert.equal(results.length, 1, 'no copy with that hash: nothing delivered')
	assert.equal(errors.length, 1)
	assert.equal(errors[0].code, 'VIEW_ONCE_UNRECOVERABLE')
	assert.ok(errors[0].is('MEDIA_DOWNLOAD_FAILED'), 'in the media download family')
	assert.equal(errors[0].operation, 'handleViewOnce')
	assert.equal(handler.getStats().verified, 1)
	handler.stop()
	ok('fingerprint: verified match preferred, a mismatch fails instead of guessing')
}

// 7 identities: LID mapping, alt ids, groups, other chats, other senders
{
	const sock = makeSock({ [PEER_LID]: PEER })
	const results = []
	const handler = handleViewOnce(sock, { onViewOnce: (r) => results.push(r), download: downloader(), waitMs: 60 })
	sock.ev.emit('messages.upsert', { messages: [msg(PEER_LID, { imageMessage: { ...KEYS } })] })
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', {}))] })
	await handler.idle()
	assert.equal(results.length, 1, 'LID copy recovers a phone-number view-once through the mapping store')
	handler.stop()

	const noMap = makeSock()
	const viaAlt = []
	const second = handleViewOnce(noMap, { onViewOnce: (r) => viaAlt.push(r), download: downloader(), waitMs: 60, sameChatOnly: false })
	noMap.ev.emit('messages.upsert', { messages: [msg(PEER_LID, { audioMessage: { ...KEYS } }, { remoteJidAlt: PEER })] })
	noMap.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('audioMessage', {}))] })
	await second.idle()
	assert.equal(viaAlt.length, 1, 'remoteJidAlt links them without the store')
	second.stop()

	const group = makeSock()
	const inGroup = []
	const third = handleViewOnce(group, { onViewOnce: (r) => inGroup.push(r), download: downloader(), waitMs: 500 })
	group.ev.emit('messages.upsert', { messages: [msg(GROUP, { imageMessage: { ...KEYS } }, { participant: OTHER })] })
	group.ev.emit('messages.upsert', { messages: [msg(GROUP, viewOnce('imageMessage', {}), { participant: PEER_DEVICE })] })
	await third.idle()
	assert.equal(inGroup.length, 0, 'another member\'s media is never used')
	group.ev.emit('messages.upsert', { messages: [msg(PEER, { imageMessage: { ...KEYS } })] })
	await third.idle()
	assert.equal(inGroup.length, 0, 'the same sender in another chat does not count by default')
	group.ev.emit('messages.upsert', { messages: [msg(GROUP, { imageMessage: { ...KEYS } }, { participant: PEER })] })
	await third.idle()
	assert.equal(inGroup.length, 1, 'the same member in the same group does')
	third.stop()
	ok('identity: LID mapping, alt ids, group members, chats kept apart')
}

// 8 own messages, the byte budget, the copy limit, recover(), stop()
{
	const sock = makeSock()
	const results = []
	const handler = handleViewOnce(sock, { onViewOnce: (r) => results.push(r), download: downloader(), maxCacheBytes: 20, maxCopiesPerSender: 2 })
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { ...KEYS }), { fromMe: true })] })
	await handler.idle()
	assert.equal(results.length, 0, 'own messages skipped unless includeOwn')
	for (let i = 0; i < 3; i++) sock.ev.emit('messages.upsert', { messages: [msg(PEER, { videoMessage: { ...KEYS } })] })
	await handler.idle()
	assert.equal(handler.getStats().cachedCopies, 2, 'copies per sender capped')
	const first = await handler.recover(msg(PEER, viewOnce('videoMessage', {})))
	const second = await handler.recover(msg(PEER, viewOnce('videoMessage', { fileSha256: undefined })))
	assert.equal(first.via, 'sender-copy')
	assert.ok(second.buffer.length > 0)
	assert.ok(handler.getStats().cacheBytes <= 20, 'downloaded copies kept under the byte budget')
	const missing = await handler.recover(msg(OTHER, viewOnce('imageMessage', {}))).catch((error) => error)
	assert.equal(missing.code, 'VIEW_ONCE_UNRECOVERABLE')
	const wrong = await handler.recover(msg(PEER, { conversation: 'x' })).catch((error) => error)
	assert.deepEqual([wrong.code, wrong.operation, wrong.field], ['INVALID_ARGUMENT', 'recover', 'message'])
	handler.clearCache()
	assert.deepEqual([handler.getStats().cachedCopies, handler.getStats().cacheBytes], [0, 0])
	handler.stop()
	handler.stop()
	assert.equal(sock.ev.listenerCount('messages.upsert'), 0, 'stop removes the listener, twice is harmless')
	ok('limits: own messages, copy cap, byte budget, recover(), clearCache(), stop()')
}

// 9 failures: a failed download becomes MEDIA_DOWNLOAD_FAILED; a throwing callback never stops the handler
{
	const sock = makeSock()
	const errors = []
	const failing = async () => { throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }) }
	const handler = handleViewOnce(sock, { onError: (e) => errors.push(e), download: failing })
	sock.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { ...KEYS }))] })
	await handler.idle()
	assert.equal(errors[0].code, 'MEDIA_DOWNLOAD_FAILED')
	assert.equal(errors[0].operation, 'handleViewOnce')
	assert.equal(errors[0].cause.message, 'socket hang up')
	assert.equal(sock.events.at(-1)[0], 'view-once.failed')
	handler.stop()

	const loud = makeSock()
	const delivered = []
	const second = handleViewOnce(loud, {
		onViewOnce: (r) => { delivered.push(r); throw new Error('bot crashed') },
		onError: () => { throw new Error('and so did onError') },
		download: downloader()
	})
	loud.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { ...KEYS }))] })
	loud.ev.emit('messages.upsert', { messages: [msg(PEER, viewOnce('imageMessage', { ...KEYS }))] })
	await second.idle()
	assert.equal(delivered.length, 2, 'the next message is still handled')
	assert.equal(second.getStats().failed, 2)
	second.stop()
	ok('failures: Rift with its cause, events, callbacks that throw are contained')
}
