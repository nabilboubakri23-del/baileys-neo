// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Group and channel status: the stanzas these calls send, the events they emit and the
// decoder for incoming channel status stanzas.
import assert from 'node:assert/strict'
import { proto } from '#vendor/protococktail'
import { createE2EServer, GROUP, PEER } from './helpers/peer.mjs'
import {
	MediaKeyDomainE2EE,
	StatusAttributionType,
	StatusSourceType,
	decodeChannelStatus
} from '../src/Socket/group-status.js'

const ok = (label) => console.log(`ok ${label}`)
const CHANNEL = '120363000000000001@newsletter'

const statusNode = (attrs = {}, message = { conversation: 'hello channel' }) => ({
	tag: 'status',
	attrs: { from: CHANNEL, id: 'ST1', t: '1700000000', type: 'text', ...attrs },
	content: [{ tag: 'plaintext', attrs: {}, content: proto.Message.encode(message).finish() }]
})

// 1 the protocol constants
{
	assert.deepEqual({ ...StatusSourceType }, { IMAGE: 0, VIDEO: 1, AUDIO: 3, TEXT: 4 })
	assert.deepEqual({ ...StatusAttributionType }, { GROUP_STATUS: 1, MUSIC: 2 })
	assert.equal(MediaKeyDomainE2EE, 1)
	ok('StatusSourceType, StatusAttributionType, MediaKeyDomainE2EE')
}

// 2 decodeChannelStatus reads a newsletter status stanza
{
	const decoded = decodeChannelStatus(statusNode())
	assert.equal(decoded.id, 'ST1')
	assert.equal(decoded.channelJid, CHANNEL)
	assert.equal(decoded.type, 'text')
	assert.equal(decoded.messageTimestamp, 1700000000)
	assert.equal(decoded.offline, false)
	assert.equal(decoded.text, 'hello channel')
	assert.ok(decoded.message.conversation)

	const extended = decodeChannelStatus(statusNode({}, { extendedTextMessage: { text: 'styled', backgroundArgb: 7, font: 3 } }))
	assert.equal(extended.text, 'styled')
	assert.equal(extended.backgroundArgb, 7)
	assert.equal(extended.font, 3)

	assert.equal(decodeChannelStatus({ tag: 'status', attrs: { from: PEER }, content: [] }), undefined, 'not a newsletter jid')
	assert.equal(decodeChannelStatus({ tag: 'status', attrs: { from: CHANNEL }, content: [] }), undefined, 'no plaintext')
	assert.equal(decodeChannelStatus(undefined), undefined)
	const asString = { tag: 'status', attrs: { from: CHANNEL, id: 'ST2' }, content: [{ tag: 'plaintext', attrs: {}, content: proto.Message.encode({ conversation: 'from a string' }).finish().toString('binary') }] }
	assert.equal(decodeChannelStatus(asString).text, 'from a string', 'a binary string payload decodes too')
	ok('decodeChannelStatus: text, extended text, and the cases that return undefined')
}

// 3 sendGroupStatus posts a groupStatusMessageV2 and emits group-status.sent
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const events = []
	sock.ev.on('group-status.sent', (payload) => events.push(payload))
	const before = e2e.sent.length
	const sent = await sock.sendGroupStatus(GROUP, { text: 'group story' })
	const [delivered] = await e2e.delivered(before)
	const story = delivered.message.groupStatusMessageV2
	assert.ok(story, 'the wire carries groupStatusMessageV2')
	assert.ok(story.message, 'the inner message is nested')
	assert.equal(sent.key.remoteJid, GROUP)
	assert.equal(events.length, 1)
	assert.equal(events[0].jid, GROUP)
	assert.equal(events[0].id, sent.key.id)
	assert.equal(events[0].hasMedia, false)
	assert.equal(events[0].sourceType, StatusSourceType.TEXT)
	assert.ok(events[0].posterStatusId, 'the event carries the posterStatusId')

	await assert.rejects(() => sock.sendGroupStatus(PEER, { text: 'x' }), (error) => error.statusCode === 400 && error.code === 'INVALID_JID')
	await assert.rejects(() => sock.sendGroupStatus(GROUP, null), (error) => error.statusCode === 400 && error.field === 'content')
	await e2e.close()
	ok('sendGroupStatus: stanza, event, validation')
}

// 4 sendGroupStatusBatch reports one result per group
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const results = await sock.sendGroupStatusBatch([GROUP, PEER], { text: 'batch' }, { delayMs: 0 })
	assert.equal(results.length, 2)
	assert.equal(results[0].ok, true)
	assert.equal(results[0].jid, GROUP)
	assert.ok(results[0].id)
	assert.equal(results[1].ok, false, 'a jid that is not a group fails on its own')
	assert.equal(results[1].error.code, 'INVALID_JID')
	await assert.rejects(() => sock.sendGroupStatusBatch([], { text: 'x' }), (error) => error.statusCode === 400 && error.field === 'jids')
	await e2e.close()
	ok('sendGroupStatusBatch: per-group results, validation')
}

// 5 sendGroupMusicStatus requires a video and full music metadata
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	await assert.rejects(() => sock.sendGroupMusicStatus(GROUP, { text: 'x' }), (error) => error.statusCode === 400 && error.field === 'video')
	await assert.rejects(() => sock.sendGroupMusicStatus(GROUP, { video: Buffer.from('x') }), (error) => error.statusCode === 400 && error.field === 'music')
	for (const field of ['songId', 'title', 'author']) {
		const music = { songId: 'S1', title: 'T', author: 'A' }
		delete music[field]
		await assert.rejects(
			() => sock.sendGroupMusicStatus(GROUP, { video: Buffer.from('x'), music }),
			(error) => error.statusCode === 400 && error.field === `music.${field}`,
			field
		)
	}
	await e2e.close()
	ok('sendGroupMusicStatus: video and music metadata validation')
}

// 5b a full music status carries every field into embeddedMusic, artwork key included
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const events = []
	sock.ev.on('group-status.sent', (payload) => events.push(payload))
	const before = e2e.sent.length
	const sha = Buffer.alloc(32, 1)
	const mediaKey = Buffer.alloc(32, 2)
	const sent = await sock.sendGroupMusicStatus(GROUP, {
		video: Buffer.from('fake mp4 payload for the music status test'),
		caption: 'listen to this',
		music: {
			songId: 'S1',
			title: 'Track',
			author: 'Artist',
			artistAttribution: 'Artist Official',
			isExplicit: true,
			songStartTimeInMs: 1500,
			durationMs: 30000,
			artworkUrl: 'https://example.invalid/art.jpg',
			artworkDirectPath: '/v/t62/art',
			sha,
			mediaKey
		}
	})
	const [delivered] = await e2e.delivered(before)
	const inner = delivered.message.groupStatusMessageV2.message
	const video = inner.videoMessage
	assert.ok(video, 'the status carries a videoMessage')
	assert.equal(video.caption, 'listen to this')
	const annotation = video.annotations?.[0]
	assert.ok(annotation, 'the video carries a music annotation')
	assert.equal(annotation.embeddedAction, true)
	const embedded = annotation.embeddedContent.embeddedMusic
	assert.equal(embedded.songId, 'S1')
	assert.equal(embedded.title, 'Track')
	assert.equal(embedded.author, 'Artist')
	assert.equal(embedded.artistAttribution, 'Artist Official')
	assert.equal(embedded.isExplicit, true)
	assert.equal(Number(embedded.musicSongStartTimeInMs), 1500)
	assert.equal(Number(embedded.overlapDurationInMs), 30000)
	// the bundled proto has no artworkUrl field, so it cannot reach the wire; the direct path and keys can
	assert.equal(embedded.artworkDirectPath, '/v/t62/art')
	assert.deepEqual(Buffer.from(embedded.artworkSha256), sha, 'sha lands in artworkSha256')
	assert.deepEqual(Buffer.from(embedded.artworkMediaKey), mediaKey, 'mediaKey lands in artworkMediaKey')
	const attributions = video.contextInfo.statusAttributions
	const music = attributions.find((entry) => entry.type === StatusAttributionType.MUSIC)
	assert.ok(music, 'the MUSIC attribution rides along')
	assert.equal(music.music.songId, 'S1')
	assert.equal(music.music.title, 'Track')
	assert.equal(music.music.authorName, 'Artist')
	assert.ok(attributions.some((entry) => entry.type === StatusAttributionType.GROUP_STATUS), 'the GROUP_STATUS attribution is still there')
	assert.equal(events.length, 1)
	assert.equal(events[0].jid, GROUP)
	assert.equal(events[0].sourceType, StatusSourceType.VIDEO)
	assert.deepEqual(events[0].music, { songId: 'S1', title: 'Track', author: 'Artist' })
	assert.equal(sent.key.remoteJid, GROUP)

	// the longer names keep working
	const beforeAlias = e2e.sent.length
	await sock.sendGroupMusicStatus(GROUP, {
		video: Buffer.from('second payload'),
		music: { songId: 'S2', title: 'T2', author: 'A2', artworkSha256: sha, artworkMediaKey: mediaKey }
	})
	const [aliasDelivered] = await e2e.delivered(beforeAlias)
	const aliasEmbedded = aliasDelivered.message.groupStatusMessageV2.message.videoMessage.annotations[0].embeddedContent.embeddedMusic
	assert.deepEqual(Buffer.from(aliasEmbedded.artworkSha256), sha, 'artworkSha256 still works')
	assert.deepEqual(Buffer.from(aliasEmbedded.artworkMediaKey), mediaKey, 'artworkMediaKey still works')
	await e2e.close()
	ok('sendGroupMusicStatus: full send fills embeddedMusic, sha and mediaKey included')
}

// 6 sendChannelStatus posts the plaintext status stanza and emits its event
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const sent = []
	sock.ev.on('channel-status.sent', (payload) => sent.push(payload))
	const before = e2e.sent.length
	const result = await sock.sendChannelStatus(CHANNEL, { text: 'channel story' })
	const stanzas = e2e.sent.slice(before).filter((node) => node.tag === 'status')
	assert.equal(stanzas.length, 1)
	assert.equal(stanzas[0].attrs.to, CHANNEL)
	assert.equal(stanzas[0].attrs.type, 'text')
	assert.equal(stanzas[0].content[0].tag, 'plaintext')
	const decoded = proto.Message.decode(stanzas[0].content[0].content)
	assert.equal(decoded.extendedTextMessage.text, 'channel story')
	assert.equal(result.id, stanzas[0].attrs.id)
	assert.equal(sent.length, 1)
	assert.equal(sent[0].id, result.id)

	await assert.rejects(() => sock.sendChannelStatus(GROUP, { text: 'x' }), (error) => error.statusCode === 400 && error.code === 'INVALID_JID')
	await assert.rejects(() => sock.sendChannelStatus(CHANNEL, null), (error) => error.statusCode === 400 && error.field === 'content')
	await e2e.close()
	ok('sendChannelStatus: plaintext stanza, event, validation')
}

// 7 an incoming status stanza becomes a channel-status.receive event
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const received = []
	sock.ev.on('channel-status.receive', (payload) => received.push(payload))
	sock.ws.emit('CB:status', statusNode())
	assert.equal(received.length, 1)
	assert.equal(received[0].channelJid, CHANNEL)
	assert.equal(received[0].text, 'hello channel')
	sock.ws.emit('CB:status', statusNode({ from: PEER }))
	assert.equal(received.length, 1, 'a non-newsletter status is left to the message pipeline')
	sock.ws.emit('CB:status', { tag: 'status', attrs: { from: CHANNEL }, content: [] })
	assert.equal(received.length, 1, 'an unreadable stanza is skipped, not thrown')
	await e2e.close()
	ok('the CB:status listener emits channel-status.receive')
}

// 8 deleteGroupStatus sends the REVOKE on the status channel
{
	const e2e = createE2EServer()
	const sock = e2e.sock
	const deleted = []
	sock.ev.on('group-status.deleted', (payload) => deleted.push(payload))
	await assert.rejects(() => sock.deleteGroupStatus(GROUP, {}), (error) => error.statusCode === 400 && error.field === 'key.id')
	await assert.rejects(() => sock.deleteGroupStatus(PEER, { id: 'X' }), (error) => error.statusCode === 400 && error.code === 'INVALID_JID')

	const before = e2e.sent.length
	await sock.deleteGroupStatus(GROUP, { id: 'STATUS-1' })
	const stanzas = e2e.sent.slice(before).filter((node) => node.tag === 'status')
	assert.equal(stanzas.length, 1)
	assert.equal(stanzas[0].attrs.to, GROUP)
	assert.equal(stanzas[0].content[0].tag, 'enc')
	assert.equal(stanzas[0].content[0].attrs.type, 'skmsg')
	assert.equal(deleted.length, 1)
	assert.equal(deleted[0].id, 'STATUS-1')
	assert.ok(deleted[0].statusId, 'the event carries the status id that was sent')
	await e2e.close()
	ok('deleteGroupStatus: the REVOKE stanza, its event and the validation')
}

console.log('ALL PASS group-status (constants, decode, group, batch, music, channel, delete)')
