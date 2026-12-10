// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// AI Groups: WhatsApp groups that host an AI bot participant (e.g. Meta AI).
// Adapted and extended for Neo systems (Rift validation, LID mapping, clean events).

import { Rift } from '../Rift/index.js'
import { generateMessageIDV2 } from '../Utils/index.js'
import { getGroupMetadataLidPnPairs } from '../Utils/lid-pn.js'
import { getBinaryNodeChild, getBinaryNodeChildren, jidEncode } from '../WABinary/index.js'
import { makeCommunitiesSocket } from './communities.js'
import { extractGroupMetadata } from './groups.js'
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

export const extractAIGroupMetadata = (result) => {
    const createNode = getBinaryNodeChild(result, 'create')
    const container = createNode && getBinaryNodeChild(createNode, 'group') ? createNode : result
    const metadata = extractGroupMetadata(container)
    const participants = metadata.participants || []
    return {
        ...metadata,
        isAIGroup: true,
        hasAiBot: participants.some((participant) => isAiBotJid(participant.id))
    }
}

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

    // The core layers already emit groups.upsert, groups.update and group-participants.update for
    // every w:gp2 notification. This listener adds only the ai-groups.* events, so a group change is
    // never announced twice, and it stays silent unless an AI bot is involved.
    const notificationGroupId = (attrs) =>
        typeof attrs.from === 'string'
            ? attrs.from
            : attrs.from?.$1?.user
                ? jidEncode(attrs.from.$1.user, 'g.us')
                : undefined

    sock.ws.on('CB:notification,w:gp2', async (node) => {
        const { attrs, content } = node
        if (!Array.isArray(content) || content.length === 0) return

        const inner = content[0]
        const tag = inner?.tag
        const groupId = notificationGroupId(attrs)
        if (!groupId) return

        if (tag === 'create') {
            try {
                const meta = await aiGroupMetadata(groupId)
                ev.emit('ai-groups.upsert', [meta])
            } catch (error) {
                logger?.warn({ error, groupId }, 'AI group: could not read metadata for a new group')
            }
        } else if (tag === 'promote' || tag === 'demote' || tag === 'remove' || tag === 'add') {
            const participants = getBinaryNodeChildren(inner, 'participant')
                .map((participant) => participant.attrs.jid)
                .filter((jid) => typeof jid === 'string')
            if (!participants.some(isAiBotJid)) return
            ev.emit('ai-groups.participants.update', {
                id: groupId,
                author: attrs.participant || '',
                participants,
                action: tag
            })
        } else if (tag === 'subject') {
            ev.emit('ai-groups.update', [{ id: groupId, subject: inner.attrs?.subject }])
        }
    })

    const aiGroupAddBot = async (jid, botUser = DEFAULT_AI_BOT_USER) => {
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
        return affected.map((participant) => ({
            status: participant.attrs.error || '200',
            jid: participant.attrs.jid
        }))
    }

    const aiGroupParticipantsUpdate = async (jid, participants, action) => {
        assertGroupJid('aiGroupParticipantsUpdate', jid)
        assertParticipants('aiGroupParticipantsUpdate', participants)
        assertOneOf('aiGroupParticipantsUpdate', 'action', action, PARTICIPANT_ACTIONS)
        const result = await aiGroupQuery(jid, 'set', [
            {
                tag: action,
                attrs: {},
                content: participants.map((participant) => ({ tag: 'participant', attrs: { jid: participant } }))
            }
        ])
        const affected = parseParticipantResults(result, undefined, action)
        return affected.map((participant) => ({
            status: participant.attrs.error || '200',
            jid: participant.attrs.jid,
            content: participant
        }))
    }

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
                    botResult = await aiGroupAddBot(meta.id, botUser)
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

        aiGroupAddBot,

        aiGroupRemoveBot: async (jid, botUser = DEFAULT_AI_BOT_USER) => {
            assertGroupJid('aiGroupRemoveBot', jid)
            if (typeof botUser !== 'string' || !botUser.trim()) {
                throw new Rift('INVALID_ARGUMENT', 'aiGroupRemoveBot: botUser must be a non-empty string (id without @bot)', {
                    operation: 'aiGroupRemoveBot',
                    field: 'botUser'
                })
            }
            const botJid = botUser.includes('@') ? botUser : `${botUser}@bot`
            // a bot jid is not a phone, LID or group jid, so it goes through its own stanza instead of
            // the participant validator, which only accepts the jid kinds WhatsApp allows there
            const result = await aiGroupQuery(jid, 'set', [
                {
                    tag: 'remove',
                    attrs: {},
                    content: [{ tag: 'participant', attrs: { jid: botJid } }]
                }
            ])
            const node = getBinaryNodeChild(result, 'remove')
            return getBinaryNodeChildren(node, 'participant').map((participant) => ({
                status: participant.attrs.error || '200',
                jid: participant.attrs.jid,
                content: participant
            }))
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

        aiGroupParticipantsUpdate,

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
    };
}
