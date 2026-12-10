// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { WAMessageStubType } from '../Types/index.js';
import { generateMessageID, generateMessageIDV2, unixTimestampSeconds } from '../Utils/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, getBinaryNodeChildString, jidEncode, jidNormalizedUser } from '../WABinary/index.js';
import { makeBusinessSocket } from './business.js';
import { assertExpiration, assertGroupJid, assertInviteMessage, assertOneOf, assertOptionalParticipants, assertParticipants, assertText, GROUP_SETTINGS, JOIN_APPROVAL_MODES, MEMBER_ADD_MODES, normalizeInviteCode, PARTICIPANT_ACTIONS, parseGroupParticipant, parseParticipantResults, REQUEST_ACTIONS } from './group-validation.js';
export const makeCommunitiesSocket = (config) => {
    const sock = makeBusinessSocket(config);
    const { logger } = config;
    const { authState, ev, query, upsertMessage } = sock;
    const communityQuery = async (jid, type, content) => query({
        tag: 'iq',
        attrs: {
            type,
            xmlns: 'w:g2',
            to: jid
        },
        content
    });
    /** Fetches a community's metadata from the server. */
    const communityMetadata = async (jid) => {
        assertGroupJid('communityMetadata', jid);
        const result = await communityQuery(jid, 'get', [{ tag: 'query', attrs: { request: 'interactive' } }]);
        return extractCommunityMetadata(result);
    };
    const communityFetchAllParticipating = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: '@g.us',
                xmlns: 'w:g2',
                type: 'get'
            },
            content: [
                {
                    tag: 'participating',
                    attrs: {},
                    content: [
                        { tag: 'participants', attrs: {} },
                        { tag: 'description', attrs: {} }
                    ]
                }
            ]
        });
        const data = {};
        // Baileys-Neo (NABIL): the server lists communities as <group> nodes with a <parent> child
        // under <groups>; an older <communities> list is still read when present
        const communitiesChild = getBinaryNodeChild(result, 'communities');
        const communityNodes = communitiesChild
            ? getBinaryNodeChildren(communitiesChild, 'community')
            : getBinaryNodeChildren(getBinaryNodeChild(result, 'groups'), 'group').filter(node => !!getBinaryNodeChild(node, 'parent'));
        if (communityNodes.length) {
            for (const communityNode of communityNodes) {
                const meta = extractCommunityMetadata({
                    tag: 'result',
                    attrs: {},
                    content: [communityNode]
                });
                data[meta.id] = meta;
            }
        }
        sock.ev.emit('groups.update', Object.values(data));
        return data;
    };
    async function parseGroupResult(node) {
        logger.trace({ node }, 'parseGroupResult');
        const groupNode = getBinaryNodeChild(node, 'group');
        if (groupNode) {
            try {
                logger.trace({ groupNode }, 'groupNode');
                const groupId = groupNode.attrs.id.includes('@') ? groupNode.attrs.id : `${groupNode.attrs.id}@g.us`;
                const metadata = await sock.groupMetadata(groupId);
                return metadata ? metadata : Optional.empty();
            }
            catch (error) {
                logger.warn({ err: error }, 'failed to parse community group metadata');
                return Optional.empty();
            }
        }
        return Optional.empty();
    }
    const Optional = {
        empty: () => null,
        of: (value) => (value !== null ? { value } : null)
    };
    sock.ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        if (attrs.type !== 'communities') {
            return;
        }
        await communityFetchAllParticipating();
        await sock.cleanDirtyBits('groups');
    });
    return {
        ...sock,
        communityMetadata,
        communityCreate: async (subject, body) => {
            assertText('communityCreate', 'subject', subject);
            if (body !== undefined && typeof body !== 'string') {
                throw new Rift('INVALID_ARGUMENT', 'communityCreate: description must be a string', { operation: 'communityCreate', field: 'description' });
            }
            const descriptionId = generateMessageID().substring(0, 12);
            const result = await communityQuery('@g.us', 'set', [
                {
                    tag: 'create',
                    attrs: { subject },
                    content: [
                        {
                            tag: 'description',
                            attrs: { id: descriptionId },
                            content: [
                                {
                                    tag: 'body',
                                    attrs: {},
                                    content: Buffer.from(body || '', 'utf-8')
                                }
                            ]
                        },
                        {
                            tag: 'parent',
                            attrs: { default_membership_approval_mode: 'request_required' }
                        },
                        {
                            tag: 'allow_non_admin_sub_group_creation',
                            attrs: {}
                        },
                        {
                            tag: 'create_general_chat',
                            attrs: {}
                        }
                    ]
                }
            ]);
            return await parseGroupResult(result);
        },
        communityCreateGroup: async (subject, participants, parentCommunityJid) => {
            assertText('communityCreateGroup', 'subject', subject);
            assertOptionalParticipants('communityCreateGroup', participants);
            assertGroupJid('communityCreateGroup', parentCommunityJid, 'parentCommunityJid');
            participants = participants || [];
            const key = generateMessageIDV2();
            const result = await communityQuery('@g.us', 'set', [
                {
                    tag: 'create',
                    attrs: {
                        subject,
                        key
                    },
                    content: [
                        ...participants.map(jid => ({
                            tag: 'participant',
                            attrs: { jid }
                        })),
                        { tag: 'linked_parent', attrs: { jid: parentCommunityJid } }
                    ]
                }
            ]);
            return await parseGroupResult(result);
        },
        communityLeave: async (id) => {
            assertGroupJid('communityLeave', id);
            await communityQuery('@g.us', 'set', [
                {
                    tag: 'leave',
                    attrs: {},
                    content: [{ tag: 'community', attrs: { id } }]
                }
            ]);
        },
        communityUpdateSubject: async (jid, subject) => {
            assertGroupJid('communityUpdateSubject', jid);
            assertText('communityUpdateSubject', 'subject', subject);
            await communityQuery(jid, 'set', [
                {
                    tag: 'subject',
                    attrs: {},
                    content: Buffer.from(subject, 'utf-8')
                }
            ]);
        },
        communityLinkGroup: async (groupJid, parentCommunityJid) => {
            assertGroupJid('communityLinkGroup', groupJid, 'groupJid');
            assertGroupJid('communityLinkGroup', parentCommunityJid, 'parentCommunityJid');
            await communityQuery(parentCommunityJid, 'set', [
                {
                    tag: 'links',
                    attrs: {},
                    content: [
                        {
                            tag: 'link',
                            attrs: { link_type: 'sub_group' },
                            content: [{ tag: 'group', attrs: { jid: groupJid } }]
                        }
                    ]
                }
            ]);
        },
        communityUnlinkGroup: async (groupJid, parentCommunityJid) => {
            assertGroupJid('communityUnlinkGroup', groupJid, 'groupJid');
            assertGroupJid('communityUnlinkGroup', parentCommunityJid, 'parentCommunityJid');
            await communityQuery(parentCommunityJid, 'set', [
                {
                    tag: 'unlink',
                    attrs: { unlink_type: 'sub_group' },
                    content: [{ tag: 'group', attrs: { jid: groupJid } }]
                }
            ]);
        },
        communityFetchLinkedGroups: async (jid) => {
            assertGroupJid('communityFetchLinkedGroups', jid);
            let communityJid = jid;
            let isCommunity = false;
            // Try to determine if it is a subgroup or a community
            const metadata = await sock.groupMetadata(jid);
            if (metadata.linkedParent) {
                // It is a subgroup, get the community jid
                communityJid = metadata.linkedParent;
            }
            else {
                // It is a community
                isCommunity = true;
            }
            // Fetch all subgroups of the community
            const result = await communityQuery(communityJid, 'get', [{ tag: 'sub_groups', attrs: {} }]);
            const linkedGroupsData = [];
            const subGroupsNode = getBinaryNodeChild(result, 'sub_groups');
            if (subGroupsNode) {
                const groupNodes = getBinaryNodeChildren(subGroupsNode, 'group');
                for (const groupNode of groupNodes) {
                    linkedGroupsData.push({
                        id: groupNode.attrs.id
                            ? groupNode.attrs.id.includes('@') ? groupNode.attrs.id : jidEncode(groupNode.attrs.id, 'g.us')
                            : undefined,
                        subject: groupNode.attrs.subject || '',
                        creation: groupNode.attrs.creation ? Number(groupNode.attrs.creation) : undefined,
                        owner: groupNode.attrs.creator ? jidNormalizedUser(groupNode.attrs.creator) : undefined,
                        size: groupNode.attrs.size ? Number(groupNode.attrs.size) : undefined
                    });
                }
            }
            return {
                communityJid,
                isCommunity,
                linkedGroups: linkedGroupsData
            };
        },
        communityRequestParticipantsList: async (jid) => {
            assertGroupJid('communityRequestParticipantsList', jid);
            const result = await communityQuery(jid, 'get', [
                {
                    tag: 'membership_approval_requests',
                    attrs: {}
                }
            ]);
            const node = getBinaryNodeChild(result, 'membership_approval_requests');
            const participants = getBinaryNodeChildren(node, 'membership_approval_request');
            return participants.map(v => v.attrs);
        },
        communityRequestParticipantsUpdate: async (jid, participants, action) => {
            assertGroupJid('communityRequestParticipantsUpdate', jid);
            assertParticipants('communityRequestParticipantsUpdate', participants);
            assertOneOf('communityRequestParticipantsUpdate', 'action', action, REQUEST_ACTIONS);
            const result = await communityQuery(jid, 'set', [
                {
                    tag: 'membership_requests_action',
                    attrs: {},
                    content: [
                        {
                            tag: action,
                            attrs: {},
                            content: participants.map(jid => ({
                                tag: 'participant',
                                attrs: { jid }
                            }))
                        }
                    ]
                }
            ]);
            const participantsAffected = parseParticipantResults(result, 'membership_requests_action', action);
            return participantsAffected.map(p => {
                return { status: p.attrs.error || '200', jid: p.attrs.jid };
            });
        },
        communityParticipantsUpdate: async (jid, participants, action) => {
            assertGroupJid('communityParticipantsUpdate', jid);
            assertParticipants('communityParticipantsUpdate', participants);
            assertOneOf('communityParticipantsUpdate', 'action', action, PARTICIPANT_ACTIONS);
            const result = await communityQuery(jid, 'set', [
                {
                    tag: action,
                    attrs: action === 'remove' ? { linked_groups: 'true' } : {},
                    content: participants.map(jid => ({
                        tag: 'participant',
                        attrs: { jid }
                    }))
                }
            ]);
            const participantsAffected = parseParticipantResults(result, undefined, action);
            return participantsAffected.map(p => {
                return { status: p.attrs.error || '200', jid: p.attrs.jid, content: p };
            });
        },
        communityUpdateDescription: async (jid, description) => {
            assertGroupJid('communityUpdateDescription', jid);
            if (description !== undefined && typeof description !== 'string') {
                throw new Rift('INVALID_ARGUMENT', 'communityUpdateDescription: description must be a string, or empty to remove it', { operation: 'communityUpdateDescription', field: 'description' });
            }
            const metadata = await communityMetadata(jid);
            const prev = metadata.descId ?? null;
            await communityQuery(jid, 'set', [
                {
                    tag: 'description',
                    attrs: {
                        ...(description ? { id: generateMessageID() } : { delete: 'true' }),
                        ...(prev ? { prev } : {})
                    },
                    content: description ? [{ tag: 'body', attrs: {}, content: Buffer.from(description, 'utf-8') }] : undefined
                }
            ]);
        },
        communityInviteCode: async (jid) => {
            assertGroupJid('communityInviteCode', jid);
            const result = await communityQuery(jid, 'get', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        communityRevokeInvite: async (jid) => {
            assertGroupJid('communityRevokeInvite', jid);
            const result = await communityQuery(jid, 'set', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        communityAcceptInvite: async (code) => {
            code = normalizeInviteCode('communityAcceptInvite', code);
            const results = await communityQuery('@g.us', 'set', [{ tag: 'invite', attrs: { code } }]);
            const result = getBinaryNodeChild(results, 'community') || getBinaryNodeChild(results, 'group');
            return result?.attrs.jid;
        },
        /**
         * revoke a v4 invite for someone
         * @param communityJid community jid
         * @param invitedJid jid of person you invited
         * @returns true if successful
         */
        communityRevokeInviteV4: async (communityJid, invitedJid) => {
            assertGroupJid('communityRevokeInviteV4', communityJid);
            assertParticipants('communityRevokeInviteV4', [invitedJid]);
            const result = await communityQuery(communityJid, 'set', [
                { tag: 'revoke', attrs: {}, content: [{ tag: 'participant', attrs: { jid: invitedJid } }] }
            ]);
            return !!result;
        },
        /**
         * accept a CommunityInviteMessage
         * @param key the key of the invite message, or optionally only provide the jid of the person who sent the invite
         * @param inviteMessage the message to accept
         */
        communityAcceptInviteV4: ev.createBufferedFunction(async (key, inviteMessage) => {
            key = typeof key === 'string' ? { remoteJid: key } : key;
            if (!key?.remoteJid) {
                throw new Rift('INVALID_ARGUMENT', 'communityAcceptInviteV4: key must be the invite message key or the inviter jid', { operation: 'communityAcceptInviteV4', field: 'key' });
            }
            assertInviteMessage('communityAcceptInviteV4', inviteMessage);
            const results = await communityQuery(inviteMessage.groupJid, 'set', [
                {
                    tag: 'accept',
                    attrs: {
                        code: inviteMessage.inviteCode,
                        expiration: String(inviteMessage.inviteExpiration ?? 0),
                        admin: key.remoteJid
                    }
                }
            ]);
            // if we have the full message key
            // update the invite message to be expired
            if (key.id) {
                // create new invite message that is expired
                inviteMessage = proto.Message.GroupInviteMessage.fromObject(inviteMessage);
                inviteMessage.inviteExpiration = 0;
                inviteMessage.inviteCode = '';
                ev.emit('messages.update', [
                    {
                        key,
                        update: {
                            message: {
                                groupInviteMessage: inviteMessage
                            }
                        }
                    }
                ]);
            }
            // generate the community add message
            await upsertMessage({
                key: {
                    remoteJid: inviteMessage.groupJid,
                    id: generateMessageIDV2(sock.user?.id),
                    fromMe: false,
                    participant: key.remoteJid // TODO: investigate if this makes any sense at all
                },
                messageStubType: WAMessageStubType.GROUP_PARTICIPANT_ADD,
                messageStubParameters: [JSON.stringify(authState.creds.me)],
                participant: key.remoteJid,
                messageTimestamp: unixTimestampSeconds()
            }, 'notify');
            return results.attrs.from;
        }),
        communityGetInviteInfo: async (code) => {
            code = normalizeInviteCode('communityGetInviteInfo', code);
            const results = await communityQuery('@g.us', 'get', [{ tag: 'invite', attrs: { code } }]);
            return extractCommunityMetadata(results);
        },
        communityToggleEphemeral: async (jid, ephemeralExpiration) => {
            assertGroupJid('communityToggleEphemeral', jid);
            assertExpiration('communityToggleEphemeral', ephemeralExpiration);
            const content = ephemeralExpiration
                ? { tag: 'ephemeral', attrs: { expiration: ephemeralExpiration.toString() } }
                : { tag: 'not_ephemeral', attrs: {} };
            await communityQuery(jid, 'set', [content]);
        },
        communitySettingUpdate: async (jid, setting) => {
            assertGroupJid('communitySettingUpdate', jid);
            assertOneOf('communitySettingUpdate', 'setting', setting, GROUP_SETTINGS);
            await communityQuery(jid, 'set', [{ tag: setting, attrs: {} }]);
        },
        communityMemberAddMode: async (jid, mode) => {
            assertGroupJid('communityMemberAddMode', jid);
            assertOneOf('communityMemberAddMode', 'mode', mode, MEMBER_ADD_MODES);
            await communityQuery(jid, 'set', [{ tag: 'member_add_mode', attrs: {}, content: mode }]);
        },
        communityJoinApprovalMode: async (jid, mode) => {
            assertGroupJid('communityJoinApprovalMode', jid);
            assertOneOf('communityJoinApprovalMode', 'mode', mode, JOIN_APPROVAL_MODES);
            await communityQuery(jid, 'set', [
                { tag: 'membership_approval_mode', attrs: {}, content: [{ tag: 'community_join', attrs: { state: mode } }] }
            ]);
        },
        communityFetchAllParticipating
    };
};
export const extractCommunityMetadata = (result) => {
    // Baileys-Neo (NABIL): a community is answered as <community> or, like any group, as <group>
    const community = getBinaryNodeChild(result, 'community') || getBinaryNodeChild(result, 'group');
    if (!community) {
        const errorNode = getBinaryNodeChild(result, 'error');
        if (errorNode) {
            throw Rift.server(errorNode, { operation: 'communityMetadata' });
        }
        throw new Rift('UNEXPECTED_RESPONSE', 'Invalid community metadata response: missing <community> or <group> node', { data: result, operation: 'communityMetadata' });
    }
    const descChild = getBinaryNodeChild(community, 'description');
    let desc;
    let descId;
    if (descChild) {
        desc = getBinaryNodeChildString(descChild, 'body');
        descId = descChild.attrs.id;
    }
    const communityId = community.attrs.id?.includes('@')
        ? community.attrs.id
        : jidEncode(community.attrs.id || '', 'g.us');
    const eph = getBinaryNodeChild(community, 'ephemeral')?.attrs.expiration;
    const memberAddMode = getBinaryNodeChildString(community, 'member_add_mode') === 'all_member_add';
    const metadata = {
        id: communityId,
        subject: community.attrs.subject || '',
        subjectOwner: community.attrs.s_o,
        subjectTime: Number(community.attrs.s_t || 0),
        size: community.attrs.size ? Number(community.attrs.size) : getBinaryNodeChildren(community, 'participant').length,
        creation: Number(community.attrs.creation || 0),
        owner: community.attrs.creator ? jidNormalizedUser(community.attrs.creator) : undefined,
        desc,
        descId,
        linkedParent: getBinaryNodeChild(community, 'linked_parent')?.attrs.jid || undefined,
        restrict: !!getBinaryNodeChild(community, 'locked'),
        announce: !!getBinaryNodeChild(community, 'announcement'),
        isCommunity: !!getBinaryNodeChild(community, 'parent'),
        isCommunityAnnounce: !!getBinaryNodeChild(community, 'default_sub_community') || !!getBinaryNodeChild(community, 'default_sub_group'),
        joinApprovalMode: !!getBinaryNodeChild(community, 'membership_approval_mode'),
        memberAddMode,
        participants: getBinaryNodeChildren(community, 'participant').map(parseGroupParticipant),
        ephemeralDuration: eph ? +eph : undefined,
        addressingMode: community.attrs.addressing_mode || getBinaryNodeChildString(community, 'addressing_mode')
    };
    return metadata;
};
