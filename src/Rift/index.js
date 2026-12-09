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
import { STATUS_CODES } from 'node:http';
import { inspect } from 'node:util';
import { codeForServerError, codeForStatus, codeLineage, DISCONNECT_CODE_FOR_STATUS, DISCONNECT_REASON_FOR_STATUS, isRiftCode, RIFT_CODES } from './codes.js';
import { formatRift, RIFT_CATEGORY_COLORS, supportsColor } from './format.js';

/** Node.js network errors: the connection dropped, so reconnecting can help. */
const NETWORK_ERRORS = new Set(['ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN']);
/** A code is upper snake case: catalog codes and your own. */
const CODE_PATTERN = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
/** Fields the caller may set, which a later, more precise code never overrides. */
const ADVICE_FIELDS = ['retryable', 'retryAfter', 'handledBy', 'hint', 'disconnectReason'];
/** How deep `toJSON` follows a chain of causes. */
const MAX_CAUSE_DEPTH = 5;
/** What a client is told about an error whose details stay private (Boom's rule: 5xx and bugs). */
const HIDDEN_MESSAGE = 'An internal server error occurred';

/**
 * Where a validation message names the call and the argument, by the library's own convention:
 * `operation: "field" must ...`, `operation: field must ...`. Used only when the thrower did not
 * pass `operation` and `field`.
 */
const OPERATION_PATTERN = /^([A-Za-z_$][\w$]*(?:\.[\w$]+)*)(?:\(\))?: (.*)$/s;
const QUOTED_FIELD_PATTERN = /^"([\w$]+(?:[.\[\]\w$]*)?)"/;
const BARE_FIELD_PATTERN = /^([A-Za-z_$][\w$]*(?:\.[\w$]+)*) (?:must|is|are|needs|should|cannot|has|expects)\b/;
/** `Plugin "x": "initialize" must ...`: a quoted field after a subject. */
const NAMED_FIELD_PATTERN = /: "([\w$]+)" (?:must|is|are|needs|should|cannot|has|expects)\b/;
const parseValidation = (message) => {
    const named = OPERATION_PATTERN.exec(message);
    const rest = named ? named[2] : message;
    const field = QUOTED_FIELD_PATTERN.exec(rest)?.[1] ?? BARE_FIELD_PATTERN.exec(rest)?.[1] ?? NAMED_FIELD_PATTERN.exec(rest)?.[1];
    return {
        operation: named?.[1],
        field: field && /^[A-Z][a-z]/.test(field) && !field.includes('.') ? field[0].toLowerCase() + field.slice(1) : field
    };
};
const text = (value) => (typeof value === 'string' && value ? value : undefined);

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
     * @param options statusCode, retryable, retryAfter, handledBy, hint, operation, field, jid,
     *     sessionId, disconnectReason, data, cause, isOperational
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
        const finalMessage = typeof message === 'string' && message
            ? message
            : !coded && typeof code === 'string' && code ? code : entry?.message ?? 'Unknown error';
        super(finalMessage, opts.cause !== undefined ? { cause: opts.cause } : undefined);
        // the stack starts where the error was raised, not inside Rift
        Error.captureStackTrace?.(this, typeof opts[CALLER] === 'function' ? opts[CALLER] : new.target);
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
        /** 'library' when Baileys-Neo already recovers on its own; absent when it is the caller's job. */
        this.handledBy = opts.handledBy === 'library' ? 'library' : opts.handledBy === 'caller' ? undefined : entry?.handledBy;
        /** What to do about it. */
        this.hint = text(opts.hint) ?? entry?.hint;
        const parsed = this.category === 'validation' && (opts.operation === undefined || opts.field === undefined) ? parseValidation(finalMessage) : {};
        /** The call that failed: `sendMessage`, `groupParticipantsUpdate`, `poll` ... */
        this.operation = text(opts.operation) ?? parsed.operation;
        /** The argument that was wrong, for validation errors: `options`, `jid`, `buttons` ... */
        this.field = text(opts.field) ?? parsed.field;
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

    /**
     * Whether this error has one of the codes, or refines one: `error.is('LOGGED_OUT', 'SESSION_CLOSED')`;
     * an INVALID_JID is also `is('INVALID_ARGUMENT')`, an ITEM_NOT_FOUND also `is('SERVER_ERROR')`.
     */
    is(...codes) {
        return codeLineage(this.code).some((code) => codes.includes(code));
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
        return this.#json(stack, 0);
    }

    #json(stack, depth) {
        const json = { name: this.name, code: this.code, message: this.message, statusCode: this.statusCode, category: this.category, retryable: this.retryable };
        for (const field of ['retryAfter', 'handledBy', 'hint', 'operation', 'field', 'jid', 'sessionId', 'disconnectReason']) {
            if (this[field] !== undefined) json[field] = this[field];
        }
        if (this.data !== null) json.data = this.data;
        json.isOperational = this.isOperational;
        json.timestamp = this.timestamp;
        if (this.cause !== undefined && depth < MAX_CAUSE_DEPTH) {
            json.cause = this.cause instanceof Rift
                ? this.cause.#json(false, depth + 1)
                : this.cause instanceof Error ? { name: this.cause.name, message: this.cause.message, ...(this.cause.code !== undefined ? { code: this.cause.code } : {}) } : this.cause;
        }
        if (stack) json.stack = this.stack;
        return json;
    }

    /**
     * An HTTP answer for a bot's own API or dashboard, safe to send to a client: a valid HTTP status,
     * a `Retry-After` header when known, and a payload. Like Boom, the message and details of a 5xx
     * or a bug stay private (the catalog's plain message is sent instead); `expose: true` sends them.
     */
    toResponse({ expose } = {}) {
        const known = (status) => Boolean(STATUS_CODES[status]) && status >= 400;
        const statusCode = known(this.statusCode) ? this.statusCode : this.statusCode >= 500 || this.statusCode < 400 ? 500 : 400;
        const shown = typeof expose === 'boolean' ? expose : this.isOperational && statusCode < 500;
        const entry = RIFT_CODES[this.code];
        const payload = {
            statusCode,
            error: STATUS_CODES[statusCode],
            code: this.code,
            message: shown ? this.message : this.isOperational && entry ? entry.message : HIDDEN_MESSAGE,
            retryable: this.retryable
        };
        if (this.retryAfter !== undefined) payload.retryAfter = this.retryAfter;
        if (shown && this.field !== undefined) payload.field = this.field;
        if (shown && this.operation !== undefined) payload.operation = this.operation;
        if (expose === true && this.data !== null) payload.data = this.data;
        const headers = {};
        if (this.retryable && this.retryAfter > 0) headers['Retry-After'] = String(Math.ceil(this.retryAfter / 1000));
        return { statusCode, headers, payload };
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

    /** Whether a value is a Rift, optionally with one of the codes: `Rift.isRift(error, 'LOGGED_OUT')`. */
    static isRift(value, ...codes) {
        return value instanceof Rift && (codes.length === 0 || value.is(...codes));
    }

    /**
     * Throws a Rift when the condition is falsy; the stack starts at the caller.
     *   Rift.assert(Array.isArray(rows), 'INVALID_ARGUMENT', 'table: "rows" must be an array')
     */
    static assert(condition, code, message, options) {
        if (condition) return;
        const opts = isObject(message) ? message : isObject(options) ? options : {};
        throw new Rift(code, isObject(message) ? undefined : message, { ...opts, [CALLER]: Rift.assert });
    }

    /**
     * Any thrown value under a code you choose, with it as the cause (Boom's `boomify`). A Rift is
     * kept as it is unless `override: true`; other errors keep their stack.
     *   catch (error) { throw Rift.wrap(error, 'MEDIA_UPLOAD_FAILED', 'upload to the CDN failed') }
     */
    static wrap(value, code, message, options) {
        const opts = isObject(message) ? message : isObject(options) ? options : {};
        const { override = false, ...rest } = opts;
        if (value instanceof Rift && !override) return value.withContext(rest);
        const finalMessage = isObject(message) ? undefined : message;
        const rift = new Rift(code, finalMessage ?? (value instanceof Error ? value.message : undefined), {
            ...rest,
            cause: value,
            [CALLER]: Rift.wrap
        });
        if (value instanceof Error && typeof value.stack === 'string') rift.stack = value.stack.replace(/^[^\n]*/, `Rift: ${rift.message}`);
        return rift;
    }

    /**
     * The error for an `<error code="..." text="..."/>` WhatsApp answered with: 404 is ITEM_NOT_FOUND,
     * 403 NOT_ALLOWED, 401 NOT_AUTHORIZED, 409 SERVER_CONFLICT, 429 RATE_LIMITED, anything else
     * SERVER_ERROR. Takes the error node, `{ code, text }` or a code; `data` keeps `serverCode` and `text`.
     */
    static server(error, options = {}) {
        const attrs = isObject(error?.attrs) ? error.attrs : isObject(error) ? error : { code: error };
        const serverCode = attrs.code !== undefined && attrs.code !== null && attrs.code !== '' ? Number(attrs.code) : undefined;
        const serverText = text(attrs.text);
        const opts = isObject(options) ? options : {};
        const code = codeForServerError(serverCode);
        return new Rift(code, text(opts.message) ?? serverText ?? RIFT_CODES[code].message, {
            ...opts,
            statusCode: opts.statusCode ?? (serverCode >= 400 && serverCode < 600 ? serverCode : undefined),
            data: { serverCode, text: serverText, ...(isObject(opts.data) ? opts.data : {}) },
            [CALLER]: Rift.server
        });
    }

    /** A Rift again from its `toJSON()`, as sent between worker threads or processes. */
    static fromJSON(json) {
        if (!isObject(json)) return new Rift('UNKNOWN', { data: json });
        const rift = new Rift(json.code, text(json.message), {
            statusCode: json.statusCode,
            retryable: json.retryable,
            retryAfter: json.retryAfter,
            handledBy: json.handledBy ?? 'caller',
            hint: json.hint,
            operation: json.operation,
            field: json.field,
            jid: json.jid,
            sessionId: json.sessionId,
            disconnectReason: json.disconnectReason,
            data: json.data,
            cause: isObject(json.cause) && typeof json.cause.code === 'string' && 'statusCode' in json.cause ? Rift.fromJSON(json.cause) : json.cause,
            isOperational: json.isOperational
        });
        if (typeof json.category === 'string') rift.category = json.category;
        if (Number.isFinite(json.timestamp)) rift.timestamp = json.timestamp;
        if (typeof json.stack === 'string') rift.stack = json.stack;
        return rift;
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
/** Private option: the function whose frames the stack leaves out. */
const CALLER = Symbol('rift.caller');

/** The catalog: every code with its status, category, retry advice and hint. */
Rift.CODES = RIFT_CODES;
/** The color of each category in `format()`. */
Rift.CATEGORY_COLORS = RIFT_CATEGORY_COLORS;
/** Whether `format()` colors by default here. */
Rift.supportsColor = supportsColor;

export { RIFT_CODES, RIFT_CATEGORY_COLORS };
export default Rift;
