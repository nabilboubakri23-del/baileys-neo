// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { AuthenticationState } from '../Types/index.js';
import type { AuthEncryptionOptions } from './auth-encryption.js';
export interface SingleFileAuthStateOptions extends AuthEncryptionOptions {
    /** Debounce delay before pending key changes are written, in ms. Default `3000`. */
    flushDelayMs?: number;
    /** One-time import of an existing `useMultiFileAuthState` folder when the file has no session. */
    migrateFrom?: string;
}
export interface SingleFileAuthState {
    state: AuthenticationState;
    /** Marks the creds as changed and writes the file now. */
    saveCreds: () => Promise<void>;
    /** Writes pending changes now. */
    flush: () => Promise<void>;
    /** Deletes the session file (logout / unlink) and resets the in-memory keys. */
    clear: () => Promise<void>;
    /** Flushes and releases the file. */
    close: () => Promise<void>;
}
/**
 * Store creds and Signal keys in one JSON file, with atomic writes and a debounced flush.
 *
 * @example
 * const { state, saveCreds } = await useSingleFileAuthState('./session.json')
 */
export declare const useSingleFileAuthState: (fileName?: string, options?: SingleFileAuthStateOptions) => Promise<SingleFileAuthState>;
