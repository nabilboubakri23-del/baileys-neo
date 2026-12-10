// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// AI Groups: the socket methods that create a group with an AI bot, add and remove the bot,
// read the group, and every group action the layer exposes. Exercised against the mock server,
// with the stanza each method sends and what it returns.
import assert from 'node:assert/strict'
import { createMockServer } from './helpers/mock-server.mjs'
import { DEFAULT_AI_BOT_USER, isAiBotJid } from '../src/Socket/aigroups.js'

const ok = (label) => console.log(`ok ${label}`)
const GROUP = '120363000000000002@g.us'
const ALICE = '212611111111@s.whatsapp.net'
const BOT_JID = `${DEFAULT_AI_BOT_USER}@bot`
const text = (buffer) => Buffer.from(buffer).toString('utf8')

const groupNode = (id = GROUP, participants = []) => ({
	tag: 'group',
	attrs: { id: id.split('@')[0], subject: 'Neo AI', s_t: '1700000000', creation: '1690000000', creator: ALICE, size: String(2 + participants.length) },
	content: [
		{ tag: 'participant', attrs: { jid: ALICE, type: 'superadmin' } },
		...participants.map((jid) => ({ tag: 'participant', attrs: { jid } }))
	]
})

/** Answers every w:g2 iq the way the server does, and records the requests. */
const aiServer = ({ participants = [BOT_JID] } = {}) => {
	const requests = []
	const server = createMockServer({
		respond: (node) => {
			if (node.tag !== 'iq' || node.attrs.xmlns !== 'w:g2') return undefined
			const child = node.content?.[0]
			requests.push(node)
			switch (child.tag) {
				case 'query':
					return groupNode(node.attrs.to === '@g.us' ? GROUP : node.attrs.to, participants)
				case 'create':
					return { tag: 'create', attrs: {}, content: [groupNode(GROUP)] }
				case 'add':
				case 'remove':
				case 'promote':
				case 'demote':
					return { tag: child.tag, attrs: {}, content: child.content.map((p) => ({ tag: 'participant', attrs: p.attrs })) }
				case 'invite':
					if (child.attrs.code) return { tag: 'group', attrs: { jid: GROUP } }
					return { tag: 'invite', attrs: { code: node.attrs.type === 'set' ? 'NEWCODE' : 'CODE123' } }
				default:
					return null
			}
		}
	})
	return { ...server, requests, last: () => requests.at(-1).content[0] }
}

// 1 the constants and the bot JID test
assert.equal(DEFAULT_AI_BOT_USER, '867051314767696')
assert.equal(isAiBotJid(BOT_JID), true)
assert.equal(isAiBotJid(ALICE), false)
assert.equal(isAiBotJid(undefined), false)
ok('AI Groups: bot JID detection')

// 2 create: the create stanza carries the subject and participants, the bot is added, metadata is returned
{
	const server = aiServer()
	const { sock } = server
	const meta = await sock.aiGroupCreate('Neo AI', [ALICE], { ephemeralExpiration: 86400 })
	assert.equal(server.requests[0].attrs.to, '@g.us')
	assert.equal(server.requests[0].attrs.type, 'set')
	const create = server.requests[0].content[0]
	assert.equal(create.tag, 'create')
	assert.equal(create.attrs.subject, 'Neo AI')
	assert.ok(create.attrs.key, 'the create stanza carries a message key')
	assert.deepEqual(create.content.map((p) => p.attrs.jid), [ALICE])
	const linked = server.requests[0].content[1]
	assert.equal(linked.tag, 'linked_parent')
	const ephemeral = linked.content.find((node) => node.tag === 'ephemeral')
	assert.equal(ephemeral.attrs.expiration, '86400')
	assert.equal(text(linked.content.find((node) => node.tag === 'member_add_mode').content), 'all_member_add')
	assert.equal(meta.id, GROUP)
	assert.equal(meta.subject, 'Neo AI')
	assert.equal(meta.isAIGroup, true)
	assert.equal(meta.hasAiBot, false, 'the create answer comes before the bot is added')
	assert.ok(Array.isArray(meta.bot), 'autoAddBot returns the add results')
	assert.equal(meta.bot[0].jid, BOT_JID)
	assert.equal(meta.bot[0].status, '200')
	const addStanza = server.requests[1].content[0]
	assert.equal(addStanza.tag, 'add')
	assert.equal(addStanza.content[0].attrs.jid, BOT_JID)
	await server.close()
	ok('aiGroupCreate: create stanza, linked_parent settings, bot added')
}

// 3 create without the bot, and with a custom bot user
{
	const server = aiServer()
	const meta = await server.sock.aiGroupCreate('No bot', [], { autoAddBot: false })
	assert.equal(meta.bot, null)
	assert.equal(server.requests.length, 1, 'autoAddBot false sends no add stanza')
	await server.close()

	const custom = aiServer()
	const customMeta = await custom.sock.aiGroupCreate('Custom', [], { botUser: '999999999999' })
	assert.equal(customMeta.bot[0].jid, '999999999999@bot')
	await custom.close()
	ok('aiGroupCreate: autoAddBot off, custom bot user')
}

// 4 metadata, hasBot and listBots
{
	const server = aiServer()
	const meta = await server.sock.aiGroupMetadata(GROUP)
	assert.equal(server.last().tag, 'query')
	assert.equal(server.last().attrs.request, 'interactive')
	assert.equal(meta.id, GROUP)
	assert.equal(meta.hasAiBot, true)
	assert.equal(await server.sock.aiGroupHasBot(GROUP), true)
	const bots = await server.sock.aiGroupListBots(GROUP)
	assert.deepEqual(bots.map((bot) => bot.id), [BOT_JID])
	await server.close()

	const plain = aiServer({ participants: [] })
	assert.equal(await plain.sock.aiGroupHasBot(GROUP), false)
	assert.deepEqual(await plain.sock.aiGroupListBots(GROUP), [])
	await plain.close()
	ok('aiGroupMetadata, aiGroupHasBot, aiGroupListBots')
}

// 5 add and remove the bot
{
	const server = aiServer()
	const added = await server.sock.aiGroupAddBot(GROUP)
	assert.equal(server.last().tag, 'add')
	assert.deepEqual(added, [{ status: '200', jid: BOT_JID }])
	const removed = await server.sock.aiGroupRemoveBot(GROUP)
	assert.equal(server.last().tag, 'remove')
	assert.equal(removed[0].jid, BOT_JID)
	assert.equal(removed[0].status, '200')
	assert.ok(removed[0].content, 'the remove result keeps the participant node')
	await assert.rejects(() => server.sock.aiGroupAddBot(GROUP, '   '), (error) => error.statusCode === 400)
	await assert.rejects(() => server.sock.aiGroupAddBot('not-a-group'), (error) => error.statusCode === 400)
	await server.close()
	ok('aiGroupAddBot, aiGroupRemoveBot and their validation')
}

// 6 participants, subject, settings, ephemeral, leave
{
	const server = aiServer()
	const promoted = await server.sock.aiGroupParticipantsUpdate(GROUP, [ALICE], 'promote')
	assert.equal(server.last().tag, 'promote')
	assert.equal(promoted[0].jid, ALICE)
	await assert.rejects(() => server.sock.aiGroupParticipantsUpdate(GROUP, [ALICE], 'nope'), (error) => error.statusCode === 400)

	await server.sock.aiGroupUpdateSubject(GROUP, 'Renamed')
	assert.equal(server.last().tag, 'subject')
	assert.equal(text(server.last().content), 'Renamed')

	await server.sock.aiGroupSettingUpdate(GROUP, 'announcement')
	assert.equal(server.last().tag, 'announcement')
	await assert.rejects(() => server.sock.aiGroupSettingUpdate(GROUP, 'nope'), (error) => error.statusCode === 400)

	await server.sock.aiGroupToggleEphemeral(GROUP, 86400)
	assert.equal(server.last().tag, 'ephemeral')
	assert.equal(server.last().attrs.expiration, '86400')
	await server.sock.aiGroupToggleEphemeral(GROUP)
	assert.equal(server.last().tag, 'not_ephemeral')

	await server.sock.aiGroupLeave(GROUP)
	assert.equal(server.last().tag, 'leave')
	assert.equal(server.last().content[0].attrs.id, GROUP)
	await server.close()
	ok('aiGroupParticipantsUpdate, aiGroupUpdateSubject, aiGroupSettingUpdate, aiGroupToggleEphemeral, aiGroupLeave')
}

// 7 invite code, revoke and accept
{
	const server = aiServer()
	assert.equal(await server.sock.aiGroupInviteCode(GROUP), 'CODE123')
	assert.equal(server.last().tag, 'invite')
	assert.equal(server.last().attrs.code, undefined)
	assert.equal(await server.sock.aiGroupRevokeInvite(GROUP), 'NEWCODE')
	assert.equal(await server.sock.aiGroupAcceptInvite('https://chat.whatsapp.com/CODE123'), GROUP)
	assert.equal(server.last().attrs.code, 'CODE123', 'a pasted invite link is reduced to its code')
	await assert.rejects(() => server.sock.aiGroupAcceptInvite('  '), (error) => error.statusCode === 400)
	await server.close()
	ok('aiGroupInviteCode, aiGroupRevokeInvite, aiGroupAcceptInvite')
}

console.log('ALL PASS ai-groups (create, bot add/remove, metadata, group actions, invites)')
