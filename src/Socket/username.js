// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// Username management: check / set / delete / pin / resolve WhatsApp @usernames.
// Adapted from toxic/Baileys and extended for Neo (Rift, normalize, claim helper).

import { randomUUID } from 'crypto';
import { Rift } from '../Rift/index.js';
import { makeInteropSocket } from './interop.js';
import { executeWMexQuery } from './mex.js';

/** Mex query IDs (may rotate with WhatsApp updates). Override via setUsernameQueryIds. */
export const USERNAME_QUERY_IDS = {
    CHECK: '26124072630599518',
    CHECK_MULTI: '27134626522840286',
    SET: '27108705368767936',
    GET: '32618050064506055',
    GET_RECOMMENDATIONS: '26077456248616957',
    PIN_SET: '25529696019976770',
};

export const setUsernameQueryIds = (ids) => {
    if (!ids || typeof ids !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'setUsernameQueryIds: ids must be an object of query id strings', { operation: 'setUsernameQueryIds' });
    }
    Object.assign(USERNAME_QUERY_IDS, ids);
    return { ...USERNAME_QUERY_IDS };
};

export const USERNAME_CHECK_RESULT = Object.freeze({
    SUCCESS: 'SUCCESS',
    INVALID: 'INVALID',
});

export const USERNAME_SOURCE = Object.freeze({
    FB: 'FB',
    IG: 'IG',
    USER_INPUT: 'USER_INPUT',
    SUGGESTION: 'SUGGESTION',
});

/** WhatsApp username rules: 3–30 chars, [a-z0-9._], no leading/trailing ., no consecutive .. */
const USERNAME_RE = /^(?!.*\.\.)(?!\.)(?!.*\.$)[a-z0-9._]{3,30}$/;

const fail = (method, message, field) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, { ...{ operation: method }, ...(field ? { field } : {}) });
};

/**
 * Strip leading @, trim, lowercase. Throws Rift if invalid.
 * @param {string} method
 * @param {string} raw
 * @param {string} [field='username']
 */
export const normalizeUsername = (method, raw, field = 'username') => {
    if (typeof raw !== 'string') {
        fail(method, `${field} must be a string`, field);
    }
    const value = raw.trim().replace(/^@+/, '').toLowerCase();
    if (!value) {
        fail(method, `${field} cannot be empty`, field);
    }
    if (!USERNAME_RE.test(value)) {
        fail(method, `${field} must be 3–30 chars: lowercase letters, digits, . and _ (no leading/trailing or double dots)`, field);
    }
    return value;
};

const assertPin = (method, pin) => {
    if (pin == null) return;
    if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
        fail(method, 'pin must be a 4–8 digit string when provided', 'pin');
    }
};

/**
 * Baileys-Neo Username socket layer.
 * Full WhatsApp @username management on top of communities.
 *
 * @param {import('../Types/index.js').SocketConfig} config
 */
export const makeUsernameSocket = (config) => {
    const sock = makeInteropSocket(config);
    const { query, generateMessageTag, executeUSyncQuery } = sock;

    const mexQuery = (variables, queryId, dataPath) => executeWMexQuery(variables, queryId, dataPath, query, generateMessageTag);

    /**
     * Check whether a username is free. Pass the returned session_id into setUsername.
     */
    const checkUsername = async (username, includeSuggestions = true, sessionId) => {
        const normalized = normalizeUsername('checkUsername', username);
        const session_id = sessionId || randomUUID();
        const data = await mexQuery(
            {
                username: normalized,
                include_suggestions: includeSuggestions !== false,
                session_id,
                source: USERNAME_SOURCE.USER_INPUT,
            },
            USERNAME_QUERY_IDS.CHECK,
            'xwa2_username_check',
        );

        if (data?.result === USERNAME_CHECK_RESULT.SUCCESS) {
            return {
                available: true,
                username: normalized,
                session_id,
                suggestions: [],
                rejectionReasons: [],
            };
        }

        return {
            available: false,
            username: normalized,
            session_id,
            suggestions: data?.suggestions ?? [],
            rejectionReasons: data?.rejection_reasons ?? [],
            suggestionsEligible: data?.suggestions_eligible ?? true,
        };
    };

    const checkUsernameMulti = async (usernames) => {
        if (!Array.isArray(usernames) || usernames.length === 0) {
            fail('checkUsernameMulti', 'usernames must be a non-empty array', 'usernames');
        }
        const normalized = usernames.map((u, i) => normalizeUsername('checkUsernameMulti', u, `usernames[${i}]`));
        return mexQuery({ usernames: normalized }, USERNAME_QUERY_IDS.CHECK_MULTI, 'xwa2_username_check_multi');
    };

    /**
     * Claim a username. Prefer passing sessionId from a prior checkUsername.
     */
    const setUsername = async (username, options = {}) => {
        const normalized = normalizeUsername('setUsername', username);
        const { source = USERNAME_SOURCE.USER_INPUT, sessionId, pin, reserved = true } = options;

        if (source && !Object.values(USERNAME_SOURCE).includes(source)) {
            fail('setUsername', `source must be one of ${Object.values(USERNAME_SOURCE).join(', ')}`, 'source');
        }
        assertPin('setUsername', pin);

        const session_id = sessionId || randomUUID();
        const variables = {
            username: normalized,
            reserved: reserved !== false,
            source,
            session_id,
            ...(pin ? { pin } : {}),
        };
        return mexQuery(variables, USERNAME_QUERY_IDS.SET, 'xwa2_username_set');
    };

    const deleteUsername = async () => {
        return mexQuery({ username: null }, USERNAME_QUERY_IDS.SET, 'xwa2_username_delete');
    };

    const getMyUsername = async () => {
        const data = await mexQuery({}, USERNAME_QUERY_IDS.GET, 'xwa2_username_get');
        return data?.username ?? null;
    };

    const setUsernamePin = async (pin) => {
        if (pin != null) assertPin('setUsernamePin', pin);
        const variables = pin != null ? { pin } : {};
        return mexQuery(variables, USERNAME_QUERY_IDS.PIN_SET, 'xwa2_username_pin_set');
    };

    const getUsernameRecommendations = async (source = null) => {
        if (source != null && !Object.values(USERNAME_SOURCE).includes(source)) {
            fail('getUsernameRecommendations', `source must be one of ${Object.values(USERNAME_SOURCE).join(', ')} or null`, 'source');
        }
        const variables = source ? { source } : {};
        return mexQuery(variables, USERNAME_QUERY_IDS.GET_RECOMMENDATIONS, 'xwa2_username_get_recommendations');
    };

    /**
     * Neo helper: check then set in one call when available.
     * Returns { claimed, check, setResult }. Does not throw if taken — sets claimed: false.
     */
    const claimUsername = async (username, options = {}) => {
        const check = await checkUsername(username, options.includeSuggestions !== false);
        if (!check.available) {
            return { claimed: false, check, setResult: null };
        }
        const setResult = await setUsername(check.username, {
            ...options,
            sessionId: check.session_id,
        });
        return { claimed: true, check, setResult };
    };

    return {
        ...sock,

        checkUsername,
        checkUsernameMulti,
        setUsername,
        deleteUsername,
        getMyUsername,
        getUsernameRecommendations,
        setUsernamePin,
        claimUsername,

        normalizeUsername: (raw) => normalizeUsername('normalizeUsername', raw),
        setUsernameQueryIds,

        USERNAME_QUERY_IDS,
        USERNAME_CHECK_RESULT,
        USERNAME_SOURCE,
    };
};
