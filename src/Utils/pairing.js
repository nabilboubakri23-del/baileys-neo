// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Utils/pairing.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
/**
 * startPairing: links a fresh auth state to a WhatsApp account and resolves once it is connected.
 *
 * It drives a socket the caller made (or makes one with a factory) instead of building its own:
 *
 *   1. checks every argument first (E.164 number, custom code, timeout, signal, callbacks);
 *   2. refuses a destroyed socket, an auth state that is already paired, and a second pairing on the
 *      same socket or number;
 *   3. starts the connection when the socket is idle;
 *   4. `code`: asks for a pairing code on the first QR of each connection, reusing the same code after
 *      a reconnect, so the code shown to the user stays valid; `qr`: hands every QR to `onQr`;
 *   5. follows the restart WhatsApp asks for after pairing: a socket created with `autoConnect: false`
 *      reconnects on its own; a destroyed socket is replaced by the factory, when there is one;
 *   6. resolves on `connection: 'open'`, and rejects with one Rift on timeout, abort, expired QR codes or
 *      a close no reconnect follows. Every listener, timer and lock is released however it ends.
 *
 * It reuses `requestPairingCode` and the socket's own reconnect policy; nothing about the protocol changes.
 */
import { Rift } from '../Rift/index.js';
import { jidNormalizedUser } from '../WABinary/index.js';

const OPERATION = 'startPairing';
const DEFAULTS = Object.freeze({ timeoutMs: 300_000, maxRestarts: 3, closeOnFailure: true });
/** setTimeout keeps a delay in a signed 32-bit integer; anything longer fires at once. */
const MAX_TIMEOUT_MS = 2_147_483_647;
const MIN_TIMEOUT_MS = 1_000;
const MAX_RESTARTS = 20;
const CODE_PATTERN = /^[A-Za-z0-9]{8}$/;

/** Sockets and phone numbers with a pairing in progress; both are released when it settles. */
const activeSockets = new WeakSet();
const activeNumbers = new Set();

const invalid = (field, message) => new Rift('INVALID_ARGUMENT', message, { operation: OPERATION, field });

/**
 * An international phone number as digits only, or undefined when it is not one. Spaces, dashes,
 * dots, brackets and one leading + are ignored; E.164 allows 7 to 15 digits, without a leading 0.
 * `requestPairingCode` and `onWhatsApp` read numbers with it too.
 */
export const normalizePhoneNumber = (value) => {
    if (typeof value !== 'string') {
        return undefined;
    }
    const digits = value.trim().replace(/^\+/, '').replace(/[\s\-.()]/g, '');
    return /^[1-9]\d{6,14}$/.test(digits) ? digits : undefined;
};

const isSocket = (value) => !!value
    && typeof value === 'object'
    && typeof value.ev?.on === 'function'
    && typeof value.ev?.off === 'function'
    && typeof value.authState?.creds === 'object'
    && value.authState.creds !== null;

const isSignal = (value) => !!value
    && typeof value === 'object'
    && typeof value.aborted === 'boolean'
    && typeof value.addEventListener === 'function'
    && typeof value.removeEventListener === 'function';

/** True when the auth state already belongs to an account: a finished code pairing or a QR pairing. */
const isPaired = (creds) => creds.registered === true || !!creds.account;

const statusOf = (sock) => (typeof sock.getStatus === 'function' ? sock.getStatus() : sock.status);

const readOptions = (options) => {
    if (options === undefined || options === null) {
        options = {};
    }
    if (typeof options !== 'object' || Array.isArray(options)) {
        throw invalid('options', 'startPairing options must be an object');
    }
    const method = options.method ?? (options.phoneNumber !== undefined ? 'code' : 'qr');
    if (method !== 'code' && method !== 'qr') {
        throw invalid('method', 'method must be "code" or "qr"');
    }
    let phoneNumber;
    if (options.phoneNumber !== undefined) {
        phoneNumber = normalizePhoneNumber(options.phoneNumber);
        if (!phoneNumber) {
            throw invalid('phoneNumber', 'phoneNumber must be an international number, 7 to 15 digits (for example +212 600-000000)');
        }
    }
    else if (method === 'code') {
        throw invalid('phoneNumber', 'pairing by code needs phoneNumber, the account\'s international number');
    }
    if (options.customCode !== undefined) {
        if (method !== 'code') {
            throw invalid('customCode', 'customCode only applies to method "code"');
        }
        if (typeof options.customCode !== 'string' || !CODE_PATTERN.test(options.customCode)) {
            throw invalid('customCode', 'customCode must be exactly 8 letters or digits');
        }
    }
    const timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
    if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_TIMEOUT_MS || timeoutMs > MAX_TIMEOUT_MS) {
        throw invalid('timeoutMs', `timeoutMs must be an integer from ${MIN_TIMEOUT_MS} to ${MAX_TIMEOUT_MS}`);
    }
    const maxRestarts = options.maxRestarts ?? DEFAULTS.maxRestarts;
    if (!Number.isInteger(maxRestarts) || maxRestarts < 0 || maxRestarts > MAX_RESTARTS) {
        throw invalid('maxRestarts', `maxRestarts must be an integer from 0 to ${MAX_RESTARTS}`);
    }
    if (options.signal !== undefined && !isSignal(options.signal)) {
        throw invalid('signal', 'signal must be an AbortSignal');
    }
    for (const field of ['onCode', 'onQr']) {
        if (options[field] !== undefined && typeof options[field] !== 'function') {
            throw invalid(field, `${field} must be a function`);
        }
    }
    const closeOnFailure = options.closeOnFailure ?? DEFAULTS.closeOnFailure;
    if (typeof closeOnFailure !== 'boolean') {
        throw invalid('closeOnFailure', 'closeOnFailure must be true or false');
    }
    if (options.logger !== undefined && (typeof options.logger !== 'object' || options.logger === null)) {
        throw invalid('logger', 'logger must be a logger object (debug, warn)');
    }
    return {
        method,
        phoneNumber,
        customCode: options.customCode,
        timeoutMs,
        maxRestarts,
        signal: options.signal,
        onCode: options.onCode,
        onQr: options.onQr,
        closeOnFailure,
        logger: options.logger
    };
};

/**
 * Whether a pairing started by `startPairing` is in progress for a phone number (any format
 * `startPairing` accepts) or for a socket.
 */
export const isPairingActive = (target) => {
    if (target && typeof target === 'object') {
        return activeSockets.has(target);
    }
    const digits = normalizePhoneNumber(target);
    return digits ? activeNumbers.has(digits) : false;
};

/**
 * Pairs a socket by pairing code or QR code and resolves once the connection is open.
 * `target` is a socket, or a function returning one (called again when WhatsApp's post-pairing
 * restart destroys a socket created with `autoConnect: true`).
 */
export const startPairing = async (target, options) => {
    const factory = typeof target === 'function' ? target : undefined;
    if (!factory && !isSocket(target)) {
        throw invalid('socket', 'startPairing needs a socket from makeWASocket, or a function that returns one');
    }
    const opts = readOptions(options);
    const { method, phoneNumber, customCode, timeoutMs, maxRestarts, signal, onCode, onQr, closeOnFailure, logger } = opts;
    if (signal?.aborted) {
        throw new Rift('CANCELLED', 'Pairing was cancelled before it started', { operation: OPERATION, cause: signal.reason });
    }
    const makeSocket = async () => {
        let sock;
        try {
            sock = await factory();
        }
        catch (err) {
            // always PAIRING_FAILED with the factory's error as cause, so every rejection names startPairing
            throw Rift.wrap(err, 'PAIRING_FAILED', 'The socket factory failed', { operation: OPERATION, override: true });
        }
        if (!isSocket(sock)) {
            throw invalid('socket', 'the socket factory must return a socket from makeWASocket');
        }
        return sock;
    };
    /** Why a socket cannot be paired here, or undefined. Synchronous, so the check and the lock below are one step. */
    const refusal = (sock) => {
        if (statusOf(sock) === 'destroyed') {
            return new Rift('SOCKET_DESTROYED', 'The socket was destroyed; create a new one to pair', { operation: OPERATION });
        }
        if (isPaired(sock.authState.creds)) {
            return new Rift('ALREADY_PAIRED', 'This auth state is already paired; log out or use a new auth state to pair again', { operation: OPERATION });
        }
        if (activeSockets.has(sock)) {
            return new Rift('CONFLICT', 'A pairing is already in progress on this socket', { operation: OPERATION, data: { phoneNumber } });
        }
        if (signal?.aborted) {
            return new Rift('CANCELLED', 'Pairing was cancelled before it started', { operation: OPERATION, cause: signal.reason });
        }
        return undefined;
    };
    if (phoneNumber && activeNumbers.has(phoneNumber)) {
        throw new Rift('CONFLICT', `A pairing for ${phoneNumber} is already in progress`, { operation: OPERATION, data: { phoneNumber } });
    }
    let sock;
    if (factory) {
        // Baileys-Neo (NABIL): hold the number while the factory runs, so two calls cannot both pass the check
        if (phoneNumber) {
            activeNumbers.add(phoneNumber);
        }
        let error;
        try {
            sock = await makeSocket();
            error = refusal(sock);
            if (error && !Rift.isRift(error, 'CONFLICT')) {
                // a socket the factory made for a pairing that cannot run is ended; one another pairing holds is left to it
                await stopSocket(sock, logger);
            }
        }
        catch (err) {
            error = err;
        }
        if (error) {
            if (phoneNumber) {
                activeNumbers.delete(phoneNumber);
            }
            throw error;
        }
    }
    else {
        sock = target;
        const error = refusal(sock);
        if (error) {
            throw error;
        }
    }
    activeSockets.add(sock);
    if (phoneNumber) {
        activeNumbers.add(phoneNumber);
    }
    return new Promise((resolve, reject) => {
        let settled = false;
        let paired = false;
        let code;
        let codeRequested = false;
        let wroteCreds = false;
        let restarts = 0;
        let qrCount = 0;
        let closeCheck;
        const timer = setTimeout(() => fail(new Rift('TIMED_OUT', `Pairing did not finish within ${timeoutMs} ms`, { operation: OPERATION, data: { timeoutMs } })), timeoutMs);
        const onAbort = () => fail(new Rift('CANCELLED', 'Pairing was cancelled', { operation: OPERATION, cause: signal.reason }));
        signal?.addEventListener('abort', onAbort, { once: true });

        const detach = () => {
            try {
                sock.ev.off('connection.update', onUpdate);
            }
            catch (err) {
                // a destroyed emitter may refuse; the listener is gone with it
                logger?.debug?.({ err }, 'startPairing: removing the listener failed');
            }
        };
        const release = () => {
            clearTimeout(timer);
            clearImmediate(closeCheck);
            signal?.removeEventListener('abort', onAbort);
            detach();
            activeSockets.delete(sock);
            if (phoneNumber) {
                activeNumbers.delete(phoneNumber);
            }
        };
        const succeed = (open) => {
            if (settled)
                return;
            settled = true;
            release();
            const me = sock.authState.creds.me;
            resolve({
                method,
                jid: me?.id ? jidNormalizedUser(me.id) : undefined,
                lid: me?.lid ? jidNormalizedUser(me.lid) : undefined,
                code,
                open,
                restarts,
                socket: sock
            });
        };
        const fail = (error) => {
            if (settled)
                return;
            settled = true;
            release();
            const creds = sock.authState.creds;
            if (wroteCreds && !isPaired(creds)) {
                // Baileys-Neo (NABIL): undo what requestPairingCode wrote, so the same auth state can pair again
                creds.me = undefined;
                creds.pairingCode = undefined;
                try {
                    sock.ev.emit?.('creds.update', { me: undefined, pairingCode: undefined });
                }
                catch (err) {
                    logger?.debug?.({ err }, 'startPairing: creds.update after a failed pairing was refused');
                }
            }
            const done = () => reject(error);
            if (closeOnFailure || factory) {
                stopSocket(sock, logger, !!factory).then(done, done);
            }
            else {
                done();
            }
        };
        const attach = () => {
            sock.ev.on('connection.update', onUpdate);
            const status = statusOf(sock);
            if (status === 'idle' || status === 'closed') {
                Promise.resolve(sock.connect?.()).catch((err) => {
                    // the close that rejects connect() also reaches onUpdate, which decides what follows
                    logger?.debug?.({ err }, 'startPairing: connect() rejected');
                });
            }
        };
        const call = async (fn, value, info) => {
            try {
                await fn(value, info);
            }
            catch (err) {
                fail(Rift.wrap(err, 'PAIRING_FAILED', `${fn === onCode ? 'onCode' : 'onQr'} threw`, { operation: OPERATION, override: true }));
            }
        };
        const requestCode = async () => {
            codeRequested = true;
            wroteCreds = true;
            let next;
            const asked = sock;
            try {
                next = await asked.requestPairingCode(phoneNumber, customCode ?? code);
            }
            catch (err) {
                if (settled)
                    return;
                const status = statusOf(asked);
                if (asked !== sock || (status !== 'connecting' && status !== 'open') || Rift.isRift(err, 'CONNECTION_CLOSED', 'CONNECTION_LOST')) {
                    // the connection ended under the request; the close decides what follows and the next QR asks again
                    logger?.debug?.({ err }, 'startPairing: the pairing code request ended with its connection');
                    return;
                }
                fail(Rift.isRift(err, 'ALREADY_PAIRED')
                    ? new Rift('ALREADY_PAIRED', err.message, { operation: OPERATION, cause: err })
                    : Rift.wrap(err, 'PAIRING_FAILED', 'WhatsApp did not accept the pairing code request', { operation: OPERATION, override: true }));
                return;
            }
            if (settled || next === code)
                return;
            code = next;
            if (onCode)
                await call(onCode, code, { phoneNumber, restarts });
        };
        const afterClose = (error) => {
            if (settled)
                return;
            const status = statusOf(sock);
            if (status === 'reconnecting' || status === 'connecting' || status === 'open') {
                restarts += 1;
                if (!paired && restarts > maxRestarts) {
                    fail(new Rift('PAIRING_FAILED', `The connection closed ${restarts} times before pairing finished`, { operation: OPERATION, cause: error, data: { restarts } }));
                }
                return;
            }
            if (status === 'destroyed' && factory && (paired || Rift.shouldReconnect(error))) {
                restarts += 1;
                if (!paired && restarts > maxRestarts) {
                    fail(new Rift('PAIRING_FAILED', `The connection closed ${restarts} times before pairing finished`, { operation: OPERATION, cause: error, data: { restarts } }));
                    return;
                }
                detach();
                activeSockets.delete(sock);
                makeSocket().then((next) => {
                    if (settled) {
                        return stopSocket(next, logger, true);
                    }
                    if (statusOf(next) === 'destroyed') {
                        fail(new Rift('SOCKET_DESTROYED', 'The socket factory returned a destroyed socket', { operation: OPERATION }));
                        return undefined;
                    }
                    sock = next;
                    activeSockets.add(sock);
                    codeRequested = false;
                    attach();
                }, fail);
                return;
            }
            if (paired) {
                // pairing finished; this socket cannot follow the restart, a new one from the saved auth state can
                succeed(false);
                return;
            }
            if (Rift.isRift(error, 'QR_EXPIRED')) {
                fail(new Rift('QR_EXPIRED', `Pairing did not finish before the QR codes ran out (${qrCount} shown)`, { operation: OPERATION, cause: error }));
                return;
            }
            fail(new Rift('PAIRING_FAILED', `The connection closed before pairing finished${error?.code ? ` (${error.code})` : ''}`, { operation: OPERATION, cause: error, data: { reason: error?.code } }));
        };
        function onUpdate(update) {
            if (settled || !update)
                return;
            if (update.isNewLogin) {
                paired = true;
            }
            if (update.qr && !paired) {
                qrCount += 1;
                if (method === 'code' && !codeRequested) {
                    void requestCode();
                }
                else if (method === 'qr' && onQr) {
                    void call(onQr, update.qr, { count: qrCount, restarts });
                }
            }
            if (update.connection === 'open') {
                succeed(true);
            }
            else if (update.connection === 'close') {
                codeRequested = false;
                const error = update.lastDisconnect?.error;
                // the socket decides on a reconnect just after it emits the close; read its status then
                clearImmediate(closeCheck);
                closeCheck = setImmediate(() => afterClose(error));
            }
        }
        attach();
    });
};

/** Ends a pairing socket: `disconnect()` keeps a caller's socket reusable, `end()` releases one we made. */
async function stopSocket(sock, logger, owned = true) {
    const status = statusOf(sock);
    if (status === 'destroyed') {
        return;
    }
    try {
        if (!owned && typeof sock.disconnect === 'function') {
            await sock.disconnect(new Rift('CANCELLED', 'Pairing ended', { operation: OPERATION }));
        }
        else if (typeof sock.end === 'function') {
            await sock.end(new Rift('CANCELLED', 'Pairing ended', { operation: OPERATION }));
        }
    }
    catch (err) {
        logger?.warn?.({ err }, 'startPairing: closing the socket after a failed pairing failed');
    }
}
