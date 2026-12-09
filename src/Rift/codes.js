// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: the error catalog.
 *
 * Every error the library raises has one stable `code` from this table. A code says what went
 * wrong in WhatsApp terms, how it maps to a status code, whether trying again can help, and what
 * to do about it. Codes never change meaning; new ones are only added.
 *
 *   category    where the problem is: connection, auth, session, message, media, protocol,
 *               validation, rate-limit, internal
 *   retryable   trying the same thing again can succeed (reconnect, resend, re-download)
 *   retryAfter  how long to wait first, in ms, when the code knows it (0 = at once)
 *   disconnectReason  the `DisconnectReason` name when the code ends a connection
 *   hint        what the caller should do, in a few words
 */

const entry = (statusCode, category, retryable, message, hint, extra = {}) => Object.freeze({ statusCode, category, retryable, message, hint, ...extra });

export const RIFT_CODES = Object.freeze({
    // connection: why WhatsApp closed or lost the socket
    CONNECTION_CLOSED: entry(428, 'connection', true, 'Connection closed', 'reconnect', { disconnectReason: 'connectionClosed' }),
    CONNECTION_LOST: entry(408, 'connection', true, 'Connection lost', 'reconnect', { disconnectReason: 'connectionLost' }),
    TIMED_OUT: entry(408, 'connection', true, 'Timed out', 'retry'),
    CONNECTION_REPLACED: entry(440, 'connection', false, 'Connection replaced by another client', 'close the other client before reconnecting', { disconnectReason: 'connectionReplaced' }),
    RESTART_REQUIRED: entry(515, 'connection', true, 'Restart required', 'reconnect now', { disconnectReason: 'restartRequired', retryAfter: 0 }),
    SERVICE_UNAVAILABLE: entry(503, 'connection', true, 'WhatsApp service unavailable', 'reconnect with backoff', { disconnectReason: 'unavailableService' }),
    // auth: the account or the device
    LOGGED_OUT: entry(401, 'auth', false, 'Logged out of WhatsApp', 'delete the auth state and pair again', { disconnectReason: 'loggedOut' }),
    SESSION_CLOSED: entry(401, 'auth', false, 'WhatsApp session closed', 'pair again', { disconnectReason: 'loggedOut' }),
    FORBIDDEN: entry(403, 'auth', false, 'Forbidden by WhatsApp', 'check that the account is not banned or restricted', { disconnectReason: 'forbidden' }),
    MULTIDEVICE_MISMATCH: entry(411, 'auth', false, 'Multi-device mismatch', 'pair again', { disconnectReason: 'multideviceMismatch' }),
    BAD_SESSION: entry(500, 'session', true, 'Bad session', 'reconnect; pair again if it keeps happening', { disconnectReason: 'badSession' }),
    AUTH_STATE_CORRUPT: entry(422, 'session', false, 'Auth state is corrupt', 'restore the auth files from a backup or pair again'),
    APP_STATE_MISMATCH: entry(422, 'session', true, 'App state mismatch', 'resync the collection from a snapshot'),
    DECRYPTION_FAILED: entry(422, 'session', false, 'Decryption failed', 'check the encryption key'),
    // message and media
    BAD_REQUEST: entry(400, 'validation', false, 'Bad request', 'fix the input'),
    NOT_FOUND: entry(404, 'message', false, 'Not found', 'check the id or jid'),
    NOT_ACCEPTABLE: entry(406, 'message', false, 'Not acceptable', 'check the recipient and the content'),
    CONFLICT: entry(409, 'message', false, 'Conflict', 'refresh the state and try again'),
    GONE: entry(410, 'media', false, 'Gone', 'request a re-upload'),
    PAYLOAD_TOO_LARGE: entry(413, 'media', false, 'Payload too large', 'send a smaller file'),
    UNPROCESSABLE: entry(422, 'protocol', false, 'Unprocessable data', 'report it with the data field'),
    UPGRADE_REQUIRED: entry(426, 'internal', false, 'Upgrade required', 'upgrade Node.js'),
    RATE_LIMITED: entry(429, 'rate-limit', true, 'Rate limited by WhatsApp', 'slow down and retry later', { retryAfter: 60000 }),
    CANCELLED: entry(499, 'internal', false, 'Cancelled', 'nothing; the operation was cancelled'),
    // server and internal
    INTERNAL: entry(500, 'internal', false, 'Internal error', 'report it with the cause'),
    NOT_IMPLEMENTED: entry(501, 'internal', false, 'Not implemented', 'use another API'),
    BAD_GATEWAY: entry(502, 'connection', true, 'Bad gateway', 'retry with backoff'),
    UNKNOWN: entry(500, 'internal', false, 'Unknown error', 'report it with the cause')
});

/** The code a bare status code stands for, so `new Rift(message, { statusCode })` gets one. */
const CODE_FOR_STATUS = Object.freeze({
    400: 'BAD_REQUEST',
    401: 'LOGGED_OUT',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    406: 'NOT_ACCEPTABLE',
    408: 'TIMED_OUT',
    409: 'CONFLICT',
    410: 'GONE',
    411: 'MULTIDEVICE_MISMATCH',
    413: 'PAYLOAD_TOO_LARGE',
    422: 'UNPROCESSABLE',
    426: 'UPGRADE_REQUIRED',
    428: 'CONNECTION_CLOSED',
    429: 'RATE_LIMITED',
    440: 'CONNECTION_REPLACED',
    499: 'CANCELLED',
    500: 'INTERNAL',
    501: 'NOT_IMPLEMENTED',
    502: 'BAD_GATEWAY',
    503: 'SERVICE_UNAVAILABLE',
    515: 'RESTART_REQUIRED'
});

/** The `DisconnectReason` name for a status code that ends a connection. */
export const DISCONNECT_REASON_FOR_STATUS = Object.freeze({
    401: 'loggedOut',
    403: 'forbidden',
    408: 'connectionLost',
    411: 'multideviceMismatch',
    428: 'connectionClosed',
    440: 'connectionReplaced',
    500: 'badSession',
    503: 'unavailableService',
    515: 'restartRequired'
});

/** The code a status code stands for when it ends a connection (500 is a bad session there, not a bug). */
export const DISCONNECT_CODE_FOR_STATUS = Object.freeze({
    401: 'LOGGED_OUT',
    403: 'FORBIDDEN',
    408: 'CONNECTION_LOST',
    411: 'MULTIDEVICE_MISMATCH',
    428: 'CONNECTION_CLOSED',
    440: 'CONNECTION_REPLACED',
    500: 'BAD_SESSION',
    503: 'SERVICE_UNAVAILABLE',
    515: 'RESTART_REQUIRED'
});

/** A catalog code for a status code: the mapped one, else the 4xx/5xx fallback. */
export const codeForStatus = (statusCode) => CODE_FOR_STATUS[statusCode] ?? (statusCode >= 400 && statusCode < 500 ? 'BAD_REQUEST' : 'INTERNAL');

/** Whether a string is a catalog code. */
export const isRiftCode = (value) => typeof value === 'string' && Object.hasOwn(RIFT_CODES, value);
