// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Utils/pairing.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
import type { WASocket } from '../index.js';

/** How the device is linked: an 8-character code typed on the phone, or a QR code scanned by it. */
export type PairingMethod = 'code' | 'qr';

/** The smallest logger `startPairing` writes to. */
export interface PairingLogger {
    debug?: (obj: object, msg?: string) => void;
    warn?: (obj: object, msg?: string) => void;
}

export interface PairingCodeInfo {
    /** The account number, digits only. */
    phoneNumber: string;
    /** Reconnects so far during this pairing. */
    restarts: number;
}

export interface PairingQrInfo {
    /** QR codes shown so far, this one included. */
    count: number;
    /** Reconnects so far during this pairing. */
    restarts: number;
}

export interface PairingOptions {
    /** Default `'code'` when `phoneNumber` is given, `'qr'` otherwise. */
    method?: PairingMethod;
    /** The account number in international format; required for `'code'`. Spaces, dashes, dots, brackets and a leading + are ignored. */
    phoneNumber?: string;
    /** 8 letters or digits to use as the pairing code (method `'code'` only); random otherwise. */
    customCode?: string;
    /** Time allowed for the whole pairing, in ms: 1 000 to 2 147 483 647. Default 300 000. */
    timeoutMs?: number;
    /** Reconnects allowed before pairing finishes, 0 to 20. Default 3. The restart after pairing is not counted against it. */
    maxRestarts?: number;
    /** Cancels the pairing; the promise rejects with `CANCELLED`. */
    signal?: AbortSignal;
    /** Called with the pairing code, once per distinct code. A throw fails the pairing with `PAIRING_FAILED`. */
    onCode?: (code: string, info: PairingCodeInfo) => void | Promise<void>;
    /** Called with every QR code (method `'qr'`). A throw fails the pairing with `PAIRING_FAILED`. */
    onQr?: (qr: string, info: PairingQrInfo) => void | Promise<void>;
    /** On failure, `disconnect()` a socket that was passed in. Default true. Sockets from a factory are always ended. */
    closeOnFailure?: boolean;
    logger?: PairingLogger;
}

export interface PairingResult<S = WASocket> {
    method: PairingMethod;
    /** The account, without its device: `212600000000@s.whatsapp.net`. */
    jid: string | undefined;
    /** The account's LID when WhatsApp sent it. */
    lid: string | undefined;
    /** The pairing code used (method `'code'`). */
    code: string | undefined;
    /**
     * True when the connection opened. False when pairing finished but the socket closed for the
     * restart WhatsApp requires and did not reconnect (`autoConnect: true` without a factory, or a
     * reconnect policy that stops): create a new socket from the saved auth state.
     */
    open: boolean;
    /** Reconnects that happened during the pairing. */
    restarts: number;
    /** The socket that finished the pairing (a new one when a factory replaced it). */
    socket: S;
}

/** A socket from `makeWASocket`, or a function returning one. */
export type PairingTarget<S extends PairingSocket = WASocket> = S | (() => S | Promise<S>);

/** What `startPairing` uses of a socket. */
export interface PairingSocket {
    ev: WASocket['ev'];
    authState: { creds: WASocket['authState']['creds'] };
    requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
    connect?: () => Promise<void>;
    disconnect?: (error?: Error) => Promise<void>;
    end?: (error?: Error) => Promise<void> | void;
    getStatus?: () => string;
}

/**
 * An international phone number as digits only, or undefined when it is not one (E.164: 7 to 15
 * digits, no leading 0). Spaces, dashes, dots, brackets and one leading + are ignored.
 */
export declare const normalizePhoneNumber: (value: unknown) => string | undefined;

/** Whether `startPairing` is running for this phone number or this socket. */
export declare const isPairingActive: (target: string | object) => boolean;

/**
 * Pairs a socket by pairing code or QR code and resolves once the connection is open.
 * Rejects with a Rift: `INVALID_ARGUMENT`, `SOCKET_DESTROYED`, `ALREADY_PAIRED`, `CONFLICT`, `TIMED_OUT`,
 * `CANCELLED`, `QR_EXPIRED` or `PAIRING_FAILED`.
 */
export declare const startPairing: <S extends PairingSocket = WASocket>(target: PairingTarget<S>, options?: PairingOptions) => Promise<PairingResult<S>>;
