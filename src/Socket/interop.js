// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// Interop: WhatsApp third-party messaging integration (BirdyChat, Haiket, …).
// Adapted and extended for Neo (Rift validation, typed helpers, clean privacy controls).

import { Rift } from '../Rift/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, S_WHATSAPP_NET } from '../WABinary/index.js';
import { makeAIGroupsSocket } from './aigroups.js';

/** Known integrator ids used by WhatsApp interop. */
export const INTEGRATOR_BIRDYCHAT = 12;
export const INTEGRATOR_HAIKET = 13;

/** Registry of known integrators (id → display metadata). */
export const KNOWN_INTEGRATORS = Object.freeze({
    [INTEGRATOR_BIRDYCHAT]: {
        id: INTEGRATOR_BIRDYCHAT,
        key: 'birdychat',
        name: 'BirdyChat',
        description: 'Third-party messaging bridge (BirdyChat)',
    },
    [INTEGRATOR_HAIKET]: {
        id: INTEGRATOR_HAIKET,
        key: 'haiket',
        name: 'Haiket',
        description: 'Third-party messaging bridge (Haiket)',
    },
});

const TOS_TRACKABLE_ID = '20240306';
const TOS_RESULT_SHOWN = '105';
const TOS_RESULT_ACCEPTED = '160';

/** Max users per resolveInteropUsers batch (WhatsApp server limit). */
export const INTEROP_BATCH_MAX = 256;

const DEFAULT_INTEGRATOR_IDS = [INTEGRATOR_BIRDYCHAT, INTEGRATOR_HAIKET];

const fail = (method, message, field) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, { ...{ operation: method }, ...(field ? { field } : {}) });
};

const assertIntegratorIds = (method, ids) => {
    if (!Array.isArray(ids) || ids.length === 0) {
        fail(method, 'integratorIds must be a non-empty array of numbers', 'integratorIds');
    }
    for (const id of ids) {
        if (!Number.isInteger(id) || id < 0) {
            fail(method, `invalid integrator id: ${String(id)}`, 'integratorIds');
        }
    }
};

const assertExternalUsers = (method, users) => {
    if (!Array.isArray(users) || users.length === 0) {
        fail(method, 'users must be a non-empty array of { externalId, integratorId }', 'users');
    }
    for (const u of users) {
        if (!u || typeof u.externalId !== 'string' || !u.externalId.trim()) {
            fail(method, 'each user needs a non-empty externalId string', 'users');
        }
        if (!Number.isInteger(u.integratorId) || u.integratorId < 0) {
            fail(method, `invalid integratorId on user ${u.externalId}`, 'users');
        }
    }
};

const assertJidString = (method, jid, field = 'jid') => {
    if (typeof jid !== 'string' || !jid.trim() || !jid.includes('@')) {
        fail(method, `${field} must be a non-empty jid string`, field);
    }
};

/**
 * Resolve integrator id from a number, key ('birdychat'), or name.
 * @param {number|string} input
 * @returns {number|undefined}
 */
export const resolveIntegratorId = (input) => {
    if (Number.isInteger(input) && input >= 0) return input;
    if (typeof input !== 'string') return undefined;
    const key = input.trim().toLowerCase();
    for (const entry of Object.values(KNOWN_INTEGRATORS)) {
        if (entry.key === key || entry.name.toLowerCase() === key) return entry.id;
    }
    const asNum = Number(key);
    if (Number.isInteger(asNum) && asNum >= 0) return asNum;
    return undefined;
};

/**
 * Baileys-Neo Interop socket layer.
 * WhatsApp interop lets messages cross to third-party platforms (BirdyChat, Haiket, …).
 * Sits above communities so every WASocket exposes interop + privacy controls.
 *
 * @param {import('../Types/index.js').SocketConfig} config
 */
export const makeInteropSocket = (config) => {
    const sock = makeAIGroupsSocket(config);
    const { query } = sock;
    const logger = config.logger;

    const interopQuery = (type, content) =>
        query({
            tag: 'iq',
            attrs: { type, xmlns: 'w:interop', to: S_WHATSAPP_NET },
            content,
        });

    const fetchIntegrators = async () => {
        const result = await interopQuery('get', [{ tag: 'integrator', attrs: { fetch: 'all' } }]);
        const listNode = getBinaryNodeChild(result, 'integrator_list');
        if (!listNode) return [];

        const globalOptedIn = listNode.attrs?.opted_in === 'true';
        return getBinaryNodeChildren(listNode, 'integrator').map((node) => {
            const featuresNode = getBinaryNodeChild(node, 'features');
            const id = parseInt(node.attrs.id ?? '0', 10);
            const known = KNOWN_INTEGRATORS[id];
            return {
                id,
                name: node.attrs.name ?? known?.name ?? '',
                key: known?.key,
                status: /** @type {'active'|'onboarding'|'removed'} */ (node.attrs.status || 'removed'),
                icon: node.attrs.icon,
                identifierType: /** @type {'email'|'pn'|'username'|undefined} */ (node.attrs.identifier_type),
                optedIn: node.attrs.opted_in === 'true' || globalOptedIn,
                features: {
                    groupMessaging: featuresNode?.attrs?.group_messaging === 'true',
                },
            };
        });
    };

    const sendTOSTrackable = async (id, resultCode) => {
        await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'set', xmlns: 'tos' },
            content: [{ tag: 'trackable', attrs: { id, result: resultCode } }],
        });
    };

    const acceptInteropTOS = async () => {
        await sendTOSTrackable(TOS_TRACKABLE_ID, TOS_RESULT_SHOWN);
        await sendTOSTrackable(TOS_TRACKABLE_ID, TOS_RESULT_ACCEPTED);
    };

    const optInIntegrators = async (integratorIds = DEFAULT_INTEGRATOR_IDS) => {
        assertIntegratorIds('optInIntegrators', integratorIds);
        await interopQuery('set', [
            {
                tag: 'opt_in_integrators',
                attrs: {},
                content: [
                    {
                        tag: 'integrator_list',
                        attrs: {},
                        content: integratorIds.map((id) => ({
                            tag: 'integrator',
                            attrs: { id: String(id) },
                        })),
                    },
                ],
            },
        ]);
    };

    const optOutIntegrators = async (integratorIds = DEFAULT_INTEGRATOR_IDS) => {
        assertIntegratorIds('optOutIntegrators', integratorIds);
        await interopQuery('set', [
            {
                tag: 'opt_out_integrators',
                attrs: {},
                content: [
                    {
                        tag: 'integrator_list',
                        attrs: {},
                        content: integratorIds.map((id) => ({
                            tag: 'integrator',
                            attrs: { id: String(id) },
                        })),
                    },
                ],
            },
        ]);
    };

    const resolveInteropUsers = async (users) => {
        assertExternalUsers('resolveInteropUsers', users);
        if (users.length > INTEROP_BATCH_MAX) {
            throw new Rift('INVALID_ARGUMENT', `resolveInteropUsers: batch size ${users.length} exceeds maximum of ${INTEROP_BATCH_MAX}`, { operation: 'resolveInteropUsers', field: 'users' });
        }

        const result = await interopQuery('get', [
            {
                tag: 'users',
                attrs: {},
                content: users.map(({ externalId, integratorId }) => ({
                    tag: 'user',
                    attrs: {
                        external_id: externalId,
                        integrator_id: String(integratorId),
                    },
                })),
            },
        ]);

        const usersNode = getBinaryNodeChild(result, 'users');
        if (!usersNode) return [];

        return getBinaryNodeChildren(usersNode, 'user').map((userNode) => {
            const errorNode = getBinaryNodeChild(userNode, 'error');
            if (errorNode) {
                return {
                    externalId: userNode.attrs.external_id ?? '',
                    integratorId: parseInt(userNode.attrs.integrator_id ?? '0', 10),
                    error: {
                        code: parseInt(errorNode.attrs.code ?? '0', 10),
                        text: errorNode.attrs.text ?? '',
                    },
                };
            }
            return {
                jid: userNode.attrs.jid ?? '',
                externalId: userNode.attrs.external_id ?? '',
                normalizedExternalId: userNode.attrs.normalized_external_id ?? '',
                integratorId: parseInt(userNode.attrs.integrator_id ?? '0', 10),
            };
        });
    };

    const resolveInteropUser = async (externalId, integratorId) => {
        if (typeof externalId !== 'string' || !externalId.trim()) {
            fail('resolveInteropUser', 'externalId must be a non-empty string', 'externalId');
        }
        const id = resolveIntegratorId(integratorId);
        if (id === undefined) {
            fail('resolveInteropUser', `unknown integrator: ${String(integratorId)}`, 'integratorId');
        }
        const results = await resolveInteropUsers([{ externalId, integratorId: id }]);
        return results[0] ?? null;
    };

    const getReachabilitySettings = async () => {
        const result = await interopQuery('get', [{ tag: 'reachability_settings', attrs: {} }]);
        const settingsNode = getBinaryNodeChild(result, 'reachability_settings');
        if (!settingsNode) return null;
        return {
            enabled: settingsNode.attrs?.enabled === 'true' || settingsNode.attrs?.enabled === '1',
            rawEnabled: settingsNode.attrs?.enabled,
            users: getBinaryNodeChildren(settingsNode, 'user').map((n) => ({
                externalId: n.attrs.external_id ?? '',
                integratorId: parseInt(n.attrs.integrator_id ?? '0', 10),
                jid: n.attrs.jid ?? '',
            })),
        };
    };

    const setReachabilitySettings = async (users, enabled = true) => {
        assertExternalUsers('setReachabilitySettings', users);
        const enabledAttr = enabled === true || enabled === 'true' ? 'true' : 'false';
        await interopQuery('set', [
            {
                tag: 'reachability_settings',
                attrs: { enabled: enabledAttr },
                content: users.map(({ externalId, integratorId }) => ({
                    tag: 'user',
                    attrs: {
                        external_id: externalId,
                        integrator_id: String(integratorId),
                    },
                })),
            },
        ]);
    };

    const updateInteropBlockStatus = async (jid, action) => {
        assertJidString('updateInteropBlockStatus', jid);
        if (action !== 'block' && action !== 'unblock') {
            fail('updateInteropBlockStatus', "action must be 'block' or 'unblock'", 'action');
        }
        await interopQuery('set', [
            {
                tag: 'blocklist',
                attrs: {},
                content: [{ tag: 'item', attrs: { action, jid } }],
            },
        ]);
    };

    const blockInteropUser = (jid) => updateInteropBlockStatus(jid, 'block');
    const unblockInteropUser = (jid) => updateInteropBlockStatus(jid, 'unblock');

    const reportInteropSpam = async (jid, spamFlow = 'account_info_block') => {
        assertJidString('reportInteropSpam', jid);
        if (typeof spamFlow !== 'string' || !spamFlow.trim()) {
            fail('reportInteropSpam', 'spamFlow must be a non-empty string', 'spamFlow');
        }
        await query({
            tag: 'iq',
            attrs: { type: 'set', xmlns: 'spam', to: S_WHATSAPP_NET },
            content: [{ tag: 'spam_list', attrs: { jid, spam_flow: spamFlow } }],
        });
    };

    const trustInteropContact = async (jid) => {
        assertJidString('trustInteropContact', jid);
        const t = String(Math.floor(Date.now() / 1000));
        await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, xmlns: 'privacy', type: 'set' },
            content: [
                {
                    tag: 'tokens',
                    attrs: {},
                    content: [{ tag: 'token', attrs: { jid, type: 'trusted_contact', t } }],
                },
            ],
        });
    };

    /**
     * One-shot setup: fetch integrators, accept TOS, opt-in active/onboarding ones.
     * Returns a structured report instead of a bare list.
     */
    const initInterop = async (options = {}) => {
        const { autoAcceptTOS = true, autoOptIn = true, integratorIds = null } = options;

        let integrators = [];
        try {
            integrators = await fetchIntegrators();
        } catch (err) {
            logger?.warn({ err }, 'interop: failed to fetch integrators');
            return {
                ok: false,
                integrators: [],
                optedIn: [],
                errors: [{ step: 'fetch', error: err }],
            };
        }

        const errors = [];
        const candidates = integratorIds != null ? integrators.filter((i) => integratorIds.includes(i.id)) : integrators.filter((i) => i.status === 'active' || i.status === 'onboarding');

        if (candidates.length === 0) {
            return { ok: true, integrators, optedIn: [], errors };
        }

        if (autoAcceptTOS) {
            try {
                await acceptInteropTOS();
            } catch (err) {
                logger?.warn({ err }, 'interop: failed to accept TOS');
                errors.push({ step: 'tos', error: err });
            }
        }

        let optedIn = [];
        if (autoOptIn) {
            try {
                await optInIntegrators(candidates.map((i) => i.id));
                optedIn = candidates.map((i) => i.id);
            } catch (err) {
                logger?.warn({ err }, 'interop: failed to opt-in integrators');
                errors.push({ step: 'opt_in', error: err });
            }
        }

        logger?.info({ names: candidates.map((i) => i.name), optedIn }, 'interop: initialized');

        return {
            ok: errors.length === 0,
            integrators,
            optedIn,
            errors,
        };
    };

    /** Return only integrators the account has opted into. */
    const listOptedInIntegrators = async () => {
        const all = await fetchIntegrators();
        return all.filter((i) => i.optedIn);
    };

    return {
        ...sock,

        fetchIntegrators,
        acceptInteropTOS,
        optInIntegrators,
        optOutIntegrators,
        resolveInteropUser,
        resolveInteropUsers,
        getReachabilitySettings,
        setReachabilitySettings,
        blockInteropUser,
        unblockInteropUser,
        reportInteropSpam,
        trustInteropContact,
        initInterop,
        listOptedInIntegrators,

        /** Lookup helper: id | key | name → numeric id */
        resolveIntegratorId,

        INTEGRATOR_BIRDYCHAT,
        INTEGRATOR_HAIKET,
        KNOWN_INTEGRATORS,
        INTEROP_BATCH_MAX,
    };
};
