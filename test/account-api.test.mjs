// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 4: the Account and chats category. Every API in docs/api/account.md is exercised
// here against the mock WhatsApp server: privacy, profile, blocklist, business profile, and the
// app-state patches behind chat modifications, labels, contacts and quick replies.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { Transformer } from '@napi-rs/image'
import { proto } from '#vendor/protococktail'
import { LTHashMismatchError, getChatId, getMessageLabelNodes } from '../src/index.js'
import { createMockServer, roundTrip } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.statusCode
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const throwsWith = (fn, statusCode, pattern) =>
	assert.throws(fn, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const ALICE = '212611111111@s.whatsapp.net'
const ALICE_LID = '100000000011@lid'
const GROUP = '120363000000000002@g.us'
const ME_USER = '212600000001@s.whatsapp.net'
const text = (buffer) => Buffer.from(buffer).toString('utf8')
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A mock server that answers privacy, profile, blocklist, business, usync and app-state queries. */
const accountServer = () => {
	const server = createMockServer({
		respond: (node) => {
			if (node.tag !== 'iq') return undefined
			const child = node.content?.[0]
			switch (node.attrs.xmlns) {
				case 'privacy':
					return node.attrs.type === 'get'
						? { tag: 'privacy', attrs: {}, content: ['last', 'online', 'readreceipts'].map((name) => ({ tag: 'category', attrs: { name, value: 'all' } })) }
						: null
				case 'w:profile:picture':
					return node.attrs.type === 'get' ? { tag: 'picture', attrs: { url: `https://pps.whatsapp.net/${node.attrs.target}.jpg`, type: child.attrs.type } } : null
				case 'blocklist':
					return node.attrs.type === 'get' ? { tag: 'list', attrs: {}, content: [{ tag: 'item', attrs: { jid: ALICE_LID } }] } : null
				case 'w:biz':
					return child.content[0].attrs.jid === ALICE
						? {
								tag: 'business_profile',
								attrs: {},
								content: [
									{
										tag: 'profile',
										attrs: { jid: ALICE },
										content: [
											{ tag: 'description', attrs: {}, content: Buffer.from('Fresh bread daily') },
											{ tag: 'website', attrs: {}, content: Buffer.from('https://bakery.example') },
											{ tag: 'email', attrs: {}, content: Buffer.from('hello@bakery.example') },
											{ tag: 'address', attrs: {}, content: Buffer.from('Casablanca') },
											{ tag: 'categories', attrs: {}, content: [{ tag: 'category', attrs: { id: '1' }, content: Buffer.from('Bakery') }] },
											{ tag: 'business_hours', attrs: { timezone: 'Africa/Casablanca' }, content: [{ tag: 'business_hours_config', attrs: { day_of_week: 'mon', mode: 'open_24h' } }] }
										]
									}
								]
							}
						: { tag: 'business_profile', attrs: {} }
				case 'usync': {
					const users = child.content.find((part) => part.tag === 'list').content
					const protocol = child.content.find((part) => part.tag === 'query').content[0].tag
					return {
						tag: 'usync',
						attrs: {},
						content: [
							{
								tag: 'list',
								attrs: {},
								content: users.map((user) => ({
									tag: 'user',
									attrs: { jid: user.attrs.jid },
									content: [protocol === 'status' ? { tag: 'status', attrs: { t: '1700000000' }, content: Buffer.from('Busy building') } : { tag: 'disappearing_mode', attrs: { duration: '86400', t: '1700000000' } }]
								}))
							}
						]
					}
				}
				case 'w:sync:app:state': {
					const collection = child.content[0]
					return { tag: 'sync', attrs: {}, content: [{ tag: 'collection', attrs: { name: collection.attrs.name, version: collection.attrs.version, type: 'result' } }] }
				}
				default:
					return null
			}
		}
	})
	return server
}

/** Gives the session an app-state key so chat modifications can be encoded and sent. */
const withAppStateKey = async (server) => {
	server.creds.myAppStateKeyId = 'TkVPS0VZ'
	await server.sock.authState.keys.set({ 'app-state-sync-key': { TkVPS0VZ: { keyData: randomBytes(32), fingerprint: {}, timestamp: 1 } } })
}
/** The app-state patches sent so far, as [collection, patch]. */
const patchesSent = (server) =>
	server.sent
		.filter((node) => node.attrs.xmlns === 'w:sync:app:state' && node.content[0].content[0].content?.[0]?.tag === 'patch')
		.map((node) => {
			const collection = node.content[0].content[0]
			return [collection.attrs.name, proto.SyncdPatch.decode(collection.content[0].content)]
		})
/** Runs `call` and returns the events it caused (own events are emitted after a buffer flush). */
const eventsOf = async (sock, names, call) => {
	const seen = []
	const listeners = names.map((name) => [name, (data) => seen.push([name, data])])
	for (const [name, listener] of listeners) sock.ev.on(name, listener)
	await call()
	await wait(150)
	for (const [name, listener] of listeners) sock.ev.off(name, listener)
	return seen
}

// 1 privacy
{
	const server = accountServer()
	const { sock } = server
	const settings = await sock.fetchPrivacySettings()
	assert.deepEqual(settings, { last: 'all', online: 'all', readreceipts: 'all' })
	const before = server.sent.length
	assert.equal(await sock.fetchPrivacySettings(), settings, 'cached')
	assert.equal(server.sent.length, before, 'no second query without force')
	await sock.fetchPrivacySettings(true)
	assert.equal(server.sent.length, before + 1, 'force queries again')

	const setters = [
		['updateMessagesPrivacy', 'messages', 'contacts'],
		['updateCallPrivacy', 'calladd', 'known'],
		['updateLastSeenPrivacy', 'last', 'contact_blacklist'],
		['updateOnlinePrivacy', 'online', 'match_last_seen'],
		['updateProfilePicturePrivacy', 'profile', 'none'],
		['updateStatusPrivacy', 'status', 'contacts'],
		['updateReadReceiptsPrivacy', 'readreceipts', 'none'],
		['updateGroupsAddPrivacy', 'groupadd', 'contacts']
	]
	for (const [method, name, value] of setters) {
		const [, node] = await roundTrip(server, () => sock[method](value))
		assert.deepEqual(node.content[0].content[0].attrs, { name, value }, method)
		await rejectsWith(sock[method]('everyone'), 400, new RegExp(`Privacy '${name}' must be one of`))
	}
	assert.equal((await sock.fetchPrivacySettings()).readreceipts, 'none', 'a change updates the cached settings')

	const [, disappearing] = await roundTrip(server, () => sock.updateDefaultDisappearingMode(604_800))
	assert.deepEqual([disappearing.attrs.xmlns, disappearing.content[0].attrs.duration], ['disappearing_mode', '604800'])
	await rejectsWith(sock.updateDefaultDisappearingMode('week'), 400, /whole number/)
	await server.close()
	ok('fetchPrivacySettings and the eight privacy setters: categories, values, cache, 400; updateDefaultDisappearingMode')
}

// 2 profile
{
	const server = accountServer()
	const { sock } = server
	assert.equal(await sock.profilePictureUrl(ALICE), `https://pps.whatsapp.net/${ALICE}.jpg`)
	const high = server.sent.at(-1)
	assert.deepEqual([high.attrs.target, high.content[0].attrs.type], [ALICE, 'preview'])
	await sock.profilePictureUrl(GROUP, 'image')
	assert.equal(server.sent.at(-1).content[0].attrs.type, 'image')
	await rejectsWith(sock.profilePictureUrl(ALICE, 'large'), 400, /'preview' or 'image'/)
	await rejectsWith(sock.profilePictureUrl('alice'), 400, /not a jid/)

	const pixels = new Uint8Array(64 * 64 * 4).fill(200)
	const png = await Transformer.fromRgbaPixels(pixels, 64, 64).png()
	const [, own] = await roundTrip(server, () => sock.updateProfilePicture(ME_USER, png))
	assert.equal(own.attrs.target, undefined, 'your own picture has no target')
	assert.equal(own.content[0].attrs.type, 'image')
	assert.ok(own.content[0].content.length > 0, 'the picture is sent as JPEG bytes')
	const [, group] = await roundTrip(server, () => sock.updateProfilePicture(GROUP, png))
	assert.equal(group.attrs.target, GROUP)
	const [, removed] = await roundTrip(server, () => sock.removeProfilePicture(GROUP))
	assert.deepEqual([removed.attrs.target, removed.content], [GROUP, undefined])
	await rejectsWith(sock.removeProfilePicture(), 400, /no-jid/)

	const [, status] = await roundTrip(server, () => sock.updateProfileStatus('Building Baileys-Neo'))
	assert.equal(text(status.content[0].content), 'Building Baileys-Neo')
	await rejectsWith(sock.updateProfileStatus(42), 400)

	assert.deepEqual(await sock.fetchStatus(ALICE), [{ id: ALICE, status: { status: 'Busy building', setAt: new Date(1_700_000_000_000) } }])
	assert.deepEqual(await sock.fetchStatus(), [])
	await rejectsWith(sock.fetchStatus('alice'), 400)
	const [duration] = await sock.fetchDisappearingDuration(ALICE)
	assert.equal(duration.disappearing_mode.duration, 86400)
	assert.deepEqual(await sock.fetchDisappearingDuration(), [])
	await server.close()

	const unpaired = createMockServer({ registered: false })
	await rejectsWith(unpaired.sock.updateProfilePicture(ME_USER, png), 428)
	await unpaired.close()
	ok('profilePictureUrl, updateProfilePicture, removeProfilePicture, updateProfileStatus, fetchStatus, fetchDisappearingDuration')
}

// 3 blocklist and business profile
{
	const server = accountServer()
	const { sock } = server
	assert.deepEqual(await sock.fetchBlocklist(), [ALICE_LID])
	await sock.signalRepository.lidMapping.storeLIDPNMappings([{ lid: ALICE_LID, pn: ALICE }])
	const [, block] = await roundTrip(server, () => sock.updateBlockStatus(ALICE, 'block'))
	assert.deepEqual(block.content[0].attrs, { action: 'block', jid: ALICE_LID, pn_jid: ALICE }, 'blocks by LID, with the phone number')
	const [, unblock] = await roundTrip(server, () => sock.updateBlockStatus(ALICE_LID, 'unblock'))
	assert.deepEqual(unblock.content[0].attrs, { action: 'unblock', jid: ALICE_LID })
	await rejectsWith(sock.updateBlockStatus(ALICE, 'mute'), 400, /'block' or 'unblock'/)
	await rejectsWith(sock.updateBlockStatus('212699999999@s.whatsapp.net', 'block'), 400, /Unable to resolve LID/)
	await rejectsWith(sock.updateBlockStatus(GROUP, 'block'), 400, /Invalid jid/)

	const profile = await sock.getBusinessProfile(ALICE)
	assert.deepEqual(profile, {
		wid: ALICE,
		address: 'Casablanca',
		description: 'Fresh bread daily',
		website: ['https://bakery.example'],
		email: 'hello@bakery.example',
		category: 'Bakery',
		business_hours: { timezone: 'Africa/Casablanca', business_config: [{ day_of_week: 'mon', mode: 'open_24h' }] }
	})
	assert.equal(await sock.getBusinessProfile('212622222222@s.whatsapp.net'), undefined, 'not a business account')
	await rejectsWith(sock.getBusinessProfile(undefined), 400)
	await server.close()
	ok('fetchBlocklist, updateBlockStatus (LID and PN), getBusinessProfile')
}

// 4 chat modifications through app state
{
	const server = accountServer()
	const { sock } = server
	await rejectsWith(sock.chatModify({ archive: true, lastMessages: [] }, ALICE), 404, /App state key not present/)
	await withAppStateKey(server)
	const lastMessages = [{ key: { remoteJid: ALICE, id: 'LAST', fromMe: false }, messageTimestamp: 1_700_000_000 }]

	let events = await eventsOf(sock, ['chats.update'], () => sock.chatModify({ archive: true, lastMessages }, ALICE))
	assert.deepEqual([events.at(-1)[1][0].id, events.at(-1)[1][0].archived], [ALICE, true])
	assert.equal(patchesSent(server).at(-1)[0], 'regular_low')
	events = await eventsOf(sock, ['chats.update'], () => sock.chatModify({ pin: true }, ALICE))
	assert.equal(events.at(-1)[1][0].pinned > 0, true)
	events = await eventsOf(sock, ['chats.update'], () => sock.chatModify({ mute: 8 * 3600 * 1000 + Date.now() }, ALICE))
	assert.ok(events.at(-1)[1][0].muteEndTime > Date.now())
	await rejectsWith(sock.chatModify({ explode: true }, ALICE), 400, /not supported: explode/)

	events = await eventsOf(sock, ['messages.update'], () =>
		sock.star(ALICE, [{ id: 'S1', fromMe: true }, { id: 'S2', fromMe: false }], true)
	)
	const starred = events.flatMap(([, updates]) => updates).map(({ key, update }) => [key.id, update.starred])
	assert.deepEqual(starred.sort(), [['S1', true], ['S2', true]], 'every message is starred')
	assert.equal(patchesSent(server).filter(([name]) => name === 'regular_low').length >= 2, true)
	await rejectsWith(sock.star(ALICE, [], true), 400, /non-empty array/)

	events = await eventsOf(sock, ['creds.update'], () => sock.updateProfileName('Neo Bot'))
	assert.equal(events.find(([, update]) => update.me)[1].me.name, 'Neo Bot')
	assert.equal(patchesSent(server).at(-1)[0], 'critical_block')
	await rejectsWith(sock.updateProfileName(' '), 400)

	events = await eventsOf(sock, ['settings.update'], () => sock.updateDisableLinkPreviewsPrivacy(true))
	assert.deepEqual([events.at(-1)[1].setting, events.at(-1)[1].value.isPreviewsDisabled], ['disableLinkPreviews', true])

	events = await eventsOf(sock, ['contacts.upsert', 'contacts.update'], () => sock.addOrEditContact(ALICE, { fullName: 'Alice Benali', firstName: 'Alice' }))
	assert.ok(events.some(([, list]) => list.some((contact) => contact.name === 'Alice Benali')), 'the contact is emitted with its name')
	const contactPatches = patchesSent(server).length
	await sock.removeContact(ALICE)
	assert.equal(patchesSent(server).length, contactPatches + 1)
	assert.equal(patchesSent(server).at(-1)[1].mutations[0].operation, proto.SyncdMutation.SyncdOperation.REMOVE, 'removing a contact is a REMOVE mutation')
	await server.close()
	ok('chatModify (archive, pin, mute, 400), star every message, updateProfileName, updateDisableLinkPreviewsPrivacy, addOrEditContact, removeContact')
}

// 5 labels and quick replies
{
	const server = accountServer()
	const { sock } = server
	await withAppStateKey(server)
	let events = await eventsOf(sock, ['labels.edit'], () => sock.addLabel(ALICE, { id: '7', name: 'Customers', color: 3 }))
	assert.deepEqual([events[0][1].id, events[0][1].name, events[0][1].color], ['7', 'Customers', 3])
	await rejectsWith(sock.addLabel(ALICE, { name: 'No id' }), 400, /needs an id/)
	events = await eventsOf(sock, ['labels.association'], async () => {
		await sock.addChatLabel(ALICE, '7')
		await sock.removeChatLabel(ALICE, '7')
		await sock.addMessageLabel(ALICE, 'MSG1', '7')
		await sock.removeMessageLabel(ALICE, 'MSG1', '7')
	})
	assert.deepEqual(
		events.map(([, { type, association }]) => [type, association.type, association.labelId, association.messageId]),
		[
			['add', 'label_jid', '7', undefined],
			['remove', 'label_jid', '7', undefined],
			['add', 'label_message', '7', 'MSG1'],
			['remove', 'label_message', '7', 'MSG1']
		]
	)
	const before = patchesSent(server).length
	await sock.addOrEditQuickReply({ shortcut: 'hi', message: 'Hello, how can we help?', timestamp: '1700000000' })
	await sock.removeQuickReply(1_700_000_000)
	assert.equal(patchesSent(server).length, before + 2)
	assert.equal(patchesSent(server).at(-1)[0], 'regular')
	await rejectsWith(sock.removeQuickReply(), 400, /timestamp/)
	await server.close()
	ok('addLabel, addChatLabel, removeChatLabel, addMessageLabel, removeMessageLabel, addOrEditQuickReply, removeQuickReply')
}

// 6 resyncAppState, updateMemberLabel, utilities
{
	const server = accountServer()
	const { sock } = server
	await sock.resyncAppState(['regular', 'regular_low'], false)
	const synced = server.sent.filter((node) => node.attrs.xmlns === 'w:sync:app:state').map((node) => node.content[0].content[0].attrs.name)
	assert.deepEqual(synced, ['regular', 'regular_low'], 'one sync query per collection')
	await rejectsWith(sock.updateMemberLabel(ALICE, 'Admin'), 400, /group jid/)
	await rejectsWith(sock.updateMemberLabel(GROUP, 42), 400, /must be a string/)
	await server.close()

	assert.equal(getChatId({ remoteJid: ALICE, fromMe: false }), ALICE)
	assert.equal(getChatId({ remoteJid: '1700000000@broadcast', participant: ALICE, fromMe: false }), ALICE, 'a broadcast message belongs to its sender')
	assert.equal(getChatId({ remoteJid: 'status@broadcast', participant: ALICE }), 'status@broadcast')
	// Baileys-Neo (NABIL): getChatId reads keys of received messages, so a broken key is INVALID_STANZA (422)
	throwsWith(() => getChatId({}), 422, /missing remoteJid/)
	throwsWith(() => getChatId({ remoteJid: '1700000000@broadcast', fromMe: false }), 422, /missing participant/)

	const message = {}
	assert.deepEqual(getMessageLabelNodes(ALICE, { ai: true }, message), [{ tag: 'bot', attrs: { biz_bot: '1' } }])
	assert.ok(message.messageContextInfo.supportPayload, 'the AI icon needs the support payload')
	assert.deepEqual(getMessageLabelNodes(ALICE, {}, {}), [])
	throwsWith(() => getMessageLabelNodes(GROUP, { ai: true }, {}), 400, /only allowed in private chats/)

	const mismatch = new LTHashMismatchError('regular', 12)
	assert.ok(mismatch instanceof LTHashMismatchError && mismatch.code === 'APP_STATE_MISMATCH')
	assert.deepEqual([mismatch.name, mismatch.patchName, mismatch.version, statusOf(mismatch)], ['LTHashMismatchError', 'regular', 12, 422])
	ok('resyncAppState, updateMemberLabel, getChatId, getMessageLabelNodes, LTHashMismatchError')
}

console.log('ALL PASS account-api')
