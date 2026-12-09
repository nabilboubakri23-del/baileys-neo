// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { RiftCategory, RiftCode, RiftCodeEntry, RiftDisconnectReason } from './codes.js';
import type { RiftColor, RiftFormatOptions } from './format.js';
export type { RiftCategory, RiftCode, RiftCodeEntry, RiftDisconnectReason } from './codes.js';
export type { RiftColor, RiftFormatOptions } from './format.js';
export { RIFT_CODES } from './codes.js';
export { RIFT_CATEGORY_COLORS } from './format.js';

/** A catalog code, or your own upper snake case code. */
export type RiftCodeLike = RiftCode | (string & {});

export interface RiftOptions<Data = unknown> {
    /** Overrides the catalog status code. */
    statusCode?: number;
    retryable?: boolean;
    /** ms to wait before trying again. */
    retryAfter?: number;
    /** 'library' when Baileys-Neo recovers on its own; 'caller' clears the catalog's value. */
    handledBy?: 'library' | 'caller';
    hint?: string;
    /** The call that failed; read from a validation message when left out. */
    operation?: string;
    /** The argument that was wrong; read from a validation message when left out. */
    field?: string;
    jid?: string;
    sessionId?: string | number;
    disconnectReason?: RiftDisconnectReason;
    data?: Data;
    cause?: unknown;
    isOperational?: boolean;
}

/** Options of `Rift.wrap`: those of a Rift, and whether to recode a Rift too. */
export interface RiftWrapOptions<Data = unknown> extends RiftOptions<Data> {
    /** Recode a value that is already a Rift. Default `false`: it is kept as it is. */
    override?: boolean;
}

/** Options of `Rift.server`. */
export interface RiftServerOptions<Data = unknown> extends Omit<RiftOptions<Data>, 'data'> {
    /** Replaces the server's text as the message. */
    message?: string;
    /** Merged into `data` beside `serverCode` and `text`. */
    data?: Data;
}

/** What `Rift.server` keeps in `data`. */
export interface RiftServerData {
    /** The code WhatsApp answered with (`403`, `404`, `479` ...). */
    serverCode?: number;
    /** WhatsApp's text for it (`not-authorized`, `item-not-found` ...). */
    text?: string;
    [key: string]: unknown;
}

/** An HTTP answer for a bot's own API, from `toResponse()`. */
export interface RiftResponse {
    /** A valid HTTP status (WhatsApp-only statuses such as 440 or 515 become 400 or 500). */
    statusCode: number;
    /** `Retry-After` in seconds when the wait is known. */
    headers: Record<string, string>;
    payload: {
        statusCode: number;
        /** The HTTP reason phrase: `Bad Request`, `Too Many Requests` ... */
        error: string;
        code: RiftCodeLike;
        message: string;
        retryable: boolean;
        retryAfter?: number;
        field?: string;
        operation?: string;
        data?: unknown;
    };
}

export interface RiftContext {
    jid?: string;
    sessionId?: string | number;
    /** The error ended a connection: name the `DisconnectReason` and the precise code. */
    disconnect?: boolean;
}

export interface RiftJSON {
    name: string;
    code: RiftCodeLike;
    message: string;
    statusCode: number;
    category: RiftCategory;
    retryable: boolean;
    retryAfter?: number;
    handledBy?: 'library';
    hint?: string;
    operation?: string;
    field?: string;
    jid?: string;
    sessionId?: string;
    disconnectReason?: RiftDisconnectReason | (string & {});
    data?: unknown;
    isOperational: boolean;
    timestamp: number;
    cause?: unknown;
    stack?: string;
}

/** The library's error: a stable code, retry advice, the account and session, colored output. */
export declare class Rift<Data = unknown> extends Error {
    constructor(code: RiftCodeLike, message?: string, options?: RiftOptions<Data>);
    constructor(code: RiftCodeLike, options?: RiftOptions<Data>);
    name: string;
    code: RiftCodeLike;
    statusCode: number;
    category: RiftCategory;
    retryable: boolean;
    retryAfter?: number;
    /** 'library' when Baileys-Neo recovers on its own and the caller has nothing to do. */
    handledBy?: 'library';
    hint?: string;
    /** The call that failed. */
    operation?: string;
    /** The argument that was wrong, for validation errors. */
    field?: string;
    jid?: string;
    sessionId?: string;
    disconnectReason?: RiftDisconnectReason | (string & {});
    data: Data | null;
    cause?: unknown;
    isOperational: boolean;
    timestamp: number;
    /** Whether the code is one of these, or refines one (INVALID_JID is also INVALID_ARGUMENT). */
    is(...codes: RiftCodeLike[]): boolean;
    withContext(context?: RiftContext): this;
    /** `redact` (default true) hides secret keys in `data` and shows Buffers as their size. */
    toJSON(options?: { stack?: boolean; redact?: boolean }): RiftJSON;
    /** An HTTP answer safe to send to a client: the details of a 5xx or a bug stay private unless `expose`. */
    toResponse(options?: { expose?: boolean }): RiftResponse;
    toString(): string;
    /** A block for the terminal, colored by category and retry advice. */
    format(options?: RiftFormatOptions): string;
    static readonly CODES: Readonly<Record<RiftCode, RiftCodeEntry>>;
    static readonly CATEGORY_COLORS: Readonly<Record<RiftCategory, RiftColor>>;
    static supportsColor(): boolean;
    static isRift(value: unknown, ...codes: RiftCodeLike[]): value is Rift;
    /** Throws a Rift when the condition is falsy. */
    static assert(condition: unknown, code: RiftCodeLike, message?: string, options?: RiftOptions): asserts condition;
    static assert(condition: unknown, code: RiftCodeLike, options?: RiftOptions): asserts condition;
    /** Any thrown value under a chosen code, as its cause; a Rift is kept unless `override`. */
    static wrap(value: unknown, code: RiftCodeLike, message?: string, options?: RiftWrapOptions): Rift;
    static wrap(value: unknown, code: RiftCodeLike, options?: RiftWrapOptions): Rift;
    /** The error for an `<error code text/>` WhatsApp answered with. */
    static server(error: { attrs: { code?: string | number; text?: string } } | { code?: string | number; text?: string } | number | string | undefined, options?: RiftServerOptions): Rift<RiftServerData>;
    /** A Rift again from its `toJSON()`. */
    static fromJSON(json: RiftJSON | unknown): Rift;
    static from(value: unknown, context?: RiftContext): Rift;
    static disconnect(statusCode: number | string, message?: string, options?: RiftOptions): Rift;
    static shouldReconnect(value: unknown): boolean;
}
export default Rift;
