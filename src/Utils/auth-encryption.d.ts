/**
 * Baileys-Neo Auth State Encryption.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import type { Rift } from '../Rift/index.js';

/** Encryption options accepted by every built-in auth state. */
export interface AuthEncryptionOptions {
    /**
     * 32 random bytes (Buffer, Uint8Array, base64 or hex; see `generateAuthKey()`) or a
     * passphrase of at least 12 characters, stretched with scrypt.
     */
    encryptionKey?: string | Uint8Array;
    /** Refuse plaintext records instead of reading and re-encrypting them. Default `false`. */
    requireEncryption?: boolean;
    /** A cipher created with `createAuthCipher`, shared between states. Wins over `encryptionKey`. */
    cipher?: AuthCipher;
}

export interface AuthCipher {
    readonly requireEncryption: boolean;
    /** Encrypt a serialized record bound to its name. */
    encrypt(plaintext: string, context?: string): string;
    /** Decrypt a stored record; plaintext passes through unless encryption is required. */
    decrypt(stored: string, context?: string): string;
}

export declare class AuthDecryptError extends Rift {
    readonly context?: string;
    constructor(message: string, context?: string, cause?: unknown);
}

export declare const generateAuthKey: () => string;
export declare const isEncryptedAuthValue: (text: unknown) => boolean;
export declare const createAuthCipher: (secret: string | Uint8Array, options?: { requireEncryption?: boolean }) => AuthCipher;
export declare const resolveAuthCipher: (options?: AuthEncryptionOptions) => AuthCipher | undefined;
