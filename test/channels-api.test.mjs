// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 5: the Channels category. Every API in docs/api/channels.md is exercised here
// against the mock WhatsApp server: the MEX GraphQL queries (id and variables), the newsletter
// stanzas, what each method returns, and its errors.
import assert from 'node:assert/strict'
import { Transformer } from '@napi-rs/image'
import { proto } from '#vendor/protococktail'
import { QueryIds, encodeNewsletterMessage } from '../src/index.js'
import { createMockServer, roundTrip } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.statusCode
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const CHANNEL = '120363000000000001@newsletter'
const ALICE = '212611111111@s.whatsapp.net'

const threadMetadata = {
	name: { text: 'Neo News' },
	description: { text: 'Release notes' },
	creation_time: '1700000000',
	invite: 'NeoInvite1',
	subscribers_count: '42',
	verification: 'UNVERIFIED',
	picture: { id: 'P1', direct_path: '/v/t61/p1' }
}
/** The `data` each MEX query answers with, by query id. */
const mexData = {
	[QueryIds.CREATE]: { xwa2_newsletter_create: { id: CHANNEL, thread_metadata: threadMetadata, viewer_metadata: { mute: 'OFF' } } },
	[QueryIds.METADATA]: { xwa2_newsletter: { id: CHANNEL, thread_metadata: threadMetadata, viewer_metadata: { role: 'OWNER' } } },
	[QueryIds.SUBSCRIBERS]: { xwa2_newsletter_subscribers: { subscribers: 42 } },
	[QueryIds.FOLLOW]: { xwa2_newsletter_join_v2: { id: CHANNEL } },
	[QueryIds.UNFOLLOW]: { xwa2_newsletter_leave_v2: { id: CHANNEL } },
	[QueryIds.MUTE]: { xwa2_newsletter_mute_v2: { id: CHANNEL, mute: 'ON' } },
	[QueryIds.UNMUTE]: { xwa2_newsletter_unmute_v2: { id: CHANNEL, mute: 'OFF' } },
	[QueryIds.UPDATE_METADATA]: { xwa2_newsletter_update: { id: CHANNEL } },
	[QueryIds.ADMIN_COUNT]: { xwa2_newsletter_admin: { admin_count: '3' } },
	[QueryIds.CHANGE_OWNER]: { xwa2_newsletter_change_owner: { id: CHANNEL } },
	[QueryIds.DEMOTE]: { xwa2_newsletter_demote: { id: CHANNEL } },
	[QueryIds.DELETE]: { xwa2_newsletter_delete_v2: { id: CHANNEL } },
	'6388546374527196': { xwa2_newsletter_subscribed: [{ id: CHANNEL }] }
}

const channelServer = (override) => {
	const queries = []
	const server = createMockServer({
		respond: (node) => {
			if (node.tag === 'iq' && node.attrs.xmlns === 'w:mex') {
				const queryNode = node.content[0]
				const { variables } = JSON.parse(Buffer.from(queryNode.content).toString())
				queries.push({ id: queryNode.attrs.query_id, variables })
				const body = override?.(queryNode.attrs.query_id) ?? { data: mexData[queryNode.attrs.query_id] }
				return { tag: 'result', attrs: {}, content: Buffer.from(JSON.stringify(body)) }
			}
			if (node.tag === 'iq' && node.attrs.xmlns === 'newsletter') {
				const child = node.content[0]
				if (child.tag === 'live_updates') return { tag: 'live_updates', attrs: { duration: '300' } }
				if (child.tag === 'message_updates') return { tag: 'message_updates', attrs: {}, content: [{ tag: 'messages', attrs: { jid: node.attrs.to }, content: [{ tag: 'message', attrs: { server_id: '101', t: '1700000000' } }] }] }
			}
			if (node.tag === 'message' && node.attrs.type === 'reaction') return null
			return undefined
		}
	})
	return { ...server, queries, lastQuery: () => queries.at(-1) }
}

// 1 create, metadata, subscribers, followed channels
{
	const server = channelServer()
	const { sock } = server
	const created = await sock.newsletterCreate('Neo News', 'Release notes')
	assert.deepEqual(server.lastQuery(), { id: QueryIds.CREATE, variables: { input: { name: 'Neo News', description: 'Release notes' } } })
	assert.deepEqual(created, {
		id: CHANNEL,
		owner: undefined,
		name: 'Neo News',
		creation_time: 1700000000,
		description: 'Release notes',
		invite: 'NeoInvite1',
		subscribers: 42,
		verification: 'UNVERIFIED',
		picture: { id: 'P1', directPath: '/v/t61/p1' },
		mute_state: 'OFF'
	})
	await sock.newsletterCreate('Neo News')
	assert.equal(server.lastQuery().variables.input.description, null)
	await rejectsWith(sock.newsletterCreate(''), 400, /name must be/)

	const byJid = await sock.newsletterMetadata('jid', CHANNEL)
	assert.equal(byJid.id, CHANNEL)
	assert.deepEqual(server.lastQuery().variables.input, { key: CHANNEL, type: 'JID' })
	await sock.newsletterMetadata('invite', 'https://whatsapp.com/channel/NeoInvite1')
	assert.deepEqual(server.lastQuery().variables.input, { key: 'NeoInvite1', type: 'INVITE' }, 'a channel link is reduced to its code')
	await sock.newsletterMetadata('id', CHANNEL)
	assert.equal(server.lastQuery().variables.input.type, 'JID', "'id' is read as 'jid'")
	await rejectsWith(sock.newsletterMetadata('name', 'x'), 400, /'invite' or 'jid'/)
	await rejectsWith(sock.newsletterMetadata('jid'), 400, /key must be/)

	assert.deepEqual(await sock.newsletterSubscribers(CHANNEL), { subscribers: 42 })
	assert.deepEqual(await sock.newsletterFetchAllSubscribe(), [{ id: CHANNEL }])
	await rejectsWith(sock.newsletterSubscribers('120363000000000002@g.us'), 400, /channel jid/)
	await server.close()

	const fresh = channelServer((id) => (id === QueryIds.CREATE ? { data: { xwa2_newsletter_create: { id: CHANNEL, thread_metadata: { name: { text: 'New' } } } } } : undefined))
	const minimal = await fresh.sock.newsletterCreate('New')
	assert.deepEqual([minimal.id, minimal.name, minimal.picture, minimal.subscribers], [CHANNEL, 'New', undefined, 0], 'a channel without a picture does not throw')
	await fresh.close()
	ok('newsletterCreate, newsletterMetadata, newsletterSubscribers, newsletterFetchAllSubscribe')
}

// 2 follow, mute, update, picture
{
	const server = channelServer()
	const { sock } = server
	for (const [method, id] of [
		['newsletterFollow', QueryIds.FOLLOW],
		['newsletterUnfollow', QueryIds.UNFOLLOW],
		['newsletterMute', QueryIds.MUTE],
		['newsletterUnmute', QueryIds.UNMUTE]
	]) {
		await sock[method](CHANNEL)
		assert.deepEqual(server.lastQuery(), { id, variables: { newsletter_id: CHANNEL } }, method)
		await rejectsWith(sock[method]('nope'), 400, new RegExp(method))
	}
	await sock.newsletterUpdate(CHANNEL, { name: 'Renamed', description: 'New text' })
	assert.deepEqual(server.lastQuery(), { id: QueryIds.UPDATE_METADATA, variables: { newsletter_id: CHANNEL, updates: { name: 'Renamed', description: 'New text', settings: null } } })
	await rejectsWith(sock.newsletterUpdate(CHANNEL), 400, /updates must be/)
	await sock.newsletterUpdateName(CHANNEL, 'Neo')
	assert.equal(server.lastQuery().variables.updates.name, 'Neo')
	await rejectsWith(sock.newsletterUpdateName(CHANNEL, ''), 400)
	await sock.newsletterUpdateDescription(CHANNEL, '')
	assert.equal(server.lastQuery().variables.updates.description, '', 'an empty description clears it')
	await rejectsWith(sock.newsletterUpdateDescription(CHANNEL), 400)
	const png = await Transformer.fromRgbaPixels(new Uint8Array(32 * 32 * 4).fill(120), 32, 32).png()
	await sock.newsletterUpdatePicture(CHANNEL, png)
	assert.ok(Buffer.from(server.lastQuery().variables.updates.picture, 'base64').length > 0, 'the picture is sent as base64 JPEG')
	await rejectsWith(sock.newsletterUpdatePicture(CHANNEL), 400, /picture is required/)
	await sock.newsletterRemovePicture(CHANNEL)
	assert.equal(server.lastQuery().variables.updates.picture, '')
	await server.close()
	ok('newsletterFollow, newsletterUnfollow, newsletterMute, newsletterUnmute, newsletterUpdate, name, description, picture')
}

// 3 messages: react, fetch, live updates
{
	const server = channelServer()
	const { sock } = server
	const [, reaction] = await roundTrip(server, () => sock.newsletterReactMessage(CHANNEL, 101, '🔥'))
	assert.deepEqual([reaction.tag, reaction.attrs.type, reaction.attrs.server_id, reaction.attrs.edit], ['message', 'reaction', '101', undefined])
	assert.deepEqual(reaction.content[0].attrs, { code: '🔥' })
	const [, removal] = await roundTrip(server, () => sock.newsletterReactMessage(CHANNEL, '101'))
	assert.deepEqual([removal.attrs.edit, removal.content[0].attrs], ['7', {}], 'no reaction removes it')
	await rejectsWith(sock.newsletterReactMessage(CHANNEL), 400, /serverId/)

	const updates = await sock.newsletterFetchMessages(CHANNEL, 10, 1_700_000_000, 100)
	const request = server.sent.filter((node) => node.attrs.xmlns === 'newsletter').at(-1)
	assert.deepEqual(request.content[0].attrs, { count: '10', since: '1700000000', after: '100' })
	assert.equal(updates.content[0].content[0].content[0].attrs.server_id, '101')
	await sock.newsletterFetchMessages(CHANNEL, 5)
	assert.deepEqual(server.sent.filter((node) => node.attrs.xmlns === 'newsletter').at(-1).content[0].attrs, { count: '5' })
	await rejectsWith(sock.newsletterFetchMessages(CHANNEL, 0), 400, /positive whole number/)

	assert.deepEqual(await sock.subscribeNewsletterUpdates(CHANNEL), { duration: '300' })
	await rejectsWith(sock.subscribeNewsletterUpdates(ALICE), 400)
	await server.close()
	ok('newsletterReactMessage, newsletterFetchMessages, subscribeNewsletterUpdates')
}

// 4 admin
{
	const server = channelServer()
	const { sock } = server
	assert.equal(await sock.newsletterAdminCount(CHANNEL), 3)
	await sock.newsletterChangeOwner(CHANNEL, ALICE)
	assert.deepEqual(server.lastQuery(), { id: QueryIds.CHANGE_OWNER, variables: { newsletter_id: CHANNEL, user_id: ALICE } })
	await sock.newsletterDemote(CHANNEL, ALICE)
	assert.deepEqual(server.lastQuery(), { id: QueryIds.DEMOTE, variables: { newsletter_id: CHANNEL, user_id: ALICE } })
	await rejectsWith(sock.newsletterDemote(CHANNEL, 'alice'), 400, /not a user jid/)
	await sock.newsletterDelete(CHANNEL)
	assert.equal(server.lastQuery().id, QueryIds.DELETE)
	await server.close()

	const refusing = channelServer(() => ({ errors: [{ message: 'not an admin', extensions: { error_code: 403 } }] }))
	await rejectsWith(refusing.sock.newsletterDelete(CHANNEL), 403, /GraphQL server error: not an admin/)
	await refusing.close()
	const odd = channelServer(() => ({ errors: [{ message: 'rate limited', extensions: { error_code: 2_000_001 } }] }))
	await rejectsWith(odd.sock.newsletterAdminCount(CHANNEL), 400, /rate limited/)
	await odd.close()
	const empty = channelServer(() => ({ data: {} }))
	await rejectsWith(empty.sock.newsletterSubscribers(CHANNEL), 422, /unexpected response structure/)
	await empty.close()
	ok('newsletterAdminCount, newsletterChangeOwner, newsletterDemote, newsletterDelete; GraphQL errors 403, 400, 422')
}

// 5 encodeNewsletterMessage
{
	const bytes = encodeNewsletterMessage({ conversation: 'Hello channel' })
	assert.ok(bytes instanceof Uint8Array)
	assert.equal(proto.Message.decode(bytes).conversation, 'Hello channel', 'channel messages are plain protobuf, not encrypted')
	ok('encodeNewsletterMessage: plain protobuf bytes')
}

console.log('ALL PASS channels-api')
