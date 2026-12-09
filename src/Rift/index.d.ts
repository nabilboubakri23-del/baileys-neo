// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { RiftCategory, RiftCode, RiftCodeEntry, RiftDisconnectReason } from './codes.js';
export type { RiftCategory, RiftCode, RiftCodeEntry, RiftDisconnectReason } from './codes.js';
export { RIFT_CODES } from './codes.js';

export interface RiftOptions<Data = unknown> {
    /** A catalog code, or your own upper snake case code. */
    code?: RiftCode | (string & {});
    message?: string;
    statusCode?: number;
    retryable?: boolean;
    /** ms to wait before trying again. */
    retryAfter?: number;
    jid?: string;
    sessionId?: string | number;
    disconnectReason?: RiftDisconnectReason;
    data?: Data;
    cause?: unknown;
    isOperational?: boolean;
    hint?: string;
}

export interface RiftContext {
    jid?: string;
    sessionId?: string | number;
    /** The error ended a connection: set `disconnectReason` from the status code. */
    disconnect?: boolean;
}

export interface RiftJSON {
    name: string;
    code: string;
    message: string;
    statusCode: number;
    category: RiftCategory;
    retryable: boolean;
    retryAfter?: number;
    hint?: string;
    jid?: string;
    sessionId?: string;
    disconnectReason?: RiftDisconnectReason | string;
    data?: unknown;
    isOperational: boolean;
    timestamp: number;
    cause?: unknown;
    stack?: string;
}

/** The library's error: a stable code, retry advice and the account it happened to. Boom-compatible. */
export declare class Rift<Data = unknown> extends Error {
    constructor(codeOrMessage?: RiftCode | string | Error, options?: RiftOptions<Data>);
    readonly name: string;
    code: RiftCode | (string & {});
    statusCode: number;
    category: RiftCategory;
    retryable: boolean;
    retryAfter?: number;
    hint?: string;
    jid?: string;
    sessionId?: string;
    disconnectReason?: RiftDisconnectReason | (string & {});
    data: Data | null;
    cause?: unknown;
    isOperational: boolean;
    timestamp: number;
    /** Boom compatibility. */
    isBoom: true;
    /** Response data shared by `toResponse()` and `output`. */
    toResponse(): {
        statusCode: number;
        headers: Record<string, string>;
        payload: {
            statusCode: number;
            error: string;
            code: string;
            message: string;
            retryable: boolean;
            field?: string;
            operation?: string;
        };
    };
    /** Boom compatibility. */
    readonly output: ReturnType<Rift<Data>['toResponse']>;
    /** Boom compatibility: a 5xx error. */
    readonly isServer: boolean;
    is(...codes: Array<RiftCode | (string & {})>): boolean;
    withContext(context?: RiftContext): this;
    toJSON(options?: { stack?: boolean }): RiftJSON;
    toString(): string;
    static readonly CODES: Readonly<Record<RiftCode, RiftCodeEntry>>;
    static isRift(value: unknown): value is Rift;
    static isBoomError(value: unknown): value is Rift;
    static from(value: unknown, context?: RiftContext): Rift;
    static shouldReconnect(value: unknown): boolean;
}
export default Rift;
