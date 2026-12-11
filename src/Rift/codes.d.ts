// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** Where a problem is. */
export type RiftCategory = 'connection' | 'auth' | 'session' | 'protocol' | 'server' | 'message' | 'media' | 'validation' | 'plugin' | 'dependency' | 'rate-limit' | 'operation' | 'internal';
/** The `DisconnectReason` names a Rift can carry. */
export type RiftDisconnectReason = 'connectionClosed' | 'connectionLost' | 'connectionReplaced' | 'timedOut' | 'loggedOut' | 'badSession' | 'restartRequired' | 'multideviceMismatch' | 'forbidden' | 'unavailableService';
/** One catalog entry. */
export interface RiftCodeEntry {
    readonly statusCode: number;
    readonly category: RiftCategory;
    readonly retryable: boolean;
    /** 'library' when Baileys-Neo recovers on its own and the caller has nothing to do. */
    readonly handledBy?: 'library';
    /** The broader code this one refines; `error.is(parent)` is true for it too. */
    readonly parent?: RiftCode;
    readonly message: string;
    readonly hint: string;
    readonly retryAfter?: number;
    readonly disconnectReason?: RiftDisconnectReason;
}
// Baileys-Neo (NABIL): SCHEDULER_QUEUE_FULL (outbound send scheduler, PR #105) sits before RATE_LIMITED, as in codes.js.
/** Every code the library raises. */
export type RiftCode = 'CONNECTION_CLOSED' | 'CONNECTION_LOST' | 'CONNECTION_FAILED' | 'CONNECTION_REPLACED' | 'RESTART_REQUIRED' | 'SERVICE_UNAVAILABLE' | 'HANDSHAKE_FAILED' | 'NOT_AUTHENTICATED' | 'SOCKET_DESTROYED' | 'LOGGED_OUT' | 'SESSION_CLOSED' | 'FORBIDDEN' | 'MULTIDEVICE_MISMATCH' | 'QR_EXPIRED' | 'ALREADY_PAIRED' | 'PAIRING_FAILED' | 'BAD_SESSION' | 'AUTH_STATE_CORRUPT' | 'AUTH_STATE_CONFLICT' | 'DECRYPTION_FAILED' | 'ENCRYPTION_FAILED' | 'SIGNAL_SESSION_MISSING' | 'SIGNAL_INVALID_MESSAGE' | 'APP_STATE_KEY_MISSING' | 'APP_STATE_MISMATCH' | 'APP_STATE_SYNC_FAILED' | 'BINARY_DECODE_FAILED' | 'INVALID_STANZA' | 'UNEXPECTED_RESPONSE' | 'SERVER_ERROR' | 'SERVER_BAD_REQUEST' | 'NOT_AUTHORIZED' | 'NOT_ALLOWED' | 'ITEM_NOT_FOUND' | 'NOT_ACCEPTABLE' | 'SERVER_CONFLICT' | 'SERVER_UNAVAILABLE' | 'MESSAGE_REJECTED' | 'ACK_TIMEOUT' | 'MEDIA_UPLOAD_FAILED' | 'MEDIA_UPLOAD_TIMEOUT' | 'MEDIA_DOWNLOAD_FAILED' | 'MEDIA_INTEGRITY_FAILED' | 'MEDIA_URL_REJECTED' | 'VIEW_ONCE_UNRECOVERABLE' | 'MEDIA_REUPLOAD_FAILED' | 'MEDIA_TOO_LARGE' | 'MEDIA_PROCESSING_FAILED' | 'LINK_PREVIEW_BLOCKED' | 'LINK_PREVIEW_FAILED' | 'INVALID_ARGUMENT' | 'INVALID_JID' | 'PLUGIN_CONFLICT' | 'PLUGIN_NOT_READY' | 'PLUGIN_PERMISSION_DENIED' | 'PLUGIN_DEPENDENCY_FAILED' | 'PLUGIN_TIMEOUT' | 'DEPENDENCY_MISSING' | 'NOT_SUPPORTED' | 'UPGRADE_REQUIRED' | 'TIMED_OUT' | 'CANCELLED' | 'CONFLICT' | 'NOT_FOUND' | 'NOT_CONFIGURED' | 'HTTP_ERROR' | 'SCHEDULER_QUEUE_FULL' | 'RATE_LIMITED' | 'INTERNAL' | 'UNKNOWN';
export declare const RIFT_CODES: Readonly<Record<RiftCode, RiftCodeEntry>>;
export declare const DISCONNECT_CODE_FOR_STATUS: Readonly<Record<number, RiftCode>>;
export declare const DISCONNECT_REASON_FOR_STATUS: Readonly<Record<number, RiftDisconnectReason>>;
export declare const codeForStatus: (statusCode: number) => RiftCode;
export declare const isRiftCode: (value: unknown) => value is RiftCode;
/** A code and the broader codes it refines, nearest first. */
export declare const codeLineage: (code: string) => string[];
/** The catalog code for an error code WhatsApp answered with. */
export declare const codeForServerError: (serverCode: number | string | undefined) => RiftCode;
