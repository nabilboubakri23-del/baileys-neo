// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
import { QueryIds, XWAPaths } from '../Types/index.js';
import { generateProfilePicture } from '../Utils/messages-media.js';
import { getBinaryNodeChild, isJidNewsletter, isLidUser, isPnUser } from '../WABinary/index.js';
import { makeGroupsSocket } from './groups.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
/** Query id of the list of followed channels (not in QueryIds upstream). */
const SUBSCRIBED_QUERY_ID = '6388546374527196';
const parseNewsletterCreateResponse = (response) => {
    const { id, thread_metadata: thread = {}, viewer_metadata: viewer = {} } = response || {};
    if (!id) {
        throw new Rift('UNEXPECTED_RESPONSE', 'Invalid newsletter create response: missing id', { data: response, operation: 'newsletterCreate' });
    }
    // Baileys-Neo (NABIL): a new channel has no picture yet; optional fields no longer throw
    return {
        id: id,
        owner: undefined,
        name: thread.name?.text,
        creation_time: thread.creation_time ? parseInt(thread.creation_time, 10) : undefined,
        description: thread.description?.text,
        invite: thread.invite,
        subscribers: thread.subscribers_count ? parseInt(thread.subscribers_count, 10) : 0,
        verification: thread.verification,
        picture: thread.picture
            ? {
                id: thread.picture.id,
                directPath: thread.picture.direct_path
            }
            : undefined,
        mute_state: viewer.mute
    };
};
const fail = (method, message) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, { operation: method });
};
const failJid = (method, message) => {
    throw new Rift('INVALID_JID', `${method}: ${message}`, { operation: method, field: 'jid' });
};
const assertNewsletterJid = (method, jid) => {
    if (typeof jid !== 'string' || !isJidNewsletter(jid)) {
        failJid(method, `jid must be a channel jid (…@newsletter), got ${String(jid)}`);
    }
};
const assertUserJid = (method, jid) => {
    if (typeof jid !== 'string' || !(isPnUser(jid) || isLidUser(jid))) {
        fail(method, `not a user jid: ${String(jid)}`);
    }
};
const assertName = (method, name) => {
    if (typeof name !== 'string' || !name.trim()) {
        fail(method, 'name must be a non-empty string');
    }
};
const parseNewsletterMetadata = (result) => {
    if (typeof result !== 'object' || result === null) {
        return null;
    }
    if ('id' in result && typeof result.id === 'string') {
        return result;
    }
    if ('result' in result && typeof result.result === 'object' && result.result !== null && 'id' in result.result) {
        return result.result;
    }
    return null;
};
export const makeNewsletterSocket = (config) => {
    const sock = makeGroupsSocket(config);
    const { query, generateMessageTag } = sock;
    const executeWMexQuery = (variables, queryId, dataPath) => {
        return genericExecuteWMexQuery(variables, queryId, dataPath, query, generateMessageTag);
    };
    /** Updates a channel's name, description, picture or settings in one request. */
    const newsletterUpdate = async (jid, updates) => {
        assertNewsletterJid('newsletterUpdate', jid);
        if (!updates || typeof updates !== 'object') {
            fail('newsletterUpdate', 'updates must be an object');
        }
        const variables = {
            newsletter_id: jid,
            updates: {
                ...updates,
                settings: null
            }
        };
        return executeWMexQuery(variables, QueryIds.UPDATE_METADATA, 'xwa2_newsletter_update');
    };
    return {
        ...sock,
        newsletterCreate: async (name, description) => {
            assertName('newsletterCreate', name);
            const variables = {
                input: {
                    name,
                    description: description ?? null
                }
            };
            const rawResponse = await executeWMexQuery(variables, QueryIds.CREATE, XWAPaths.xwa2_newsletter_create);
            return parseNewsletterCreateResponse(rawResponse);
        },
        newsletterUpdate,
        newsletterSubscribers: async (jid) => {
            assertNewsletterJid('newsletterSubscribers', jid);
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.SUBSCRIBERS, XWAPaths.xwa2_newsletter_subscribers);
        },
        newsletterMetadata: async (type, key) => {
            // 'id' is accepted as 'jid': earlier README examples used it
            if (type === 'id') {
                type = 'jid';
            }
            if (type !== 'invite' && type !== 'jid') {
                fail('newsletterMetadata', `type must be 'invite' or 'jid', got ${String(type)}`);
            }
            if (typeof key !== 'string' || !key) {
                fail('newsletterMetadata', 'key must be the invite code or the channel jid');
            }
            if (type === 'invite') {
                // accept the whole link as well as the code
                key = key.replace(/^(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\//, '').replace(/[/?#].*$/, '');
            }
            const variables = {
                fetch_creation_time: true,
                fetch_full_image: true,
                fetch_viewer_metadata: true,
                input: {
                    key,
                    type: type.toUpperCase()
                }
            };
            const result = await executeWMexQuery(variables, QueryIds.METADATA, XWAPaths.xwa2_newsletter_metadata);
            return parseNewsletterMetadata(result);
        },
        newsletterFollow: async (jid) => {
            assertNewsletterJid('newsletterFollow', jid);
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.FOLLOW, XWAPaths.xwa2_newsletter_join_v2);
        },
        /** Baileys-Neo: list every newsletter (channel) this account follows */
        newsletterFetchAllSubscribe: async () => {
            return executeWMexQuery({}, SUBSCRIBED_QUERY_ID, 'xwa2_newsletter_subscribed');
        },
        newsletterUnfollow: async (jid) => {
            assertNewsletterJid('newsletterUnfollow', jid);
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.UNFOLLOW, XWAPaths.xwa2_newsletter_leave_v2);
        },
        newsletterMute: async (jid) => {
            assertNewsletterJid('newsletterMute', jid);
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.MUTE, XWAPaths.xwa2_newsletter_mute_v2);
        },
        newsletterUnmute: async (jid) => {
            assertNewsletterJid('newsletterUnmute', jid);
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.UNMUTE, XWAPaths.xwa2_newsletter_unmute_v2);
        },
        newsletterUpdateName: async (jid, name) => {
            assertName('newsletterUpdateName', name);
            return await newsletterUpdate(jid, { name });
        },
        newsletterUpdateDescription: async (jid, description) => {
            if (typeof description !== 'string') {
                fail('newsletterUpdateDescription', 'description must be a string (empty to clear it)');
            }
            return await newsletterUpdate(jid, { description });
        },
        newsletterUpdatePicture: async (jid, content) => {
            assertNewsletterJid('newsletterUpdatePicture', jid);
            if (!content) {
                fail('newsletterUpdatePicture', 'the picture is required (buffer, stream or { url })');
            }
            const { img } = await generateProfilePicture(content);
            return await newsletterUpdate(jid, { picture: img.toString('base64') });
        },
        newsletterRemovePicture: async (jid) => {
            assertNewsletterJid('newsletterRemovePicture', jid);
            return await newsletterUpdate(jid, { picture: '' });
        },
        newsletterReactMessage: async (jid, serverId, reaction) => {
            assertNewsletterJid('newsletterReactMessage', jid);
            if (serverId === undefined || serverId === null || serverId === '') {
                fail('newsletterReactMessage', 'serverId of the channel message is required');
            }
            await query({
                tag: 'message',
                attrs: {
                    to: jid,
                    ...(reaction ? {} : { edit: '7' }),
                    type: 'reaction',
                    server_id: String(serverId),
                    id: generateMessageTag()
                },
                content: [
                    {
                        tag: 'reaction',
                        attrs: reaction ? { code: reaction } : {}
                    }
                ]
            });
        },
        newsletterFetchMessages: async (jid, count, since, after) => {
            assertNewsletterJid('newsletterFetchMessages', jid);
            if (!Number.isInteger(count) || count < 1) {
                fail('newsletterFetchMessages', `count must be a positive whole number, got ${String(count)}`);
            }
            const messageUpdateAttrs = {
                count: count.toString()
            };
            if (typeof since === 'number') {
                messageUpdateAttrs.since = since.toString();
            }
            if (after) {
                messageUpdateAttrs.after = after.toString();
            }
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'get',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [
                    {
                        tag: 'message_updates',
                        attrs: messageUpdateAttrs
                    }
                ]
            });
            return result;
        },
        subscribeNewsletterUpdates: async (jid) => {
            assertNewsletterJid('subscribeNewsletterUpdates', jid);
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'set',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [{ tag: 'live_updates', attrs: {}, content: [] }]
            });
            const liveUpdatesNode = getBinaryNodeChild(result, 'live_updates');
            const duration = liveUpdatesNode?.attrs?.duration;
            return duration ? { duration: duration } : null;
        },
        newsletterAdminCount: async (jid) => {
            assertNewsletterJid('newsletterAdminCount', jid);
            const response = await executeWMexQuery({ newsletter_id: jid }, QueryIds.ADMIN_COUNT, XWAPaths.xwa2_newsletter_admin_count);
            return Number(response?.admin_count ?? 0);
        },
        newsletterChangeOwner: async (jid, newOwnerJid) => {
            assertNewsletterJid('newsletterChangeOwner', jid);
            assertUserJid('newsletterChangeOwner', newOwnerJid);
            await executeWMexQuery({ newsletter_id: jid, user_id: newOwnerJid }, QueryIds.CHANGE_OWNER, XWAPaths.xwa2_newsletter_change_owner);
        },
        newsletterDemote: async (jid, userJid) => {
            assertNewsletterJid('newsletterDemote', jid);
            assertUserJid('newsletterDemote', userJid);
            await executeWMexQuery({ newsletter_id: jid, user_id: userJid }, QueryIds.DEMOTE, XWAPaths.xwa2_newsletter_demote);
        },
        newsletterDelete: async (jid) => {
            assertNewsletterJid('newsletterDelete', jid);
            await executeWMexQuery({ newsletter_id: jid }, QueryIds.DELETE, XWAPaths.xwa2_newsletter_delete_v2);
        }
    };
};
