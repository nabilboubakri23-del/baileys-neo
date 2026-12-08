// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 3: the Groups category (groups and communities). Every API in docs/api/groups.md
// is exercised here against the mock WhatsApp server, with the stanza it sends, what it returns
// and its errors.
import assert from 'node:assert/strict'
import { createMockServer } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
const rejectsWith = (promise, statusCode, pattern) =>
	assert.rejects(promise, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})

const GROUP = '120363000000000002@g.us'
const COMMUNITY = '120363000000000009@g.us'
const ALICE = '212611111111@s.whatsapp.net'
const BOB = '212622222222@s.whatsapp.net'
const ALICE_LID = '100000000011@lid'
const text = (buffer) => Buffer.from(buffer).toString('utf8')

/** A <group> node as the server sends it. */
const groupNode = (id = GROUP, extra = []) => ({
	tag: 'group',
	attrs: { id: id.split('@')[0], subject: 'Neo Team', s_o: ALICE, s_t: '1700000000', creation: '1690000000', creator: ALICE, size: '2', addressing_mode: 'lid' },
	content: [
		{ tag: 'description', attrs: { id: 'DESC1', participant: ALICE, t: '1700000100' }, content: [{ tag: 'body', attrs: {}, content: Buffer.from('About us') }] },
		{ tag: 'participant', attrs: { jid: ALICE_LID, phone_number: ALICE, type: 'superadmin' } },
		{ tag: 'participant', attrs: { jid: BOB, lid: '100000000022@lid' } },
		{ tag: 'ephemeral', attrs: { expiration: '86400' } },
		{ tag: 'announcement', attrs: {} },
		...extra
	]
})

/**
 * Answers every w:g2 query the way the server does, and records each request.
 * `overrides[tag]` replaces the answer for a request whose first child has that tag.
 */
const groupServer = (overrides = {}) => {
	const requests = []
	const server = createMockServer({
		respond: (node) => {
			if (node.tag !== 'iq' || node.attrs.xmlns !== 'w:g2') return undefined
			const child = node.content?.[0]
			requests.push(node)
			if (overrides[child.tag]) return overrides[child.tag](node, child)
			switch (child.tag) {
				case 'query':
				case 'create':
					return groupNode(node.attrs.to === '@g.us' ? GROUP : node.attrs.to)
				case 'participating':
					return { tag: 'groups', attrs: {}, content: [groupNode(GROUP), groupNode(COMMUNITY, [{ tag: 'parent', attrs: {} }])] }
				case 'invite':
					if (child.attrs.code && node.attrs.type === 'get') return groupNode(GROUP)
					if (child.attrs.code) return { tag: 'group', attrs: { jid: GROUP } }
					return { tag: 'invite', attrs: { code: node.attrs.type === 'set' ? 'NEWCODE' : 'CODE123' } }
				case 'membership_approval_requests':
					return { tag: 'membership_approval_requests', attrs: {}, content: [{ tag: 'membership_approval_request', attrs: { jid: ALICE, request_time: '1700000200' } }] }
				case 'membership_requests_action': {
					const action = child.content[0]
					return { tag: 'membership_requests_action', attrs: {}, content: [{ tag: action.tag, attrs: {}, content: action.content.map((p) => ({ tag: 'participant', attrs: p.attrs })) }] }
				}
				case 'add':
				case 'remove':
				case 'promote':
				case 'demote':
					return { tag: child.tag, attrs: {}, content: child.content.map((p, index) => ({ tag: 'participant', attrs: index === 1 ? { ...p.attrs, error: '403' } : p.attrs })) }
				case 'sub_groups':
					return { tag: 'sub_groups', attrs: {}, content: [{ tag: 'group', attrs: { id: '120363000000000003', subject: 'Announcements', creation: '1690000001', creator: ALICE, size: '40' } }] }
				case 'accept':
					return { tag: 'iq', attrs: { type: 'result', from: GROUP } }
				default:
					return null
			}
		}
	})
	return { ...server, requests, last: () => requests.at(-1).content[0] }
}

// 1 metadata: groupMetadata, groupFetchAllParticipating
{
	const server = groupServer()
	const { sock } = server
	const metadata = await sock.groupMetadata(GROUP)
	assert.equal(server.requests[0].attrs.to, GROUP)
	assert.equal(server.last().attrs.request, 'interactive')
	assert.deepEqual(
		[metadata.id, metadata.subject, metadata.owner, metadata.size, metadata.desc, metadata.descId, metadata.ephemeralDuration, metadata.announce, metadata.restrict, metadata.addressingMode],
		[GROUP, 'Neo Team', ALICE, 2, 'About us', 'DESC1', 86400, true, false, 'lid']
	)
	assert.deepEqual(metadata.participants[0], { id: ALICE_LID, phoneNumber: ALICE, lid: undefined, username: undefined, admin: 'superadmin' })
	assert.deepEqual(metadata.participants[1], { id: BOB, phoneNumber: undefined, lid: '100000000022@lid', username: undefined, admin: null })
	await rejectsWith(sock.groupMetadata(ALICE), 400, /group jid/)

	const updates = []
	sock.ev.on('groups.update', (list) => updates.push(...list))
	const all = await sock.groupFetchAllParticipating()
	assert.deepEqual(Object.keys(all).sort(), [GROUP, COMMUNITY].sort())
	assert.equal(all[COMMUNITY].isCommunity, true)
	await server.flush()
	assert.equal(updates.length, 2, 'groups.update emitted for each group')
	await server.close()

	const failing = groupServer({ query: () => ({ tag: 'iq', attrs: { type: 'error' }, content: [{ tag: 'error', attrs: { code: '404', text: 'item-not-found' } }] }) })
	await rejectsWith(failing.sock.groupMetadata(GROUP), 404, /item-not-found/)
	await failing.close()
	const malformed = groupServer({ query: () => ({ tag: 'nothing', attrs: {} }) })
	await rejectsWith(malformed.sock.groupMetadata(GROUP), 422, /missing <group>/)
	await malformed.close()
	ok('groupMetadata and groupFetchAllParticipating: parsed metadata, LID and PN, 400, server errors, 422')
}

// 2 create, leave, subject, description
{
	const server = groupServer()
	const { sock } = server
	const created = await sock.groupCreate('Neo Team', [ALICE, BOB])
	const create = server.last()
	assert.equal(server.requests.at(-1).attrs.to, '@g.us')
	assert.equal(create.attrs.subject, 'Neo Team')
	assert.match(create.attrs.key, /^3EB0/)
	assert.deepEqual(create.content.map((p) => p.attrs.jid), [ALICE, BOB])
	assert.equal(created.id, GROUP)
	await sock.groupCreate('Alone')
	assert.equal((server.last().content || []).length, 0, 'a group can be created with no one else')
	await rejectsWith(sock.groupCreate('', [ALICE]), 400, /subject/)
	await rejectsWith(sock.groupCreate('Team', ['alice']), 400, /not a user jid: alice/)

	await sock.groupLeave(GROUP)
	assert.deepEqual([server.last().tag, server.last().content[0].attrs.id], ['leave', GROUP])
	await rejectsWith(sock.groupLeave('nope'), 400)

	await sock.groupUpdateSubject(GROUP, 'New name')
	assert.deepEqual([server.last().tag, text(server.last().content)], ['subject', 'New name'])
	await rejectsWith(sock.groupUpdateSubject(GROUP, '  '), 400, /subject/)

	await sock.groupUpdateDescription(GROUP, 'Our rules')
	const description = server.last()
	assert.equal(description.attrs.prev, 'DESC1', 'the previous description id is sent')
	assert.match(description.attrs.id, /^3EB0/)
	assert.equal(text(description.content[0].content), 'Our rules')
	await sock.groupUpdateDescription(GROUP)
	assert.equal(server.last().attrs.delete, 'true', 'no description removes it')
	await rejectsWith(sock.groupUpdateDescription(GROUP, 42), 400, /description/)
	await server.close()
	ok('groupCreate, groupLeave, groupUpdateSubject, groupUpdateDescription: stanzas and 400s')
}

// 3 participants and join requests
{
	const server = groupServer()
	const { sock } = server
	for (const action of ['add', 'remove', 'promote', 'demote']) {
		const result = await sock.groupParticipantsUpdate(GROUP, [ALICE, BOB], action)
		assert.equal(server.last().tag, action)
		assert.deepEqual(result.map(({ jid, status }) => [jid, status]), [[ALICE, '200'], [BOB, '403']], `${action}: status per participant`)
	}
	await rejectsWith(sock.groupParticipantsUpdate(GROUP, [ALICE], 'kick'), 400, /'add', 'remove', 'promote', 'demote'/)
	await rejectsWith(sock.groupParticipantsUpdate(GROUP, [], 'add'), 400, /non-empty array/)

	const requests = await sock.groupRequestParticipantsList(GROUP)
	assert.deepEqual(requests, [{ jid: ALICE, request_time: '1700000200' }])
	const approved = await sock.groupRequestParticipantsUpdate(GROUP, [ALICE], 'approve')
	assert.deepEqual(approved, [{ status: '200', jid: ALICE }])
	assert.equal(server.last().content[0].tag, 'approve')
	await rejectsWith(sock.groupRequestParticipantsUpdate(GROUP, [ALICE], 'accept'), 400, /'approve', 'reject'/)
	await server.close()
	ok('groupParticipantsUpdate, groupRequestParticipantsList, groupRequestParticipantsUpdate')
}

// 4 invites
{
	const server = groupServer()
	const { sock } = server
	assert.equal(await sock.groupInviteCode(GROUP), 'CODE123')
	assert.equal(await sock.groupRevokeInvite(GROUP), 'NEWCODE')
	assert.equal(await sock.groupAcceptInvite('https://chat.whatsapp.com/AbCdEf123'), GROUP)
	assert.equal(server.last().attrs.code, 'AbCdEf123', 'a link is reduced to its code')
	const info = await sock.groupGetInviteInfo('AbCdEf123')
	assert.equal(info.subject, 'Neo Team')
	await rejectsWith(sock.groupAcceptInvite('not a code!'), 400, /invite code or link/)
	assert.equal(await sock.groupRevokeInviteV4(GROUP, ALICE), true)
	assert.deepEqual([server.last().tag, server.last().content[0].attrs.jid], ['revoke', ALICE])

	const updates = []
	sock.ev.on('messages.update', (list) => updates.push(...list))
	const invite = { groupJid: GROUP, inviteCode: 'V4CODE', inviteExpiration: 1_800_000_000, groupName: 'Neo Team' }
	const joined = await sock.groupAcceptInviteV4({ remoteJid: ALICE, id: 'INVITE-MSG', fromMe: false }, invite)
	assert.equal(joined, GROUP)
	assert.deepEqual(server.last().attrs, { code: 'V4CODE', expiration: '1800000000', admin: ALICE })
	await new Promise((resolve) => setTimeout(resolve, 150)) // buffered events flush after 100 ms
	const used = updates.find((entry) => entry.key.id === 'INVITE-MSG')
	assert.equal(used.update.message.groupInviteMessage.inviteCode, '', 'the invite message is marked used')
	await sock.groupAcceptInviteV4(ALICE, { groupJid: GROUP, inviteCode: 'V4CODE' })
	assert.equal(server.last().attrs.expiration, '0', 'an invite without expiration does not throw')
	await rejectsWith(sock.groupAcceptInviteV4(ALICE, { groupJid: GROUP }), 400, /no invite code/)
	await rejectsWith(sock.groupAcceptInviteV4(undefined, invite), 400, /inviter jid/)
	await server.close()
	ok('groupInviteCode, groupRevokeInvite, groupAcceptInvite, groupGetInviteInfo, groupRevokeInviteV4, groupAcceptInviteV4')
}

// 5 settings
{
	const server = groupServer()
	const { sock } = server
	await sock.groupToggleEphemeral(GROUP, 604_800)
	assert.deepEqual([server.last().tag, server.last().attrs.expiration], ['ephemeral', '604800'])
	await sock.groupToggleEphemeral(GROUP, 0)
	assert.equal(server.last().tag, 'not_ephemeral')
	await rejectsWith(sock.groupToggleEphemeral(GROUP, -1), 400, /whole number/)
	for (const setting of ['announcement', 'not_announcement', 'locked', 'unlocked']) {
		await sock.groupSettingUpdate(GROUP, setting)
		assert.equal(server.last().tag, setting)
	}
	await rejectsWith(sock.groupSettingUpdate(GROUP, 'admins_only'), 400, /setting must be one of/)
	await sock.groupMemberAddMode(GROUP, 'all_member_add')
	assert.deepEqual([server.last().tag, text(server.last().content)], ['member_add_mode', 'all_member_add'])
	await rejectsWith(sock.groupMemberAddMode(GROUP, 'everyone'), 400)
	await sock.groupJoinApprovalMode(GROUP, 'on')
	assert.deepEqual([server.last().content[0].tag, server.last().content[0].attrs.state], ['group_join', 'on'])
	await rejectsWith(sock.groupJoinApprovalMode(GROUP, true), 400)
	await server.close()
	ok('groupToggleEphemeral, groupSettingUpdate, groupMemberAddMode, groupJoinApprovalMode')
}

// 6 communities: metadata, create, structure
{
	const community = (node) => groupNode(node.attrs.to === '@g.us' ? COMMUNITY : node.attrs.to, [{ tag: 'parent', attrs: {} }])
	const server = groupServer({ query: community })
	const { sock } = server
	const metadata = await sock.communityMetadata(COMMUNITY)
	assert.deepEqual([metadata.id, metadata.isCommunity, metadata.size, metadata.desc], [COMMUNITY, true, 2, 'About us'], 'a community answered as <group> is read')
	assert.equal(metadata.participants[0].phoneNumber, ALICE, 'community participants carry PN and LID')
	await rejectsWith(sock.communityMetadata('x'), 400)

	const all = await sock.communityFetchAllParticipating()
	assert.deepEqual(Object.keys(all), [COMMUNITY], 'only groups with a parent node are communities')

	const created = await sock.communityCreate('Neo Community', 'Welcome')
	const create = server.requests.find((request) => request.content[0].tag === 'create').content[0]
	assert.equal(create.attrs.subject, 'Neo Community')
	assert.deepEqual(create.content.map((child) => child.tag), ['description', 'parent', 'allow_non_admin_sub_group_creation', 'create_general_chat'])
	assert.equal(text(create.content[0].content[0].content), 'Welcome')
	assert.equal(created.id, GROUP)
	await rejectsWith(sock.communityCreate(''), 400, /subject/)

	await sock.communityCreateGroup('Sub group', [ALICE], COMMUNITY)
	const createGroup = server.requests.filter((request) => request.content[0].tag === 'create').at(-1).content[0]
	assert.deepEqual(createGroup.content.map((child) => [child.tag, child.attrs.jid]), [['participant', ALICE], ['linked_parent', COMMUNITY]])
	await rejectsWith(sock.communityCreateGroup('Sub', [ALICE], 'nope'), 400, /parentCommunityJid/)

	await sock.communityLinkGroup(GROUP, COMMUNITY)
	assert.deepEqual([server.requests.at(-1).attrs.to, server.last().tag, server.last().content[0].content[0].attrs.jid], [COMMUNITY, 'links', GROUP])
	await sock.communityUnlinkGroup(GROUP, COMMUNITY)
	assert.deepEqual([server.last().tag, server.last().attrs.unlink_type], ['unlink', 'sub_group'])
	await rejectsWith(sock.communityLinkGroup('x', COMMUNITY), 400, /groupJid/)

	const linked = await sock.communityFetchLinkedGroups(COMMUNITY)
	assert.deepEqual(linked, {
		communityJid: COMMUNITY,
		isCommunity: true,
		linkedGroups: [{ id: '120363000000000003@g.us', subject: 'Announcements', creation: 1690000001, owner: ALICE, size: 40 }]
	})
	await sock.communityLeave(COMMUNITY)
	assert.deepEqual([server.last().tag, server.last().content[0].attrs.id], ['leave', COMMUNITY])
	await sock.communityUpdateSubject(COMMUNITY, 'Renamed')
	assert.equal(text(server.last().content), 'Renamed')
	await sock.communityUpdateDescription(COMMUNITY, 'New rules')
	assert.equal(server.last().attrs.prev, 'DESC1')
	await server.close()
	ok('communityMetadata, communityFetchAllParticipating, communityCreate, communityCreateGroup, link, unlink, linked groups, leave, subject, description')
}

// 7 communities: members, invites, settings
{
	const server = groupServer({ invite: (node, child) => (child.attrs.code && node.attrs.type === 'set' ? { tag: 'group', attrs: { jid: COMMUNITY } } : child.attrs.code ? groupNode(COMMUNITY, [{ tag: 'parent', attrs: {} }]) : { tag: 'invite', attrs: { code: 'COMMCODE' } }) })
	const { sock } = server
	const removed = await sock.communityParticipantsUpdate(COMMUNITY, [ALICE], 'remove')
	assert.equal(server.last().attrs.linked_groups, 'true', 'removing from a community removes from its groups')
	assert.deepEqual(removed.map(({ jid, status }) => [jid, status]), [[ALICE, '200']])
	await rejectsWith(sock.communityParticipantsUpdate(COMMUNITY, [ALICE], 'ban'), 400)
	assert.deepEqual(await sock.communityRequestParticipantsList(COMMUNITY), [{ jid: ALICE, request_time: '1700000200' }])
	assert.deepEqual(await sock.communityRequestParticipantsUpdate(COMMUNITY, [ALICE], 'reject'), [{ status: '200', jid: ALICE }])
	assert.equal(await sock.communityInviteCode(COMMUNITY), 'COMMCODE')
	assert.equal(await sock.communityRevokeInvite(COMMUNITY), 'COMMCODE')
	assert.equal(await sock.communityAcceptInvite('chat.whatsapp.com/CommCode1'), COMMUNITY, 'a <group> answer is read')
	assert.equal((await sock.communityGetInviteInfo('CommCode1')).isCommunity, true)
	assert.equal(await sock.communityRevokeInviteV4(COMMUNITY, ALICE), true)
	assert.equal(await sock.communityAcceptInviteV4(ALICE, { groupJid: COMMUNITY, inviteCode: 'C4', inviteExpiration: 0 }), GROUP)
	await rejectsWith(sock.communityAcceptInviteV4(ALICE, null), 400, /groupInviteMessage/)
	await sock.communityToggleEphemeral(COMMUNITY, 86_400)
	assert.equal(server.last().attrs.expiration, '86400')
	await sock.communitySettingUpdate(COMMUNITY, 'locked')
	assert.equal(server.last().tag, 'locked')
	await sock.communityMemberAddMode(COMMUNITY, 'admin_add')
	assert.equal(text(server.last().content), 'admin_add')
	await sock.communityJoinApprovalMode(COMMUNITY, 'off')
	assert.deepEqual([server.last().content[0].tag, server.last().content[0].attrs.state], ['community_join', 'off'])
	await rejectsWith(sock.communityToggleEphemeral(COMMUNITY, 'week'), 400)
	await rejectsWith(sock.communitySettingUpdate(COMMUNITY, 'open'), 400)
	await rejectsWith(sock.communityMemberAddMode(COMMUNITY, 'x'), 400)
	await rejectsWith(sock.communityJoinApprovalMode(COMMUNITY, 'x'), 400)
	await server.close()
	ok('communityParticipantsUpdate, join requests, invites, V4 invites, ephemeral, settings, add mode, join approval')
}

console.log('ALL PASS groups-api')
