// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// AI Groups: WhatsApp groups that host an AI bot participant (e.g. Meta AI).
// Adapted and extended for Neo systems (Rift validation, LID mapping, clean events).

import { Rift } from '../Rift/index.js'
import { WAMessageAddressingMode } from '../Types/index.js'
import { generateMessageIDV2 } from '../Utils/index.js'
import { getGroupMetadataLidPnPairs } from '../Utils/lid-pn.js'
import {
	getBinaryNodeChild,
	getBinaryNodeChildren,
	getBinaryNodeChildString,
	jidEncode,
	jidNormalizedUser
} from '../WABinary/index.js'
import { makeCommunitiesSocket } from './communities.js'
import {
	assertExpiration,
	assertGroupJid,
	assertOneOf,
	assertOptionalParticipants,
	assertParticipants,
	assertText,
	GROUP_SETTINGS,
	normalizeInviteCode,
	parseGroupParticipant,
	parseParticipantResults,
	PARTICIPANT_ACTIONS
} from './group-validation.js'

/** Default Meta AI bot user id (without @bot). */
export const DEFAULT_AI_BOT_USER = '867051314767696'

/** Detect whether a participant JID is an AI bot (`…@bot`). */
export const isAiBotJid = (jid) => typeof jid === 'string' && jid.endsWith('@bot')

/**
 * Baileys-Neo AI Groups socket layer.
 * Sits above communities so every WASocket gets AI group APIs.
 */
export const makeAIGroupsSocket = (config) => {
	const sock = makeCommunitiesSocket(config)
	const { ev, query, signalRepository } = sock
	const logger = config.logger

	const learnLidPnPairs = async (pairs) => {
		if (!pairs?.length) return
		try {
			await signalRepository.lidMapping.storeLIDPNMappings(pairs)
			for (const pair of pairs) ev.emit('lid-mapping.update', pair)
		} catch (error) {
			logger?.warn({ error, count: pairs.length }, 'AI group: failed to store LID/PN pairs')
		}
	}

	const aiGroupQuery = async (jid, type, content) =>
		query({
			tag: 'iq',
			attrs: { type, xmlns: 'w:g2', to: jid },
			content
		})

	const aiGroupMetadata = async (jid) => {
		assertGroupJid('aiGroupMetadata', jid)
		const result = await aiGroupQuery(jid, 'get', [{ tag: 'query', attrs: { request: 'interactive' } }])
		const meta = extractAIGroupMetadata(result)
		await learnLidPnPairs(getGroupMetadataLidPnPairs(meta))
		return meta
	}

	sock.ws.on('CB:notification,w:gp2', async (node) => {
		const { attrs, content } = node
		if (!Array.isArray(content) || content.length === 0) return

		const inner = content[0]
		const tag = inner?.tag
		let groupId =
			typeof attrs.from === 'string'
				? attrs.from
				: attrs.from?.$1?.user
					? jidEncode(attrs.from.$1.user, 'g.us')
					: undefined

		if (!groupId) return

		if (tag === 'create') {
			try {
				const meta = await aiGroupMetadata(groupId)
				ev.emit('groups.upsert', [meta])
				ev.emit('ai-groups.upsert', [meta])
			} catch {
				const stub = { id: groupId, isAIGroup: true }
				ev.emit('groups.upsert', [stub])
				ev.emit('ai-groups.upsert', [stub])
			}
		} else if (tag === 'promote' || tag === 'demote' || tag === 'remove' || tag === 'add') {
			const participants = getBinaryNodeChildren(inner, 'participant')
				.map((p) => {
					const jid = p.attrs.jid
					if (typeof jid === 'string') return jid
					if (jid?.$1) {
						return jidEncode(jid.$1.user, jid.$1.server || 's.whatsapp.net')
					}
					return undefined
				})
				.filter((j) => typeof j === 'string')

			const update = {
				id: groupId,
				author: attrs.participant || '',
				participants,
				action: tag
			}
			ev.emit('group-participants.update', update)
			ev.emit('ai-groups.participants.update', update)
		} else if (tag === 'subject') {
			const subject = inner.attrs?.subject
			ev.emit('groups.update', [{ id: groupId, subject }])
			ev.emit('ai-groups.update', [{ id: groupId, subject }])
		}
	})

	return {
		...sock,

		aiGroupMetadata,

		aiGroupCreate: async (subject, participants = [], options = {}) => {
			assertText('aiGroupCreate', 'subject', subject)
			assertOptionalParticipants('aiGroupCreate', participants)
			if (participants && !Array.isArray(participants)) {
				throw new Rift('INVALID_ARGUMENT', 'aiGroupCreate: participants must be an array', {
					operation: 'aiGroupCreate',
					field: 'participants'
				})
			}

			const key = generateMessageIDV2()
			const {
				ephemeralExpiration = 86400,
				memberAddMode = 'all_member_add',
				memberShareGroupHistoryMode = 'all_member_share',
				memberLinkMode = 'all_member_link',
				autoAddBot = true,
				botUser = DEFAULT_AI_BOT_USER
			} = options

			assertExpiration('aiGroupCreate', ephemeralExpiration)

			const result = await aiGroupQuery('@g.us', 'set', [
				{
					tag: 'create',
					attrs: { subject, key },
					content: (participants || []).map((jid) => ({
						tag: 'participant',
						attrs: { jid }
					}))
				},
				{
					tag: 'linked_parent',
					attrs: {},
					content: [
						{ tag: 'ephemeral', attrs: { expiration: String(ephemeralExpiration) } },
						{
							tag: 'member_add_mode',
							attrs: {},
							content: Buffer.from(memberAddMode, 'utf-8')
						},
						{
							tag: 'member_share_group_history_mode',
							attrs: {},
							content: Buffer.from(memberShareGroupHistoryMode, 'utf-8')
						},
						{
							tag: 'member_link_mode',
							attrs: {},
							content: Buffer.from(memberLinkMode, 'utf-8')
						}
					]
				}
			])

			const meta = extractAIGroupMetadata(result)
			await learnLidPnPairs(getGroupMetadataLidPnPairs(meta))

			let botResult = null
			if (autoAddBot && meta?.id) {
				try {
					botResult = await sock.aiGroupAddBot(meta.id, botUser)
				} catch (err) {
					logger?.warn({ err, groupId: meta.id }, 'aiGroupCreate: autoAddBot failed (group still created)')
					botResult = { error: err, added: false }
				}
			}

			return {
				...meta,
				isAIGroup: true,
				bot: botResult
			}
		},

		aiGroupAddBot: async (jid, botUser = DEFAULT_AI_BOT_USER) => {
			assertGroupJid('aiGroupAddBot', jid)
			if (typeof botUser !== 'string' || !botUser.trim()) {
				throw new Rift('INVALID_ARGUMENT', 'aiGroupAddBot: botUser must be a non-empty string (id without @bot)', {
					operation: 'aiGroupAddBot',
					field: 'botUser'
				})
			}
			const botJid = botUser.includes('@') ? botUser : `${botUser}@bot`
			const result = await aiGroupQuery(jid, 'set', [
				{
					tag: 'add',
					attrs: {},
					content: [{ tag: 'participant', attrs: { jid: botJid } }]
				}
			])
			const node = getBinaryNodeChild(result, 'add')
			const affected = getBinaryNodeChildren(node, 'participant')
			return affected.map((p) => ({
				status: p.attrs.error || '200',
				jid: p.attrs.jid
			}))
		},

		aiGroupRemoveBot: async (jid, botUser = DEFAULT_AI_BOT_USER) => {
			assertGroupJid('aiGroupRemoveBot', jid)
			const botJid = botUser.includes('@') ? botUser : `${botUser}@bot`
			return sock.aiGroupParticipantsUpdate(jid, [botJid], 'remove')
		},

		aiGroupLeave: async (id) => {
			assertGroupJid('aiGroupLeave', id)
			await aiGroupQuery('@g.us', 'set', [
				{
					tag: 'leave',
					attrs: {},
					content: [{ tag: 'group', attrs: { id } }]
				}
			])
		},

		aiGroupParticipantsUpdate: async (jid, participants, action) => {
			assertGroupJid('aiGroupParticipantsUpdate', jid)
			assertParticipants('aiGroupParticipantsUpdate', participants)
			assertOneOf('aiGroupParticipantsUpdate', 'action', action, PARTICIPANT_ACTIONS)
			const result = await aiGroupQuery(jid, 'set', [
				{
					tag: action,
					attrs: {},
					content: participants.map((p) => ({ tag: 'participant', attrs: { jid: p } }))
				}
			])
			const affected = parseParticipantResults(result, undefined, action)
			return affected.map((p) => ({
				status: p.attrs.error || '200',
				jid: p.attrs.jid,
				content: p
			}))
		},

		aiGroupUpdateSubject: async (jid, subject) => {
			assertGroupJid('aiGroupUpdateSubject', jid)
			assertText('aiGroupUpdateSubject', 'subject', subject)
			await aiGroupQuery(jid, 'set', [
				{
					tag: 'subject',
					attrs: {},
					content: Buffer.from(subject, 'utf-8')
				}
			])
		},

		aiGroupInviteCode: async (jid) => {
			assertGroupJid('aiGroupInviteCode', jid)
			const result = await aiGroupQuery(jid, 'get', [{ tag: 'invite', attrs: {} }])
			const inviteNode = getBinaryNodeChild(result, 'invite')
			return inviteNode?.attrs.code
		},

		aiGroupRevokeInvite: async (jid) => {
			assertGroupJid('aiGroupRevokeInvite', jid)
			const result = await aiGroupQuery(jid, 'set', [{ tag: 'invite', attrs: {} }])
			const inviteNode = getBinaryNodeChild(result, 'invite')
			return inviteNode?.attrs.code
		},

		aiGroupAcceptInvite: async (code) => {
			code = normalizeInviteCode('aiGroupAcceptInvite', code)
			const results = await aiGroupQuery('@g.us', 'set', [{ tag: 'invite', attrs: { code } }])
			const result = getBinaryNodeChild(results, 'group')
			return result?.attrs.jid
		},

		aiGroupSettingUpdate: async (jid, setting) => {
			assertGroupJid('aiGroupSettingUpdate', jid)
			assertOneOf('aiGroupSettingUpdate', 'setting', setting, GROUP_SETTINGS)
			await aiGroupQuery(jid, 'set', [{ tag: setting, attrs: {} }])
		},

		aiGroupToggleEphemeral: async (jid, ephemeralExpiration) => {
			assertGroupJid('aiGroupToggleEphemeral', jid)
			assertExpiration('aiGroupToggleEphemeral', ephemeralExpiration ?? 0)
			const content = ephemeralExpiration
				? { tag: 'ephemeral', attrs: { expiration: String(ephemeralExpiration) } }
				: { tag: 'not_ephemeral', attrs: {} }
			await aiGroupQuery(jid, 'set', [content])
		},

		aiGroupHasBot: async (jid) => {
			const meta = await aiGroupMetadata(jid)
			return (meta.participants || []).some((p) => isAiBotJid(p.id))
		},

		aiGroupListBots: async (jid) => {
			const meta = await aiGroupMetadata(jid)
			return (meta.participants || []).filter((p) => isAiBotJid(p.id))
		}
	}
}

export const extractAIGroupMetadata = (result) => {
	const createNode = getBinaryNodeChild(result, 'create')
	const group =
		getBinaryNodeChild(createNode || result, 'group') || getBinaryNodeChild(result, 'group')

	if (!group) {
		const errorNode = getBinaryNodeChild(result, 'error')
		if (errorNode) {
			throw Rift.server(errorNode, { operation: 'aiGroupMetadata' })
		}
		throw new Rift('UNEXPECTED_RESPONSE', 'Invalid AI group metadata: missing <group> node', {
			data: result,
			operation: 'aiGroupMetadata'
		})
	}

	if (!group.attrs.id) {
		throw new Rift('UNEXPECTED_RESPONSE', 'Invalid AI group metadata: missing group id', {
			data: group,
			operation: 'aiGroupMetadata'
		})
	}

	const descChild = getBinaryNodeChild(group, 'description')
	let desc
	let descId
	let descOwner
	let descOwnerPn
	let descTime
	if (descChild) {
		desc = getBinaryNodeChildString(descChild, 'body')
		descOwner = descChild.attrs.participant
			? jidNormalizedUser(descChild.attrs.participant)
			: undefined
		descOwnerPn = descChild.attrs.participant_pn
			? jidNormalizedUser(descChild.attrs.participant_pn)
			: undefined
		descTime = +(descChild.attrs.t ?? 0)
		descId = descChild.attrs.id
	}

	const rawId = group.attrs.id ?? ''
	const groupId = rawId.includes('@') ? rawId : jidEncode(rawId, 'g.us')
	const eph = getBinaryNodeChild(group, 'ephemeral')?.attrs.expiration
	const participants = getBinaryNodeChildren(group, 'participant').map(parseGroupParticipant)
	const hasBot = participants.some((p) => isAiBotJid(p.id))

	return {
		id: groupId,
		subject: group.attrs.subject ?? '',
		subjectTime: +(group.attrs.s_t ?? 0),
		creation: +(group.attrs.creation ?? 0),
		owner: group.attrs.creator ? jidNormalizedUser(group.attrs.creator) : undefined,
		size: group.attrs.size ? +group.attrs.size : participants.length,
		desc,
		descId,
		descOwner,
		descOwnerPn,
		descTime: descTime ?? 0,
		addressingMode:
			group.attrs.addressing_mode === 'lid'
				? WAMessageAddressingMode.LID
				: WAMessageAddressingMode.PN,
		participants,
		ephemeralDuration: eph ? +eph : undefined,
		isAIGroup: true,
		hasAiBot: hasBot
	}
}
