// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** Where a problem is. */
export type RiftCategory = 'connection' | 'auth' | 'session' | 'message' | 'media' | 'protocol' | 'validation' | 'rate-limit' | 'internal';
/** The `DisconnectReason` names a Rift can carry. */
export type RiftDisconnectReason = 'connectionClosed' | 'connectionLost' | 'connectionReplaced' | 'timedOut' | 'loggedOut' | 'badSession' | 'restartRequired' | 'multideviceMismatch' | 'forbidden' | 'unavailableService';
/** One catalog entry. */
export interface RiftCodeEntry {
    readonly statusCode: number;
    readonly category: RiftCategory;
    readonly retryable: boolean;
    readonly message: string;
    readonly hint: string;
    readonly retryAfter?: number;
    readonly disconnectReason?: RiftDisconnectReason;
}
/** Every code the library raises. */
export type RiftCode = 'CONNECTION_CLOSED' | 'CONNECTION_LOST' | 'TIMED_OUT' | 'CONNECTION_REPLACED' | 'RESTART_REQUIRED' | 'SERVICE_UNAVAILABLE' | 'LOGGED_OUT' | 'SESSION_CLOSED' | 'FORBIDDEN' | 'MULTIDEVICE_MISMATCH' | 'BAD_SESSION' | 'AUTH_STATE_CORRUPT' | 'APP_STATE_MISMATCH' | 'DECRYPTION_FAILED' | 'BAD_REQUEST' | 'NOT_FOUND' | 'NOT_ACCEPTABLE' | 'CONFLICT' | 'GONE' | 'PAYLOAD_TOO_LARGE' | 'UNPROCESSABLE' | 'UPGRADE_REQUIRED' | 'RATE_LIMITED' | 'CANCELLED' | 'INTERNAL' | 'NOT_IMPLEMENTED' | 'BAD_GATEWAY' | 'UNKNOWN';
export declare const RIFT_CODES: Readonly<Record<RiftCode, RiftCodeEntry>>;
export declare const DISCONNECT_REASON_FOR_STATUS: Readonly<Record<number, RiftDisconnectReason>>;
export declare const DISCONNECT_CODE_FOR_STATUS: Readonly<Record<number, RiftCode>>;
export declare const codeForStatus: (statusCode: number) => RiftCode;
export declare const isRiftCode: (value: unknown) => value is RiftCode;
