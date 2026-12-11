// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: the error catalog.
 *
 * Every error the library raises has one stable `code` from this table. A code says what went
 * wrong in WhatsApp terms, its status code, whether trying again can help, and what to do about
 * it. Codes never change meaning; new ones are only added.
 *
 *   category          connection, auth, session, protocol, server, message, media, validation,
 *                     plugin, dependency, rate-limit, operation or internal
 *   retryable         trying the same thing again later can succeed (reconnect, resend, re-download)
 *   handledBy         'library' when Baileys-Neo already recovers on its own and the caller has
 *                     nothing to do; absent when recovering is the caller's job
 *   retryAfter        how long to wait first, in ms, when the code knows it (0 = at once)
 *   disconnectReason  the `DisconnectReason` name when the code ends a connection
 *   parent            the broader code this one refines: `error.is(parent)` is true for it too
 *   hint              what the caller should do, in a few words
 */

const entry = (statusCode, category, retryable, message, hint, extra = {}) => Object.freeze({ statusCode, category, retryable, message, hint, ...extra });

export const RIFT_CODES = Object.freeze({
    // connection: the socket and why WhatsApp closed it
    CONNECTION_CLOSED: entry(428, 'connection', true, 'Connection closed', 'reconnect', { disconnectReason: 'connectionClosed' }),
    CONNECTION_LOST: entry(408, 'connection', true, 'Connection lost', 'reconnect', { disconnectReason: 'connectionLost' }),
    CONNECTION_FAILED: entry(500, 'connection', true, 'Connection failed', 'reconnect with backoff'),
    CONNECTION_REPLACED: entry(440, 'connection', false, 'Connection replaced by another client', 'close the other client before reconnecting', { disconnectReason: 'connectionReplaced' }),
    RESTART_REQUIRED: entry(515, 'connection', true, 'Restart required', 'reconnect now', { disconnectReason: 'restartRequired', retryAfter: 0 }),
    SERVICE_UNAVAILABLE: entry(503, 'connection', true, 'WhatsApp service unavailable', 'reconnect with backoff', { disconnectReason: 'unavailableService' }),
    HANDSHAKE_FAILED: entry(502, 'connection', true, 'Secure handshake with WhatsApp failed', 'reconnect; if it repeats, something on the network is altering the connection'),
    NOT_AUTHENTICATED: entry(428, 'connection', true, 'Not authenticated', 'wait for connection "open" before calling'),
    SOCKET_DESTROYED: entry(428, 'connection', false, 'Socket destroyed', 'create a new socket'),
    // auth: the account and the linked device
    LOGGED_OUT: entry(401, 'auth', false, 'Logged out of WhatsApp', 'delete the auth state and pair again', { disconnectReason: 'loggedOut' }),
    SESSION_CLOSED: entry(401, 'auth', false, 'WhatsApp session closed', 'pair again', { disconnectReason: 'loggedOut' }),
    FORBIDDEN: entry(403, 'auth', false, 'Forbidden by WhatsApp', 'check that the account is not banned or restricted', { disconnectReason: 'forbidden' }),
    MULTIDEVICE_MISMATCH: entry(411, 'auth', false, 'Multi-device mismatch', 'pair again', { disconnectReason: 'multideviceMismatch' }),
    QR_EXPIRED: entry(408, 'auth', false, 'QR codes expired', 'call connect() again for new QR codes'),
    ALREADY_PAIRED: entry(409, 'auth', false, 'Already paired', 'log out or use a new auth state to pair again'),
    PAIRING_FAILED: entry(422, 'auth', false, 'Pairing failed', 'pair again'),
    // session: what is stored for the account
    BAD_SESSION: entry(500, 'session', true, 'Bad session', 'reconnect; pair again if it keeps happening', { disconnectReason: 'badSession' }),
    AUTH_STATE_CORRUPT: entry(422, 'session', false, 'Auth state is corrupt', 'restore the auth files from a backup or pair again'),
    AUTH_STATE_CONFLICT: entry(409, 'session', false, 'Auth state location is taken', 'delete it or choose another location'),
    DECRYPTION_FAILED: entry(422, 'session', false, 'Decryption failed', 'check the encryption key'),
    ENCRYPTION_FAILED: entry(500, 'session', false, 'Encryption failed', 'check the recipient sessions; report it if it persists'),
    SIGNAL_SESSION_MISSING: entry(404, 'session', true, 'Signal session missing', 'nothing; the library asks the sender to retry', { handledBy: 'library' }),
    SIGNAL_INVALID_MESSAGE: entry(422, 'session', false, 'Invalid Signal message', 'nothing; the message cannot be decrypted', { handledBy: 'library' }),
    APP_STATE_KEY_MISSING: entry(404, 'session', true, 'App state key missing', 'nothing; the library resyncs when the key arrives from the phone', { handledBy: 'library' }),
    APP_STATE_MISMATCH: entry(422, 'session', true, 'App state mismatch', 'nothing; the library resyncs the collection from a snapshot', { handledBy: 'library' }),
    APP_STATE_SYNC_FAILED: entry(502, 'session', true, 'App state sync failed', 'nothing; the library resyncs on the next sync', { handledBy: 'library' }),
    // protocol: what WhatsApp sent
    BINARY_DECODE_FAILED: entry(422, 'protocol', false, 'Binary node could not be decoded', 'report it with the data field'),
    INVALID_STANZA: entry(422, 'protocol', false, 'Invalid stanza', 'report it with the data field'),
    UNEXPECTED_RESPONSE: entry(422, 'protocol', false, 'Unexpected response from WhatsApp', 'report it with the data field'),
    // server: WhatsApp answered a request with an error (Rift.server picks the code)
    SERVER_ERROR: entry(500, 'server', false, 'WhatsApp returned an error', 'read data.serverCode and data.text'),
    SERVER_BAD_REQUEST: entry(400, 'server', false, 'WhatsApp rejected the request', 'check the arguments; data.text says what WhatsApp disliked', { parent: 'SERVER_ERROR' }),
    NOT_AUTHORIZED: entry(401, 'server', false, 'Not authorized for this action', 'the account lacks the right; in a group, it must be an admin', { parent: 'SERVER_ERROR' }),
    NOT_ALLOWED: entry(403, 'server', false, 'Not allowed by WhatsApp', 'the account cannot do this here: not a participant, a locked setting, or a restriction', { parent: 'SERVER_ERROR' }),
    ITEM_NOT_FOUND: entry(404, 'server', false, 'Not found on WhatsApp', 'check the jid or id; the group, channel or item may be gone', { parent: 'SERVER_ERROR' }),
    NOT_ACCEPTABLE: entry(406, 'server', false, 'Not acceptable to WhatsApp', 'the value is out of range or the feature is off for this chat', { parent: 'SERVER_ERROR' }),
    SERVER_CONFLICT: entry(409, 'server', false, 'Conflict on WhatsApp', 'it is already done: already a member, already exists', { parent: 'SERVER_ERROR' }),
    SERVER_UNAVAILABLE: entry(503, 'server', true, 'WhatsApp could not answer now', 'retry with backoff', { parent: 'SERVER_ERROR', retryAfter: 5000 }),
    // message
    MESSAGE_REJECTED: entry(502, 'message', false, 'Message rejected by WhatsApp', 'check the recipient and the content'),
    ACK_TIMEOUT: entry(408, 'message', true, 'No acknowledgement from WhatsApp', 'resend'),
    // media
    MEDIA_UPLOAD_FAILED: entry(502, 'media', true, 'Media upload failed', 'retry the upload'),
    MEDIA_UPLOAD_TIMEOUT: entry(504, 'media', true, 'Media upload timed out', 'retry the upload'),
    MEDIA_DOWNLOAD_FAILED: entry(502, 'media', true, 'Media download failed', 'retry, or request a re-upload'),
    MEDIA_INTEGRITY_FAILED: entry(422, 'media', true, 'Media failed its integrity check', 'download it again; if it repeats, request a re-upload', { parent: 'MEDIA_DOWNLOAD_FAILED' }),
    MEDIA_URL_REJECTED: entry(403, 'media', false, 'Media address rejected', 'nothing to fix; the message points outside WhatsApp media servers and was not fetched', { parent: 'MEDIA_DOWNLOAD_FAILED' }),
    VIEW_ONCE_UNRECOVERABLE: entry(404, 'media', false, 'View-once media could not be recovered', 'it arrived without keys and no copy from the sender matched; ask the sender to send it again', { parent: 'MEDIA_DOWNLOAD_FAILED' }),
    MEDIA_REUPLOAD_FAILED: entry(404, 'media', false, 'Media re-upload failed', 'the media is gone from the sender device'),
    MEDIA_TOO_LARGE: entry(413, 'media', false, 'Media too large', 'send a smaller file'),
    MEDIA_PROCESSING_FAILED: entry(500, 'media', false, 'Media processing failed', 'check the file; data holds the details'),
    LINK_PREVIEW_BLOCKED: entry(403, 'media', false, 'Link preview blocked', 'only public addresses are fetched'),
    LINK_PREVIEW_FAILED: entry(502, 'media', true, 'Link preview failed', 'send the message without a preview'),
    // validation
    INVALID_ARGUMENT: entry(400, 'validation', false, 'Invalid argument', 'fix the argument named by error.field'),
    INVALID_JID: entry(400, 'validation', false, 'Invalid JID', 'pass a full jid: 212600000000@s.whatsapp.net, ...@lid, ...@g.us or ...@newsletter', { parent: 'INVALID_ARGUMENT' }),
    // plugin
    PLUGIN_CONFLICT: entry(409, 'plugin', false, 'Plugin conflict', 'rename, replace or remove the other plugin'),
    PLUGIN_NOT_READY: entry(428, 'plugin', true, 'Plugin not ready', 'wait for the plugin to start'),
    PLUGIN_PERMISSION_DENIED: entry(403, 'plugin', false, 'Plugin permission denied', 'grant the permission or change the policy'),
    PLUGIN_DEPENDENCY_FAILED: entry(424, 'plugin', false, 'Plugin dependency failed', 'fix the dependency first'),
    PLUGIN_TIMEOUT: entry(408, 'plugin', false, 'Plugin hook timed out', 'make the hook faster or raise its timeout'),
    // dependency and runtime
    DEPENDENCY_MISSING: entry(501, 'dependency', false, 'Optional dependency missing', 'install the package named in the message'),
    NOT_SUPPORTED: entry(501, 'dependency', false, 'Not supported', 'use another API'),
    UPGRADE_REQUIRED: entry(426, 'dependency', false, 'Upgrade required', 'upgrade Node.js'),
    // operation
    TIMED_OUT: entry(408, 'operation', true, 'Timed out', 'retry'),
    CANCELLED: entry(499, 'operation', false, 'Cancelled', 'nothing; the operation was cancelled'),
    CONFLICT: entry(409, 'operation', false, 'Conflict', 'wait for the other operation to finish'),
    NOT_FOUND: entry(404, 'operation', false, 'Not found', 'check the id or key'),
    NOT_CONFIGURED: entry(428, 'operation', false, 'Not configured', 'configure it first, as the message says'),
    HTTP_ERROR: entry(502, 'operation', true, 'HTTP request failed', 'retry later'),
    // rate-limit
    // Baileys-Neo (NABIL): local backpressure of the outbound send scheduler (PR #105); not a WhatsApp rate limit.
    SCHEDULER_QUEUE_FULL: entry(429, 'rate-limit', true, 'Outbound send queue full', 'wait for queued messages to drain'),
    RATE_LIMITED: entry(429, 'rate-limit', true, 'Rate limited by WhatsApp', 'slow down and retry later', { retryAfter: 60000 }),
    // internal
    INTERNAL: entry(500, 'internal', false, 'Internal error', 'report it with the cause'),
    UNKNOWN: entry(500, 'internal', false, 'Unknown error', 'report it with the cause')
});

/** The code a status code stands for when nothing more precise is known (errors from outside). */
const CODE_FOR_STATUS = Object.freeze({
    400: 'INVALID_ARGUMENT',
    401: 'LOGGED_OUT',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    408: 'TIMED_OUT',
    409: 'CONFLICT',
    411: 'MULTIDEVICE_MISMATCH',
    413: 'MEDIA_TOO_LARGE',
    422: 'UNEXPECTED_RESPONSE',
    426: 'UPGRADE_REQUIRED',
    428: 'CONNECTION_CLOSED',
    429: 'RATE_LIMITED',
    440: 'CONNECTION_REPLACED',
    499: 'CANCELLED',
    501: 'NOT_SUPPORTED',
    502: 'HTTP_ERROR',
    503: 'SERVICE_UNAVAILABLE',
    504: 'TIMED_OUT',
    515: 'RESTART_REQUIRED'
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

/** A catalog code for a status code: the mapped one, else the 4xx/5xx fallback. */
export const codeForStatus = (statusCode) => CODE_FOR_STATUS[statusCode] ?? (statusCode >= 400 && statusCode < 500 ? 'INVALID_ARGUMENT' : 'INTERNAL');

/** Whether a string is a catalog code. */
export const isRiftCode = (value) => typeof value === 'string' && Object.hasOwn(RIFT_CODES, value);

/** A code and the broader codes it refines, nearest first: INVALID_JID → [INVALID_JID, INVALID_ARGUMENT]. */
export const codeLineage = (code) => {
    const lineage = [code];
    for (let parent = RIFT_CODES[code]?.parent; parent && !lineage.includes(parent); parent = RIFT_CODES[parent]?.parent) {
        lineage.push(parent);
    }
    return lineage;
};

/** WhatsApp's error codes in an `<error code="..." text="..."/>` answer, and what each means. */
const SERVER_CODES = Object.freeze({
    400: 'SERVER_BAD_REQUEST',
    401: 'NOT_AUTHORIZED',
    403: 'NOT_ALLOWED',
    404: 'ITEM_NOT_FOUND',
    405: 'NOT_ALLOWED',
    406: 'NOT_ACCEPTABLE',
    408: 'TIMED_OUT',
    409: 'SERVER_CONFLICT',
    413: 'MEDIA_TOO_LARGE',
    429: 'RATE_LIMITED',
    500: 'SERVER_ERROR',
    501: 'NOT_SUPPORTED',
    503: 'SERVER_UNAVAILABLE',
    504: 'TIMED_OUT'
});

/** The catalog code for a code WhatsApp answered with: 404 is ITEM_NOT_FOUND, 403 NOT_ALLOWED ... */
export const codeForServerError = (serverCode) => SERVER_CODES[Number(serverCode)] ?? 'SERVER_ERROR';
