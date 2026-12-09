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
    hint?: string;
    jid?: string;
    sessionId?: string | number;
    disconnectReason?: RiftDisconnectReason;
    data?: Data;
    cause?: unknown;
    isOperational?: boolean;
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
    hint?: string;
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
    hint?: string;
    jid?: string;
    sessionId?: string;
    disconnectReason?: RiftDisconnectReason | (string & {});
    data: Data | null;
    cause?: unknown;
    isOperational: boolean;
    timestamp: number;
    is(...codes: RiftCodeLike[]): boolean;
    withContext(context?: RiftContext): this;
    toJSON(options?: { stack?: boolean }): RiftJSON;
    toString(): string;
    /** A block for the terminal, colored by category and retry advice. */
    format(options?: RiftFormatOptions): string;
    static readonly CODES: Readonly<Record<RiftCode, RiftCodeEntry>>;
    static readonly CATEGORY_COLORS: Readonly<Record<RiftCategory, RiftColor>>;
    static supportsColor(): boolean;
    static isRift(value: unknown): value is Rift;
    static from(value: unknown, context?: RiftContext): Rift;
    static disconnect(statusCode: number | string, message?: string, options?: RiftOptions): Rift;
    static shouldReconnect(value: unknown): boolean;
}
export default Rift;
