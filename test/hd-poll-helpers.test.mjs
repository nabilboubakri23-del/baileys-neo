// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// HD dual upload and image polls: the content each helper builds, the association it sends and the
// events it emits, plus the validation every call performs.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import {
	buildImagePollContent,
	hashPollOptionImage,
	sendHDMedia,
	sendImagePoll
} from '../src/Utils/hd-poll-helpers.js'

const ok = (label) => console.log(`ok ${label}`)
const JID = '212611111111@s.whatsapp.net'
const sha = (bytes) => createHash('sha256').update(bytes).digest()

/** A socket that records what was sent and answers like sendMessage does. */
const fakeSock = () => {
	const sent = []
	const events = []
	let counter = 0
	return {
		sent,
		events,
		sock: {
			sendMessage: async (jid, content, options) => {
				sent.push({ jid, content, options })
				counter += 1
				return { key: { remoteJid: jid, fromMe: true, id: `MSG${counter}` } }
			},
			ev: { emit: (name, payload) => events.push({ name, payload }) }
		}
	}
}

// 1 hashPollOptionImage: sha256(hex(sha256(name)) + base64(fileSha256))
{
	const image = Buffer.from('picture bytes')
	const fileSha = sha(image)
	const digest = hashPollOptionImage('Beach', fileSha)
	assert.ok(Buffer.isBuffer(digest) && digest.length === 32)
	const expected = sha(Buffer.from(sha(Buffer.from('Beach', 'utf8')).toString('hex') + fileSha.toString('base64'), 'utf8'))
	assert.deepEqual(digest, expected, 'the digest is the one the protocol expects')
	assert.deepEqual(hashPollOptionImage('Beach', new Uint8Array(fileSha)), digest, 'a Uint8Array works too')
	assert.notDeepEqual(hashPollOptionImage('Mountain', fileSha), digest, 'a different name gives a different digest')

	assert.throws(() => hashPollOptionImage('', fileSha), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'optionName')
	assert.throws(() => hashPollOptionImage('Beach', Buffer.alloc(31)), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'imageFileSha256')
	assert.throws(() => hashPollOptionImage('Beach', 'not a buffer'), (error) => error.code === 'INVALID_ARGUMENT')
	ok('hashPollOptionImage: digest, Uint8Array, validation')
}

// 2 buildImagePollContent builds the IMAGE poll the send path expects
{
	const options = [
		{ text: 'Beach', imageSha256: sha(Buffer.from('a')) },
		{ text: 'Mountain', imageSha256: sha(Buffer.from('b')) }
	]
	const content = buildImagePollContent({ name: '  Where to?  ', options, selectableCount: 2 })
	assert.equal(content.poll.name, 'Where to?', 'the name is trimmed')
	assert.deepEqual(content.poll.values, ['Beach', 'Mountain'])
	assert.equal(content.poll.contentType, 'IMAGE')
	assert.equal(content.poll.selectableCount, 2)
	assert.equal(content.poll.optionImageHashes.length, 2)
	assert.deepEqual(content.poll.optionImageHashes[0], hashPollOptionImage('Beach', options[0].imageSha256))
	assert.ok(Buffer.isBuffer(content.poll.messageSecret) && content.poll.messageSecret.length === 32, 'a message secret is generated')
	assert.equal(content.poll.toAnnouncementGroup, false)

	const secret = randomBytes(32)
	assert.deepEqual(buildImagePollContent({ name: 'x', options, messageSecret: secret }).poll.messageSecret, secret, 'a given secret is kept')
	assert.equal(buildImagePollContent({ name: 'x', options }).poll.selectableCount, 1, 'one choice by default')

	assert.throws(() => buildImagePollContent({}), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'name')
	assert.throws(() => buildImagePollContent({ name: 'x', options: [options[0]] }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'options')
	assert.throws(
		() => buildImagePollContent({ name: 'x', options: [{ text: '   ', imageSha256: options[0].imageSha256 }, options[1]] }),
		(error) => error.code === 'INVALID_ARGUMENT' && error.field === 'options[0].text'
	)
	assert.throws(() => buildImagePollContent({ name: 'x', options, selectableCount: 3 }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'selectableCount')
	ok('buildImagePollContent: poll content, hashes, secret, validation')
}

// 3 sendHDMedia sends the standard copy, then the HD twin linked to it
{
	const { sock, sent, events } = fakeSock()
	const image = Buffer.from('standard')
	const hd = Buffer.from('hd')
	const result = await sendHDMedia(sock, JID, { image, caption: 'hi', hd })

	assert.equal(sent.length, 2, 'two sends: standard then HD')
	assert.equal(sent[0].content.image, image)
	assert.equal(sent[0].content.caption, 'hi')
	assert.equal(sent[0].content.association, undefined, 'the first copy carries no association')
	assert.equal(sent[1].content.image, hd, 'the HD copy carries the HD source')
	assert.equal(sent[1].content.caption, undefined, 'the HD copy repeats no caption')
	assert.deepEqual(sent[1].content.association, { type: 'HD', parent: { remoteJid: JID, fromMe: true, id: 'MSG1' } })
	assert.equal(result.parent.key.id, 'MSG1')
	assert.equal(result.hd.key.id, 'MSG2')
	assert.equal(events.length, 1)
	assert.equal(events[0].name, 'association.hd.sent')
	assert.equal(events[0].payload.mediaType, 'image')

	// a video goes the same way, and an existing parent is reused instead of sending a first copy
	const video = fakeSock()
	await sendHDMedia(video.sock, JID, { video: Buffer.from('v'), parent: { id: 'PARENT' } })
	assert.equal(video.sent.length, 1, 'only the HD copy is sent when the parent is given')
	assert.equal(video.sent[0].content.association.parent.id, 'PARENT')

	await assert.rejects(() => sendHDMedia(null, JID, { image }), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'sendHDMedia')
	await assert.rejects(() => sendHDMedia(sock, '', { image }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'jid')
	await assert.rejects(() => sendHDMedia(sock, JID, null), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'content')
	await assert.rejects(() => sendHDMedia(sock, JID, {}), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'content')
	await assert.rejects(
		() => sendHDMedia(sock, JID, { image, video }),
		(error) => error.code === 'INVALID_ARGUMENT',
		'image and video together are refused'
	)
	ok('sendHDMedia: two sends, association, reuse of a parent, validation')
}

// 4 sendImagePoll sends the poll, then one associated image per option
{
	const { sock, sent, events } = fakeSock()
	const options = [
		{ text: 'Beach', image: Buffer.from('beach') },
		{ text: 'Mountain', image: Buffer.from('mountain') }
	]
	const result = await sendImagePoll(sock, JID, { name: 'Where?', options, delayMs: 0 })

	assert.equal(sent.length, 3, 'the poll and one image per option')
	assert.equal(sent[0].content.poll.name, 'Where?')
	assert.equal(sent[0].content.poll.contentType, 'IMAGE')
	assert.equal(sent[0].content.poll.optionImageHashes.length, 2)
	for (const index of [1, 2]) {
		assert.equal(sent[index].content.caption, options[index - 1].text)
		assert.equal(sent[index].content.association.type, 'MEDIA_POLL')
		assert.equal(sent[index].content.association.parent.id, 'MSG1', 'every option image points at the poll')
	}
	assert.equal(result.poll.key.id, 'MSG1')
	assert.equal(result.options.length, 2)
	assert.deepEqual(events.map((event) => event.name), ['image-poll.option.sent', 'image-poll.option.sent', 'image-poll.sent'])
	assert.equal(events[2].payload.optionCount, 2)

	// a URL or stream needs the digest supplied by the caller
	await assert.rejects(
		() => sendImagePoll(sock, JID, { name: 'x', options: [{ text: 'a', image: { url: 'https://x/y.jpg' } }, { text: 'b', image: Buffer.from('b') }] }),
		(error) => error.code === 'INVALID_ARGUMENT' && error.field === 'options[0].imageSha256'
	)
	const withDigest = fakeSock()
	await sendImagePoll(withDigest.sock, JID, {
		name: 'x',
		options: [
			{ text: 'a', image: { url: 'https://x/y.jpg' }, imageSha256: sha(Buffer.from('y')) },
			{ text: 'b', image: Buffer.from('b') }
		],
		delayMs: 0
	})
	assert.equal(withDigest.sent.length, 3, 'a supplied digest is accepted for a url image')

	await assert.rejects(() => sendImagePoll(null, JID, { name: 'x', options }), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'sendImagePoll')
	await assert.rejects(() => sendImagePoll(sock, JID, { name: 'x', options: [options[0]] }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'options')
	await assert.rejects(() => sendImagePoll(sock, JID, { name: 'x', options: [{ text: 'a' }, options[1]] }), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'options[0].image')
	ok('sendImagePoll: poll plus option images, digests, events, validation')
}

console.log('ALL PASS hd-poll-helpers')
