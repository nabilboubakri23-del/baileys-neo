// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/*
 * Single file auth state for Baileys-Neo.
 *
 * Features:
 *   - keys are stored per type ({ creds, keys: { [type]: { [id]: value } } })
 *     so a type and an id can never run together into one ambiguous key
 *   - atomic writes (temp file + fsync + rename) with a debounced flush
 *   - a corrupt file is moved aside to <file>.corrupt and a fresh session starts
 *   - one-time import of an existing useMultiFileAuthState folder (migrateFrom)
 *   - clear() to wipe the session, close() to flush and stop the timer
 *   - creates the parent folder if it does not exist
 *   - Baileys-Neo (NABIL): optional AES-256-GCM encryption at rest ({ encryptionKey })
 */
import { Rift } from '../Rift/index.js';
import { Mutex } from '#vendor/async-mutex';
import { existsSync, readdirSync, statSync } from 'fs';
import { mkdir, open, readFile, rename, unlink } from 'fs/promises';
import { dirname, join } from 'path';
import { proto } from '#vendor/protococktail';
import { initAuthCreds } from './auth-utils.js';
import { ensureCrypto } from './crypto-wasm.js';
import { BufferJSON } from './generics.js';
import { AuthDecryptError, isEncryptedAuthValue, resolveAuthCipher } from './auth-encryption.js';

const DEFAULT_FLUSH_DELAY_MS = 3000;

/** key types written by useMultiFileAuthState as `${type}-${id}.json` (longest first so prefixes do not clash) */
const KEY_TYPES = [
    'app-state-sync-version',
    'app-state-sync-key',
    'sender-key-memory',
    'device-list',
    'lid-mapping',
    'identity-key',
    'sender-key',
    'pre-key',
    'session',
    'tctoken'
];

/** one shared lock and flush per file path, so two calls on the same file never write over each other */
const shared = new Map();

/** Baileys-Neo (NABIL): a migrated file may be encrypted by useMultiFileAuthState with the same key. */
const openMigratedFile = (raw, file, cipher) => {
    if (cipher)
        return cipher.decrypt(raw, file);
    if (isEncryptedAuthValue(raw))
        throw new AuthDecryptError('migrateFrom holds encrypted files; pass the same encryptionKey', file);
    return raw;
};

const readMultiFileFolder = async (folder, cipher) => {
    const out = { creds: null, keys: Object.create(null) };
    for (const file of readdirSync(folder)) {
        if (!file.endsWith('.json'))
            continue;
        const raw = await readFile(join(folder, file), 'utf-8').catch(() => null);
        if (raw === null)
            continue;
        const value = JSON.parse(openMigratedFile(raw, file, cipher), BufferJSON.reviver);
        if (file === 'creds.json') {
            out.creds = value;
            continue;
        }
        const base = file.slice(0, -'.json'.length);
        const type = KEY_TYPES.find((t) => base.startsWith(t + '-'));
        if (!type)
            continue;
        const id = base.slice(type.length + 1).replace(/__/g, '/');
        (out.keys[type] ?? (out.keys[type] = Object.create(null)))[id] = value;
    }
    return out;
};

/**
 * Store creds and Signal keys in one JSON file.
 *
 * @param {string} [fileName='./session.json'] the session file
 * @param {object} [options] { flushDelayMs?: number, migrateFrom?: string, encryptionKey?: string | Uint8Array, requireEncryption?: boolean }
 */
export const useSingleFileAuthState = async (fileName = './session.json', options = {}) => {
    const cipher = resolveAuthCipher(options);
    const CONTEXT = 'baileys-neo/single-file';
    const flushDelayMs = options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS;
    let entry = shared.get(fileName);
    if (!entry) {
        shared.set(fileName, entry = { mutex: new Mutex(), flush: null });
    }
    const { mutex } = entry;
    // finish any pending write from an earlier call on the same file
    await entry.flush?.();

    const dir = dirname(fileName);
    if (dir && dir !== '.') {
        await mkdir(dir, { recursive: true, mode: 0o700 });
    }
    const tempFile = fileName + '.temp';
    let store = { creds: null, keys: Object.create(null) };
    let ver = 0;
    let saved = 0;
    let timer = null;

    await mutex.runExclusive(async () => {
        try {
            const raw = await readFile(fileName, 'utf-8');
            const parsed = JSON.parse(cipher ? cipher.decrypt(raw, CONTEXT) : raw, BufferJSON.reviver);
            store.creds = parsed.creds ?? null;
            store.keys = Object.assign(Object.create(null), parsed.keys);
        }
        catch (err) {
            // a wrong key must never move a valid session aside
            if (err instanceof AuthDecryptError) {
                throw err;
            }
            if (err.code === 'EISDIR') {
                throw new Rift('AUTH_STATE_CONFLICT', `found something that is not a file at ${fileName}, either delete it or specify a different location`, { operation: 'useSingleFileAuthState' });
            }
            if (err.code !== 'ENOENT') {
                await rename(fileName, fileName + '.corrupt').catch(() => { });
            }
        }
    });

    if (!store.creds && options.migrateFrom && existsSync(options.migrateFrom) && statSync(options.migrateFrom).isDirectory()) {
        const old = await readMultiFileFolder(options.migrateFrom, cipher);
        if (old.creds) {
            store = old;
            ver++;
        }
    }

    const flush = () => {
        clearTimeout(timer);
        timer = null;
        return mutex.runExclusive(async () => {
            if (ver === saved)
                return;
            const v = ver;
            try {
                // Baileys-Neo (NABIL): the session file is readable by the owner only
                const fh = await open(tempFile, 'w', 0o600);
                try {
                    const json = JSON.stringify(store, BufferJSON.replacer);
                    await fh.writeFile(cipher ? cipher.encrypt(json, CONTEXT) : json);
                    await fh.datasync();
                }
                finally {
                    await fh.close();
                }
                await rename(tempFile, fileName);
                saved = v;
            }
            catch {
                schedule();
            }
        });
    };
    const schedule = () => {
        if (!timer) {
            timer = setTimeout(flush, flushDelayMs);
            timer.unref?.();
        }
    };
    entry.flush = flush;

    if (!store.creds) await ensureCrypto();
    const creds = store.creds ?? (store.creds = initAuthCreds());
    if (ver !== saved) {
        // a migration happened: write it out right away
        await flush();
    }

    // useMultiFileAuthState wrote ':' as '-' in file names; adopt migrated rows under the real id
    const migrated = !!options.migrateFrom;

    return {
        state: {
            creds,
            keys: {
                get: (type, ids) => {
                    const data = {};
                    const bucket = store.keys[type];
                    if (!bucket)
                        return data;
                    for (const id of ids) {
                        let value = bucket[id];
                        if (value === undefined && migrated && id.includes(':')) {
                            const legacyId = id.replace(/:/g, '-');
                            value = bucket[legacyId];
                            if (value !== undefined) {
                                bucket[id] = value;
                                delete bucket[legacyId];
                                ver++;
                                schedule();
                            }
                        }
                        if (value === undefined)
                            continue;
                        data[id] = type === 'app-state-sync-key'
                            ? proto.Message.AppStateSyncKeyData.fromObject(value)
                            : value;
                    }
                    return data;
                },
                /** async iterator over [id, value] of one key type (used by migrateAuthState) */
                list: async function* (type) {
                    for (const [id, value] of Object.entries(store.keys[type] ?? {})) {
                        yield [id, type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(value) : value];
                    }
                },
                /** async iterator over the ids of one key type */
                listIds: async function* (type) {
                    yield* Object.keys(store.keys[type] ?? {});
                },
                set: (data) => {
                    for (const type in data) {
                        const items = data[type];
                        const bucket = store.keys[type] ?? (store.keys[type] = Object.create(null));
                        for (const id in items) {
                            const value = items[id];
                            if (value)
                                bucket[id] = value;
                            else
                                delete bucket[id];
                        }
                    }
                    ver++;
                    schedule();
                }
            }
        },
        saveCreds: () => {
            ver++;
            return flush();
        },
        /** write pending changes now */
        flush,
        /** delete the session file (logout / unlink); the in-memory state is reset too */
        clear: async () => {
            clearTimeout(timer);
            timer = null;
            await mutex.runExclusive(async () => {
                store.keys = Object.create(null);
                await unlink(fileName).catch(() => { });
                await unlink(tempFile).catch(() => { });
                saved = ver;
            });
        },
        /** flush and stop the pending timer */
        close: async () => {
            await flush();
            shared.delete(fileName);
        }
    };
};
