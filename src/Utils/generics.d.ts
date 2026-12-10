// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type Long from '#vendor/long';
import { proto } from '#vendor/protococktail';
import type { BaileysEventEmitter, BaileysEventMap, ConnectionState, WACallUpdateType, WAMessageKey, WAVersion } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
export declare const BufferJSON: {
    replacer: (key: string, value: unknown) => unknown;
    reviver: (key: string, value: unknown) => unknown;
};
export declare const getKeyAuthor: (key: WAMessageKey | undefined | null, meId?: string) => string;
export declare const isStringNullOrEmpty: (value: string | null | undefined) => value is null | undefined | "";
export declare const writeRandomPadMax16: (msg: Uint8Array) => Buffer<ArrayBuffer>;
export declare const unpadRandomMax16: (e: Uint8Array | Buffer) => Uint8Array<ArrayBuffer>;
export declare const generateParticipantHashV2: (participants: string[]) => string;
export declare const encodeWAMessage: (message: proto.IMessage) => Buffer<ArrayBuffer>;
export declare const generateRegistrationId: () => number;
export declare const encodeBigEndian: (e: number, t?: number) => Uint8Array<ArrayBuffer>;
export declare const toNumber: (t: Long | number | null | undefined) => number;
/** unix timestamp of a date in seconds */
export declare const unixTimestampSeconds: (date?: Date) => number;
export type DebouncedTimeout = ReturnType<typeof debouncedTimeout>;
export declare const debouncedTimeout: (intervalMs?: number, task?: () => void) => {
    start: (newIntervalMs?: number, newTask?: () => void) => void;
    cancel: () => void;
    setTask: (newTask: () => void) => () => void;
    setInterval: (newInterval: number) => number;
};
export declare const delay: (ms: number) => Promise<void>;
export declare const delayCancellable: (ms: number) => {
    delay: Promise<void>;
    cancel: () => void;
};
export declare function promiseTimeout<T>(ms: number | undefined, promise: (resolve: (v: T) => void, reject: (error: unknown) => void) => void): Promise<T>;
export declare const generateMessageIDV2: (userId?: string) => string;
export declare const generateMessageID: () => string;
/**
 * Returns a function that resolves once `check` returns true for an `event`, and rejects with
 * the close error if the connection closes first, or with 408 after `timeoutMs`.
 */
export declare function bindWaitForEvent<T extends keyof BaileysEventMap>(ev: BaileysEventEmitter, event: T): (check: (u: BaileysEventMap[T]) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
export declare const bindWaitForConnectionUpdate: (ev: BaileysEventEmitter) => (check: (u: Partial<ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
/**
 * Fetches the WhatsApp Web version that upstream Baileys uses on its master branch.
 * Never throws: on failure it returns the bundled version with `isLatest: false` and the `error`.
 */
export declare const fetchLatestBaileysVersion: (options?: RequestInit) => Promise<{
    version: WAVersion;
    isLatest: boolean;
    error?: undefined;
} | {
    version: WAVersion;
    isLatest: boolean;
    error: unknown;
}>;
/**
 * Fetches the current WhatsApp Web version from web.whatsapp.com.
 * Never throws: on failure it returns the bundled version with `isLatest: false` and the `error`.
 */
export declare const fetchLatestWaWebVersion: (options?: RequestInit) => Promise<{
    version: WAVersion;
    isLatest: boolean;
    error?: undefined;
} | {
    version: WAVersion;
    isLatest: boolean;
    error: unknown;
}>;
/** unique message tag prefix for MD clients */
export declare const generateMdTagPrefix: () => string;
/**
 * Given a type of receipt, returns what the new status of the message should be
 * @param type type from receipt
 */
export declare const getStatusFromReceiptType: (type: string | undefined) => proto.WebMessageInfo.Status | undefined;
/**
 * Stream errors generally provide a reason, map that to a baileys DisconnectReason
 * @param reason the string reason given, eg. "conflict"
 */
export declare const getErrorCodeFromStreamError: (node: BinaryNode) => {
    reason: string;
    statusCode: number;
};
export declare const getCallStatusFromNode: ({ tag, attrs }: BinaryNode) => WACallUpdateType;
export declare const getCodeFromWSError: (error: Error) => number;
/**
 * Is the given platform WA business
 * @param platform AuthenticationCreds.platform
 */
export declare const isWABusinessPlatform: (platform: string) => platform is "smba" | "smbi";
export declare function trimUndefined<T extends object>(obj: T): T;
export declare function bytesToCrockford(buffer: Buffer): string;
export declare function encodeNewsletterMessage(message: proto.IMessage): Uint8Array;
/**
 * Schedule an async function on the microtask queue.
 *
 * Catches synchronous throws and promise rejections from the function.
 * When the logger supplies an `error` method, reports failures there with
 * the supplied context.
 *
 * @param work the async work to run detached
 * @param logger child logger to use for error reporting
 * @param context structured context attached to the log entry (operation
 *                name, ids, etc.) so operators can correlate the failure
 *                with the call site
 */
export declare function runDetached(work: () => Promise<unknown>, logger: {
    warn?: (obj: unknown, msg?: string) => void;
    error?: (obj: unknown, msg?: string) => void;
}, context?: Record<string, unknown>): void;
