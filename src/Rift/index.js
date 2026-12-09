// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: the library's error system.
 *
 * Every error Baileys-Neo raises is a Rift: an `Error` that says what broke in WhatsApp terms and
 * what to do about it. A stable `code` from one catalog, its `statusCode` and `category`, whether
 * trying again can help (`retryable`, `retryAfter`, `hint`), which account and session it happened
 * to (`jid`, `sessionId`), why WhatsApp dropped the connection (`disconnectReason`), and the
 * details (`data`, `cause`). It prints as a colored block in a terminal and as plain JSON in logs.
 *
 *   throw new Rift('INVALID_ARGUMENT', 'poll: "values" must be an array', { data: { field: 'values' } })
 *   throw new Rift('LOGGED_OUT', { jid })
 *
 *   sock.ev.on('connection.update', ({ lastDisconnect }) => {
 *       const error = Rift.from(lastDisconnect?.error)
 *       console.error(error)                      // colored block in a terminal
 *       if (error.retryable) reconnect(error.retryAfter)
 *   })
 */
import { inspect } from 'node:util';
import { codeForStatus, DISCONNECT_CODE_FOR_STATUS, DISCONNECT_REASON_FOR_STATUS, isRiftCode, RIFT_CODES } from './codes.js';
import { formatRift, RIFT_CATEGORY_COLORS, supportsColor } from './format.js';

/** Node.js network errors: the connection dropped, so reconnecting can help. */
const NETWORK_ERRORS = new Set(['ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN']);
/** A code is upper snake case: catalog codes and your own. */
const CODE_PATTERN = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
/** Fields the caller may set, which a later, more precise code never overrides. */
const ADVICE_FIELDS = ['retryable', 'retryAfter', 'hint', 'disconnectReason'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const validStatus = (value) => (Number.isInteger(value) && value >= 100 && value <= 999 ? value : undefined);
/** The status code of a foreign error: `statusCode`, Boom's `output.statusCode`, or fetch's `status`. */
const statusOf = (error) => validStatus(error?.statusCode) ?? validStatus(error?.output?.statusCode) ?? validStatus(error?.status);

export class Rift extends Error {
    /** The code came from a status code alone, so a disconnect may name it more precisely. */
    #generic = false;
    /** Advice fields the caller set. */
    #explicit = new Set();

    /**
     * @param code a catalog code (`'LOGGED_OUT'`) or your own upper snake case code
     * @param message what happened; the catalog message when left out
     * @param options statusCode, retryable, retryAfter, hint, jid, sessionId, disconnectReason,
     *     data, cause, isOperational
     */
    constructor(code, message, options) {
        if (isObject(message)) {
            options = message;
            message = undefined;
        }
        const opts = isObject(options) ? options : {};
        const coded = typeof code === 'string' && CODE_PATTERN.test(code);
        const finalCode = coded ? code : 'UNKNOWN';
        const entry = RIFT_CODES[finalCode];
        const text = typeof message === 'string' && message
            ? message
            : !coded && typeof code === 'string' && code ? code : entry?.message ?? 'Unknown error';
        super(text, opts.cause !== undefined ? { cause: opts.cause } : undefined);
        Object.defineProperty(this, 'name', { value: 'Rift', writable: true, configurable: true, enumerable: false });
        /** Stable, upper snake case: what went wrong. */
        this.code = finalCode;
        /** The status code (WhatsApp's `DisconnectReason` numbers for connection errors). */
        this.statusCode = validStatus(opts.statusCode) ?? entry?.statusCode ?? 500;
        /** Where the problem is: connection, auth, session, protocol, message, media, validation, ... */
        this.category = entry?.category ?? (this.statusCode < 500 ? 'operation' : 'internal');
        /** Whether trying the same thing again can succeed. */
        this.retryable = typeof opts.retryable === 'boolean' ? opts.retryable : entry?.retryable ?? false;
        /** How long to wait before trying again, in ms, when known. */
        this.retryAfter = Number.isFinite(opts.retryAfter) && opts.retryAfter >= 0 ? opts.retryAfter : entry?.retryAfter;
        /** What to do about it. */
        this.hint = typeof opts.hint === 'string' && opts.hint ? opts.hint : entry?.hint;
        /** The account or chat it happened to. */
        this.jid = typeof opts.jid === 'string' && opts.jid ? opts.jid : undefined;
        /** The socket's `sessionId`, for processes running several sessions. */
        this.sessionId = opts.sessionId !== undefined && opts.sessionId !== null && opts.sessionId !== '' ? String(opts.sessionId) : undefined;
        /** Why WhatsApp ended the connection, as a `DisconnectReason` name, when it did. */
        this.disconnectReason = typeof opts.disconnectReason === 'string' ? opts.disconnectReason : entry?.disconnectReason;
        /** Extra details: the node, the field, the server's code. */
        this.data = opts.data ?? null;
        /** An expected runtime condition (network, account, input) rather than a bug. */
        this.isOperational = typeof opts.isOperational === 'boolean' ? opts.isOperational : finalCode !== 'INTERNAL' && finalCode !== 'UNKNOWN';
        /** When it happened (ms since the epoch). */
        this.timestamp = Date.now();
        this.#generic = Boolean(opts[GENERIC]);
        for (const field of ADVICE_FIELDS) {
            if (opts[field] !== undefined) this.#explicit.add(field);
        }
    }

    /** Whether this error has one of the codes: `error.is('LOGGED_OUT', 'SESSION_CLOSED')`. */
    is(...codes) {
        return codes.includes(this.code);
    }

    /** Adds the account and session it happened to, keeping what is already set; returns this. */
    withContext({ jid, sessionId, disconnect } = {}) {
        if (this.jid === undefined && typeof jid === 'string' && jid) this.jid = jid;
        if (this.sessionId === undefined && sessionId !== undefined && sessionId !== null && sessionId !== '') this.sessionId = String(sessionId);
        if (disconnect) {
            const precise = DISCONNECT_CODE_FOR_STATUS[this.statusCode];
            if (this.#generic && precise && precise !== this.code) this.#recode(precise);
            if (this.disconnectReason === undefined) this.disconnectReason = DISCONNECT_REASON_FOR_STATUS[this.statusCode] ?? 'connectionClosed';
        }
        return this;
    }

    /** Switches to a more precise catalog code, keeping the message and what the caller set. */
    #recode(code) {
        const entry = RIFT_CODES[code];
        this.code = code;
        this.category = entry.category;
        for (const field of ADVICE_FIELDS) {
            if (!this.#explicit.has(field)) this[field] = entry[field];
        }
        this.isOperational = true;
        this.#generic = false;
    }

    /** Plain data, safe to log or send: no stack unless asked, the cause summarized. */
    toJSON({ stack = false } = {}) {
        const json = { name: this.name, code: this.code, message: this.message, statusCode: this.statusCode, category: this.category, retryable: this.retryable };
        for (const field of ['retryAfter', 'hint', 'jid', 'sessionId', 'disconnectReason']) {
            if (this[field] !== undefined) json[field] = this[field];
        }
        if (this.data !== null) json.data = this.data;
        json.isOperational = this.isOperational;
        json.timestamp = this.timestamp;
        if (this.cause !== undefined) {
            json.cause = this.cause instanceof Rift
                ? this.cause.toJSON()
                : this.cause instanceof Error ? { name: this.cause.name, message: this.cause.message, ...(this.cause.code !== undefined ? { code: this.cause.code } : {}) } : this.cause;
        }
        if (stack) json.stack = this.stack;
        return json;
    }

    /** One line, no colors: `Rift [LOGGED_OUT 401] Logged out of WhatsApp (jid=..., retryable=false)` */
    toString() {
        const context = [
            this.jid && `jid=${this.jid}`,
            this.sessionId && `session=${this.sessionId}`,
            this.disconnectReason && `reason=${this.disconnectReason}`,
            `retryable=${this.retryable}`
        ].filter(Boolean).join(', ');
        return `${this.name} [${this.code} ${this.statusCode}] ${this.message} (${context})`;
    }

    /** A block for the terminal, colored by category and retry advice. */
    format(options) {
        return formatRift(this, options);
    }

    /** `console.log(error)` and `util.inspect(error)` show the formatted block with the stack. */
    [inspect.custom](depth, options) {
        return formatRift(this, { colors: Boolean(options?.colors), stack: true });
    }

    /** Whether a value is a Rift. */
    static isRift(value) {
        return value instanceof Rift;
    }

    /**
     * Any thrown value as a Rift, never throwing: a Rift is returned as it is (with the context
     * added), an error with a status code keeps it, a Node.js network error becomes
     * CONNECTION_LOST, anything else INTERNAL (an Error) or UNKNOWN with it as the cause.
     */
    static from(value, context = {}) {
        const ctx = isObject(context) ? context : {};
        if (value instanceof Rift) return value.withContext(ctx);
        const base = { jid: ctx.jid, sessionId: ctx.sessionId };
        let rift;
        if (value instanceof Error) {
            const statusCode = statusOf(value);
            const ownCode = typeof value.code === 'string' && isRiftCode(value.code) ? value.code : undefined;
            const shared = { ...base, cause: value, ...(value.data !== undefined && value.data !== null ? { data: value.data } : {}) };
            if (ownCode) {
                rift = new Rift(ownCode, value.message, { ...shared, ...(statusCode ? { statusCode } : {}) });
            }
            else if (statusCode) {
                rift = new Rift(codeForStatus(statusCode), value.message, { ...shared, statusCode, [GENERIC]: true });
            }
            else if (NETWORK_ERRORS.has(value.code)) {
                rift = new Rift('CONNECTION_LOST', value.message, { ...shared, data: { errno: value.code } });
            }
            else {
                rift = new Rift('INTERNAL', value.message || value.name, shared);
            }
            if (typeof value.stack === 'string') rift.stack = value.stack.replace(/^[^\n]*/, `Rift: ${rift.message}`);
        }
        else if (value === undefined || value === null) {
            rift = new Rift('UNKNOWN', base);
        }
        else if (typeof value === 'string') {
            rift = new Rift('UNKNOWN', value, base);
        }
        else {
            rift = new Rift('UNKNOWN', { ...base, data: value });
        }
        return rift.withContext({ disconnect: ctx.disconnect });
    }

    /**
     * The error for a connection WhatsApp ended with a status code: the precise code for it
     * (401 is LOGGED_OUT, 440 CONNECTION_REPLACED, 515 RESTART_REQUIRED ...), else CONNECTION_FAILED.
     */
    static disconnect(statusCode, message, options = {}) {
        const status = validStatus(Number(statusCode)) ?? 500;
        const code = DISCONNECT_CODE_FOR_STATUS[status] ?? 'CONNECTION_FAILED';
        const opts = isObject(options) ? options : {};
        return new Rift(code, message, {
            ...opts,
            statusCode: status,
            disconnectReason: opts.disconnectReason ?? DISCONNECT_REASON_FOR_STATUS[status] ?? 'connectionClosed'
        });
    }

    /** Whether reconnecting after this connection error can help (any thrown value). */
    static shouldReconnect(value) {
        return value === undefined || value === null ? true : Rift.from(value, { disconnect: true }).retryable;
    }
}

/** Private option: the code was derived from a status code only. */
const GENERIC = Symbol('rift.generic');

/** The catalog: every code with its status, category, retry advice and hint. */
Rift.CODES = RIFT_CODES;
/** The color of each category in `format()`. */
Rift.CATEGORY_COLORS = RIFT_CATEGORY_COLORS;
/** Whether `format()` colors by default here. */
Rift.supportsColor = supportsColor;

export { RIFT_CODES, RIFT_CATEGORY_COLORS };
export default Rift;
