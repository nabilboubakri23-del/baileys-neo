// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: the library's error.
 *
 * A Rift is an `Error` that says what broke in WhatsApp terms and what to do about it: a stable
 * `code`, a `statusCode`, whether trying again can help (`retryable`, `retryAfter`), which account
 * it happened to (`jid`, `sessionId`), why WhatsApp dropped the connection (`disconnectReason`),
 * and a `hint`. It replaces Boom inside the library and stays readable by code written for Boom:
 * `isBoom`, `output.statusCode` and `output.payload` keep working, so `instanceof Boom` and
 * `lastDisconnect.error.output.statusCode` behave as before. Boom's HTTP helpers other than the
 * response shape (`reformat`, `typeof`) are gone.
 *
 *   throw new Rift('LOGGED_OUT', { jid })
 *   throw new Rift('message: "text" must be a string', { statusCode: 400 })   // Boom-style
 *
 *   sock.ev.on('connection.update', ({ lastDisconnect }) => {
 *       const error = Rift.from(lastDisconnect?.error)
 *       if (error.retryable) reconnect(error.retryAfter)
 *       console.log(String(error))   // Rift [LOGGED_OUT 401] Logged out of WhatsApp (jid=..., retryable=false)
 *   })
 */
import { codeForStatus, DISCONNECT_CODE_FOR_STATUS, DISCONNECT_REASON_FOR_STATUS, isRiftCode, RIFT_CODES } from './codes.js';

/** Node.js network errors: the connection dropped, so reconnecting can help. */
const NETWORK_ERRORS = new Set(['ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const statusOf = (error) => {
    const status = error?.statusCode ?? error?.output?.statusCode;
    return Number.isInteger(status) && status >= 100 && status <= 999 ? status : undefined;
};

export class Rift extends Error {
    /** The code came from the status code alone, so a disconnect may name it more precisely. */
    #generic = false;
    /** Fields the caller set, which the catalog never overrides. */
    #explicit = new Set();

    /**
     * @param codeOrMessage a catalog code (`'LOGGED_OUT'`) or a message
     * @param options code, message, statusCode, retryable, retryAfter, jid, sessionId,
     *     disconnectReason, data, cause, isOperational, hint
     */
    constructor(codeOrMessage, options = {}) {
        const opts = isObject(options) ? options : {};
        const named = isRiftCode(codeOrMessage) ? codeOrMessage : undefined;
        const code = isRiftCode(opts.code) ? opts.code : named ?? (typeof opts.code === 'string' && opts.code ? opts.code : codeForStatus(statusOf(opts) ?? 500));
        const entry = RIFT_CODES[code];
        const statusCode = statusOf(opts) ?? entry?.statusCode ?? 500;
        const message = named
            ? (typeof opts.message === 'string' && opts.message ? opts.message : entry.message)
            : codeOrMessage instanceof Error
                ? codeOrMessage.message
                : (typeof codeOrMessage === 'string' && codeOrMessage ? codeOrMessage : entry?.message ?? 'Unknown error');
        super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
        Object.defineProperty(this, 'name', { value: 'Rift', writable: true, configurable: true });
        /** Stable, upper snake case: what went wrong. */
        this.code = code;
        /** The status code (WhatsApp's `DisconnectReason` numbers for connection errors). */
        this.statusCode = statusCode;
        /** connection, auth, session, message, media, protocol, validation, rate-limit or internal. */
        this.category = entry?.category ?? (statusCode < 500 ? 'validation' : 'internal');
        /** Whether trying the same thing again can succeed. */
        this.retryable = typeof opts.retryable === 'boolean' ? opts.retryable : entry?.retryable ?? false;
        /** How long to wait before trying again, in ms, when known. */
        this.retryAfter = Number.isFinite(opts.retryAfter) ? opts.retryAfter : entry?.retryAfter;
        /** What to do about it. */
        this.hint = typeof opts.hint === 'string' ? opts.hint : entry?.hint;
        /** The account or chat it happened to. */
        this.jid = typeof opts.jid === 'string' ? opts.jid : undefined;
        /** The socket's `sessionId` (from the socket config), for bots running several sessions. */
        this.sessionId = opts.sessionId !== undefined && opts.sessionId !== null ? String(opts.sessionId) : undefined;
        /** Why WhatsApp ended the connection, as a `DisconnectReason` name, when it did. */
        this.disconnectReason = typeof opts.disconnectReason === 'string' ? opts.disconnectReason : entry?.disconnectReason;
        /** Extra details (the node, the field, the server's code). */
        this.data = opts.data ?? null;
        /** An expected runtime condition (network, account, input) rather than a bug. */
        this.isOperational = typeof opts.isOperational === 'boolean' ? opts.isOperational : code !== 'INTERNAL' && code !== 'UNKNOWN';
        /** When it happened (ms since the epoch). */
        this.timestamp = Date.now();
        /** A plain Boom-compatible marker for code that cannot use instanceof across packages. */
        this.isBoom = true;
        this.#generic = !named && !(typeof opts.code === 'string' && opts.code);
        for (const field of ['retryable', 'retryAfter', 'hint', 'disconnectReason']) {
            if (opts[field] !== undefined) this.#explicit.add(field);
        }
    }

    /** Switches to a more precise catalog code, keeping the message and what the caller set. */
    #recode(code) {
        const entry = RIFT_CODES[code];
        this.code = code;
        this.category = entry.category;
        if (!this.#explicit.has('retryable')) this.retryable = entry.retryable;
        if (!this.#explicit.has('retryAfter')) this.retryAfter = entry.retryAfter;
        if (!this.#explicit.has('hint')) this.hint = entry.hint;
        if (!this.#explicit.has('disconnectReason')) this.disconnectReason = entry.disconnectReason;
        this.isOperational = true;
        this.#generic = false;
    }

    /** Response data shared by `toResponse()` and the Boom-compatible `output` getter. */
    toResponse() {
        const data = isObject(this.data) ? this.data : {};
        return {
            statusCode: this.statusCode,
            headers: {},
            payload: {
                statusCode: this.statusCode,
                error: this.code,
                code: this.code,
                message: this.message,
                retryable: this.retryable,
                field: typeof data.field === 'string' ? data.field : undefined,
                operation: typeof data.operation === 'string' ? data.operation : undefined
            }
        };
    }

    /** Boom compatibility: `{ statusCode, headers, payload }`. */
    get output() {
        return this.toResponse();
    }

    /** Boom compatibility: a server-side (5xx) error. */
    get isServer() {
        return this.statusCode >= 500;
    }

    /** Whether this error has one of the codes: `error.is('LOGGED_OUT', 'SESSION_CLOSED')`. */
    is(...codes) {
        return codes.includes(this.code);
    }

    /** Adds the account and session it happened to, keeping what is already set; returns this. */
    withContext({ jid, sessionId, disconnect } = {}) {
        if (this.jid === undefined && typeof jid === 'string') this.jid = jid;
        if (this.sessionId === undefined && sessionId !== undefined && sessionId !== null) this.sessionId = String(sessionId);
        if (disconnect) {
            const precise = DISCONNECT_CODE_FOR_STATUS[this.statusCode];
            if (this.#generic && precise && precise !== this.code) this.#recode(precise);
            if (this.disconnectReason === undefined) this.disconnectReason = DISCONNECT_REASON_FOR_STATUS[this.statusCode] ?? 'connectionClosed';
        }
        return this;
    }

    /** Plain data, safe to log or send: no stack unless asked, causes summarized. */
    toJSON({ stack = false } = {}) {
        const json = { name: this.name, code: this.code, message: this.message, statusCode: this.statusCode, category: this.category, retryable: this.retryable };
        for (const field of ['retryAfter', 'hint', 'jid', 'sessionId', 'disconnectReason']) {
            if (this[field] !== undefined) json[field] = this[field];
        }
        if (this.data !== null) json.data = this.data;
        json.isOperational = this.isOperational;
        json.timestamp = this.timestamp;
        if (this.cause !== undefined) json.cause = this.cause instanceof Error ? { name: this.cause.name, message: this.cause.message, ...(this.cause.code ? { code: this.cause.code } : {}) } : this.cause;
        if (stack) json.stack = this.stack;
        return json;
    }

    /** `Rift [LOGGED_OUT 401] Logged out of WhatsApp (jid=..., retryable=false)` */
    toString() {
        const context = [
            this.jid && `jid=${this.jid}`,
            this.sessionId && `session=${this.sessionId}`,
            this.disconnectReason && `reason=${this.disconnectReason}`,
            `retryable=${this.retryable}`
        ].filter(Boolean).join(', ');
        return `${this.name} [${this.code} ${this.statusCode}] ${this.message} (${context})`;
    }

    /** Whether a value is a Rift. */
    static isRift(value) {
        return value instanceof Rift;
    }

    /** Ecosystem adapter: recognizes Rift errors where a Boom-shaped predicate is expected. */
    static isBoomError(value) {
        return Rift.isRift(value);
    }

    /**
     * Any thrown value as a Rift: a Rift is returned as it is (with the context added), a Boom or
     * an error with a status code keeps it, anything else becomes INTERNAL with it as the cause.
     */
    static from(value, context = {}) {
        if (value instanceof Rift) return value.withContext(context);
        const ctx = isObject(context) ? context : {};
        const base = { jid: ctx.jid, sessionId: ctx.sessionId };
        let rift;
        if (value instanceof Error) {
            const statusCode = statusOf(value);
            rift = new Rift(value.message || value.name, {
                ...base,
                ...(statusCode ? { statusCode } : { code: 'INTERNAL' }),
                ...(isRiftCode(value.code) ? { code: value.code } : {}),
                ...(!statusCode && NETWORK_ERRORS.has(value.code) ? { code: 'CONNECTION_LOST', statusCode: 408, data: { errno: value.code } } : {}),
                ...(value.data !== undefined && value.data !== null ? { data: value.data } : {}),
                cause: value
            });
            if (value.stack) rift.stack = value.stack.replace(/^[^\n]*/, `Rift: ${rift.message}`);
        }
        else if (value === undefined || value === null) {
            rift = new Rift('UNKNOWN', base);
        }
        else {
            rift = new Rift(typeof value === 'string' ? value : 'Unknown error', { ...base, code: 'UNKNOWN', data: typeof value === 'string' ? null : value });
        }
        return rift.withContext({ disconnect: ctx.disconnect });
    }

    /** Whether reconnecting after this connection error can help (any thrown value). */
    static shouldReconnect(value) {
        return value === undefined || value === null ? true : Rift.from(value).retryable;
    }
}

/** The catalog: every code with its status, category, retryable flag and hint. */
Rift.CODES = RIFT_CODES;

export { RIFT_CODES };
export default Rift;
