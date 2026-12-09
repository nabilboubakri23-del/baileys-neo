/**
 * Baileys-Neo Auth State Encryption.
 *
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 * Session credentials and Signal keys give full control of a WhatsApp account. This module
 * encrypts every record the built-in auth states write, at rest, with AES-256-GCM:
 *
 *   const key = generateAuthKey()             // store it in a secret manager or env var
 *   await useMultiFileAuthState('./auth', { encryptionKey: process.env.NEO_AUTH_KEY })
 *   await useSingleFileAuthState('./session.json', { encryptionKey: key })
 *   await useSqliteAuthState('./session.db', { encryptionKey: key })
 *
 * The key is either 32 random bytes (Buffer, base64 or hex) or a passphrase, which is
 * stretched with scrypt and a random salt. Each record gets a fresh IV and is bound to its
 * own name (additional authenticated data), so records cannot be swapped or edited
 * without detection. Existing plaintext records are still read and are encrypted the next
 * time they are written; pass `requireEncryption: true` to refuse plaintext instead.
 */
import { Rift } from '../Rift/index.js';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const PREFIX = 'neo-auth:v1';
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const SALT_LENGTH = 16;
const SCRYPT_OPTIONS = Object.freeze({ N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const MIN_PASSPHRASE_LENGTH = 12;

/** Thrown when a record cannot be decrypted: wrong key, edited data, or plaintext refused. */
// Baileys-Neo (NABIL): library errors are Rift errors; the class keeps its name and fields
export class AuthDecryptError extends Rift {
    constructor(message, context, cause) {
        super('DECRYPTION_FAILED', context ? `${message} (${context})` : message, { cause });
        this.name = 'AuthDecryptError';
        this.context = context;
        if (cause) {
            this.cause = cause;
        }
    }
}

/** A new random 32-byte key, base64 encoded, for `encryptionKey`. */
export const generateAuthKey = () => randomBytes(KEY_LENGTH).toString('base64');

const toB64 = (buffer) => buffer.toString('base64url');
const fromB64 = (text) => Buffer.from(text, 'base64url');

/** A 32-byte key given as Buffer, base64 or hex; `undefined` when the secret is a passphrase. */
const asRawKey = (secret) => {
    if (Buffer.isBuffer(secret) || secret instanceof Uint8Array) {
        if (secret.length !== KEY_LENGTH) {
            throw new Rift('INVALID_ARGUMENT', `encryptionKey must be ${KEY_LENGTH} bytes, got ${secret.length}`, { operation: 'createAuthCipher', field: 'encryptionKey' });
        }
        return Buffer.from(secret);
    }
    if (/^[0-9a-f]{64}$/i.test(secret)) {
        return Buffer.from(secret, 'hex');
    }
    if (/^[A-Za-z0-9+/_-]{43}=?$/.test(secret)) {
        const decoded = Buffer.from(secret.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
        if (decoded.length === KEY_LENGTH) {
            return decoded;
        }
    }
    return undefined;
};

/** Whether a stored value was written by an auth cipher. */
export const isEncryptedAuthValue = (text) => typeof text === 'string' && text.startsWith(`${PREFIX}:`);

/**
 * Create the cipher the auth states use.
 * @param {string | Uint8Array} secret 32-byte key (Buffer, base64, hex) or a passphrase of 12+ characters
 * @param {{ requireEncryption?: boolean }} [options]
 */
export const createAuthCipher = (secret, { requireEncryption = false } = {}) => {
    if (secret === undefined || secret === null || secret === '') {
        throw new Rift('INVALID_ARGUMENT', 'createAuthCipher needs a key or a passphrase', { operation: 'createAuthCipher' });
    }
    const rawKey = typeof secret === 'string' || secret instanceof Uint8Array ? asRawKey(secret) : undefined;
    if (!rawKey && typeof secret !== 'string') {
        throw new Rift('INVALID_ARGUMENT', 'encryptionKey must be a string, a Buffer or a Uint8Array', { operation: 'createAuthCipher', field: 'encryptionKey' });
    }
    if (!rawKey && secret.length < MIN_PASSPHRASE_LENGTH) {
        throw new Rift('INVALID_ARGUMENT', `an encryption passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters; use generateAuthKey() for a random key`, { operation: 'createAuthCipher' });
    }
    const passphrase = rawKey ? undefined : secret;
    const derived = new Map();
    const deriveKey = (salt) => {
        const id = salt.toString('hex');
        let key = derived.get(id);
        if (!key) {
            key = scryptSync(passphrase, salt, KEY_LENGTH, SCRYPT_OPTIONS);
            derived.set(id, key);
        }
        return key;
    };
    const writeSalt = rawKey ? undefined : randomBytes(SALT_LENGTH);
    const writeKey = rawKey ?? deriveKey(writeSalt);

    const cipher = {
        requireEncryption,
        /** Encrypt a serialized record bound to its name. */
        encrypt(plaintext, context = '') {
            const iv = randomBytes(IV_LENGTH);
            const gcm = createCipheriv('aes-256-gcm', writeKey, iv);
            gcm.setAAD(Buffer.from(String(context), 'utf8'));
            const data = Buffer.concat([gcm.update(String(plaintext), 'utf8'), gcm.final()]);
            const kdf = rawKey ? 'raw' : 'scrypt';
            const salt = writeSalt ? toB64(writeSalt) : '';
            return [PREFIX, kdf, salt, toB64(iv), toB64(gcm.getAuthTag()), toB64(data)].join(':');
        },
        /** Decrypt a stored record; plaintext passes through unless encryption is required. */
        decrypt(stored, context = '') {
            if (!isEncryptedAuthValue(stored)) {
                if (requireEncryption) {
                    throw new AuthDecryptError('Plaintext auth record refused (requireEncryption)', context);
                }
                return stored;
            }
            const parts = stored.split(':');
            if (parts.length !== 7) {
                throw new AuthDecryptError('Malformed encrypted auth record', context);
            }
            const [, , kdf, salt, iv, tag, data] = parts;
            let key;
            if (kdf === 'raw') {
                if (!rawKey) {
                    throw new AuthDecryptError('Record was encrypted with a raw key, but a passphrase was given', context);
                }
                key = rawKey;
            }
            else if (kdf === 'scrypt') {
                if (!passphrase) {
                    throw new AuthDecryptError('Record was encrypted with a passphrase, but a raw key was given', context);
                }
                key = deriveKey(fromB64(salt));
            }
            else {
                throw new AuthDecryptError(`Unknown key derivation "${kdf}"`, context);
            }
            try {
                const gcm = createDecipheriv('aes-256-gcm', key, fromB64(iv));
                gcm.setAAD(Buffer.from(String(context), 'utf8'));
                gcm.setAuthTag(fromB64(tag));
                return Buffer.concat([gcm.update(fromB64(data)), gcm.final()]).toString('utf8');
            }
            catch (error) {
                throw new AuthDecryptError('Cannot decrypt auth record: wrong key or modified data', context, error);
            }
        }
    };
    return Object.freeze(cipher);
};

/**
 * The cipher for an auth state's options, or `undefined` when encryption is off.
 * Accepts `{ encryptionKey, requireEncryption }` or a ready `{ cipher }`.
 */
export const resolveAuthCipher = (options = {}) => {
    if (options.cipher) {
        return options.cipher;
    }
    if (options.encryptionKey !== undefined && options.encryptionKey !== null) {
        return createAuthCipher(options.encryptionKey, { requireEncryption: !!options.requireEncryption });
    }
    if (options.requireEncryption) {
        throw new Rift('INVALID_ARGUMENT', 'requireEncryption needs an encryptionKey', { operation: 'resolveAuthCipher', field: 'requireEncryption' });
    }
    return undefined;
};
