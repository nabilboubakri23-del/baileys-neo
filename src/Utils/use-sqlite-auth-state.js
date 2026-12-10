// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on itsliaaa/baileys, MIT (see NOTICE.md).
/*
 * SQLite auth state for Baileys-Neo.
 *
 * Features:
 *   - several sessions in one database (sessionId), one row set per sub-bot
 *   - one-time import of an existing useMultiFileAuthState folder (migrateFrom)
 *   - clear() to wipe one session (logout / unlink) without touching the others
 *   - creates the database folder if it does not exist
 *
 * Driver order: bun:sqlite, node:sqlite (Node >= 22.13), better-sqlite3.
 */
import { Rift } from '../Rift/index.js';
import { chmodSync, mkdirSync, existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { proto } from '#vendor/protococktail';
import { initAuthCreds } from './auth-utils.js';
import { ensureCrypto } from './crypto-wasm.js';
import { BufferJSON } from './generics.js';
import { AuthDecryptError, isEncryptedAuthValue, resolveAuthCipher } from './auth-encryption.js';

const CREDS_KEY = '__creds__';
const SCHEMA = `
PRAGMA busy_timeout = 5000;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS neo_auth_creds (
    session TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (session, key)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS neo_auth_keys (
    session TEXT NOT NULL,
    type TEXT NOT NULL,
    id TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (session, type, id)
) WITHOUT ROWID;
`;

const loadDriver = async (logger) => {
    if (process.versions.bun) {
        return (await import('bun:sqlite')).Database;
    }
    try {
        // node:sqlite prints an ExperimentalWarning on some Node versions; harmless
        return (await import('node:sqlite')).DatabaseSync;
    }
    catch (err) {
        // Baileys-Neo (NABIL): node:sqlite is missing before Node 22.13; fall back to better-sqlite3
        logger?.debug?.({ err }, 'node:sqlite unavailable, trying better-sqlite3');
    }
    try {
        const mod = await import('better-sqlite3');
        return mod.default ?? mod;
    }
    catch (cause) {
        // Baileys-Neo (NABIL): name the running version and the exact fix
        throw Object.assign(new Rift('DEPENDENCY_MISSING', `No SQLite driver found on Node ${process.versions.node}. node:sqlite needs Node >= 22.13; on older versions run "npm install better-sqlite3", or use Bun.`, { operation: 'useSqliteAuthState' }), { cause });
    }
};

const isDatabase = (v) => v && typeof v === 'object' && typeof v.prepare === 'function' && typeof v.exec === 'function';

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

const parseKeyFile = (file) => {
    const base = file.slice(0, -'.json'.length);
    for (const type of KEY_TYPES) {
        if (base.startsWith(type + '-')) {
            return { type, id: base.slice(type.length + 1).replace(/__/g, '/') };
        }
    }
    return null;
};

/**
 * Store creds and Signal keys in SQLite.
 *
 * @param {string} [dbPath='./session.db'] database file
 * @param {object} [options] a database object you already opened,
 *   or { database?, sessionId?: string, migrateFrom?: string, encryptionKey?: string | Uint8Array, requireEncryption?: boolean }
 *
 * Baileys-Neo (NABIL): with `encryptionKey`, every value is encrypted with AES-256-GCM and
 * bound to its session, type and id; rows written in plaintext are encrypted on their next write.
 */
export async function useSqliteAuthState(dbPath = './session.db', options = {}) {
    if (dbPath && typeof dbPath === 'object') {
        // upstream Baileys style: useSqliteAuthState({ dbPath, database, sessionId, migrateFrom })
        options = isDatabase(dbPath) ? { database: dbPath } : dbPath;
        dbPath = options.dbPath ?? './session.db';
    }
    if (isDatabase(options)) {
        options = { database: options };
    }
    const sessionId = String(options.sessionId ?? 'default');
    if (!sessionId.trim()) {
        throw new Rift('INVALID_ARGUMENT', 'useSqliteAuthState: sessionId must be a non-empty string', { operation: 'useSqliteAuthState', field: 'sessionId' });
    }
    const cipher = resolveAuthCipher(options);
    const keyContext = (type, id) => `${sessionId}/${type}/${id}`;
    const credsContext = `${sessionId}/creds`;
    const seal = (json, context) => cipher ? cipher.encrypt(json, context) : json;
    const unseal = (stored, context) => cipher ? cipher.decrypt(stored, context) : stored;
    /** A useMultiFileAuthState file, encrypted with the same key or plaintext. */
    const openMigratedFile = (raw, file) => {
        if (!cipher && isEncryptedAuthValue(raw))
            throw new AuthDecryptError('migrateFrom holds encrypted files; pass the same encryptionKey', file);
        return unseal(raw, file);
    };
    const owned = !options.database;
    let db = options.database;
    if (owned) {
        const dir = dirname(dbPath);
        if (dir && dir !== '.' && !existsSync(dir)) {
            mkdirSync(dir, { recursive: true, mode: 0o700 });
        }
        const Database = await loadDriver(options.logger);
        db = new Database(dbPath);
        // Baileys-Neo (NABIL): the database is readable by the owner only (ignored where unsupported)
        if (dbPath !== ':memory:') {
            try {
                chmodSync(dbPath, 0o600);
            }
            catch (err) {
                // Baileys-Neo (NABIL): file modes are not supported everywhere (for example Windows)
                options.logger?.[process.platform === 'win32' ? 'debug' : 'warn']?.({ err, dbPath }, 'could not restrict the session database to its owner');
            }
        }
    }
    db.exec(SCHEMA);
    const acts = {
        credsGet: db.prepare('SELECT value FROM neo_auth_creds WHERE session = ? AND key = ?'),
        credsSet: db.prepare('INSERT OR REPLACE INTO neo_auth_creds (session, key, value) VALUES (?, ?, ?)'),
        keyGet: db.prepare('SELECT value FROM neo_auth_keys WHERE session = ? AND type = ? AND id = ?'),
        keySet: db.prepare('INSERT OR REPLACE INTO neo_auth_keys (session, type, id, value) VALUES (?, ?, ?, ?)'),
        keyDel: db.prepare('DELETE FROM neo_auth_keys WHERE session = ? AND type = ? AND id = ?'),
        keyList: db.prepare('SELECT id, value FROM neo_auth_keys WHERE session = ? AND type = ?'),
        clearKeys: db.prepare('DELETE FROM neo_auth_keys WHERE session = ?'),
        clearCreds: db.prepare('DELETE FROM neo_auth_creds WHERE session = ?'),
        begin: db.prepare('BEGIN IMMEDIATE'),
        commit: db.prepare('COMMIT'),
        rollback: db.prepare('ROLLBACK')
    };
    const transaction = (fn) => {
        acts.begin.run();
        try {
            fn();
            acts.commit.run();
        }
        catch (err) {
            try {
                acts.rollback.run();
            }
            catch (rollbackError) {
                // Baileys-Neo (NABIL): report the failed rollback; the original error is the one thrown
                options.logger?.error?.({ err: rollbackError, cause: err }, 'sqlite rollback failed');
            }
            throw err;
        }
    };

    let row = acts.credsGet.get(sessionId, CREDS_KEY);
    const migrated = !!options.migrateFrom;

    // one-time import of a useMultiFileAuthState folder
    if (!row && options.migrateFrom && existsSync(options.migrateFrom) && statSync(options.migrateFrom).isDirectory()) {
        const credsFile = join(options.migrateFrom, 'creds.json');
        if (existsSync(credsFile)) {
            transaction(() => {
                for (const file of readdirSync(options.migrateFrom)) {
                    if (!file.endsWith('.json') || file === 'creds.json')
                        continue;
                    const parsed = parseKeyFile(file);
                    if (!parsed)
                        continue;
                    const raw = readFileSync(join(options.migrateFrom, file), 'utf-8');
                    acts.keySet.run(sessionId, parsed.type, parsed.id, seal(openMigratedFile(raw, file), keyContext(parsed.type, parsed.id)));
                }
                acts.credsSet.run(sessionId, CREDS_KEY, seal(openMigratedFile(readFileSync(credsFile, 'utf-8'), 'creds.json'), credsContext));
            });
            row = acts.credsGet.get(sessionId, CREDS_KEY);
        }
    }

    const credsJson = row ? unseal(row.value, credsContext) : undefined;
    if (!credsJson) await ensureCrypto();
    const creds = credsJson ? JSON.parse(credsJson, BufferJSON.reviver) : initAuthCreds();
    let lastCreds = credsJson;
    return {
        state: {
            creds,
            keys: {
                get: (type, ids) => {
                    const data = {};
                    for (const id of ids) {
                        let r = acts.keyGet.get(sessionId, type, id);
                        if (!r && migrated && id.includes(':')) {
                            // useMultiFileAuthState wrote ':' as '-' in file names; adopt the old row under the real id
                            const legacyId = id.replace(/:/g, '-');
                            r = acts.keyGet.get(sessionId, type, legacyId);
                            if (r) {
                                const json = unseal(r.value, keyContext(type, legacyId));
                                const sealed = seal(json, keyContext(type, id));
                                transaction(() => {
                                    acts.keySet.run(sessionId, type, id, sealed);
                                    acts.keyDel.run(sessionId, type, legacyId);
                                });
                                r = { value: sealed };
                            }
                        }
                        if (!r)
                            continue;
                        const value = JSON.parse(unseal(r.value, keyContext(type, id)), BufferJSON.reviver);
                        data[id] = type === 'app-state-sync-key'
                            ? proto.Message.AppStateSyncKeyData.fromObject(value)
                            : value;
                    }
                    return data;
                },
                /** async iterator over [id, value] of one key type (used by migrateAuthState) */
                list: async function* (type) {
                    for (const r of acts.keyList.all(sessionId, type)) {
                        const value = JSON.parse(unseal(r.value, keyContext(type, r.id)), BufferJSON.reviver);
                        yield [r.id, type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(value) : value];
                    }
                },
                /** async iterator over the ids of one key type */
                listIds: async function* (type) {
                    for (const r of acts.keyList.all(sessionId, type)) {
                        yield r.id;
                    }
                },
                set: (data) => {
                    transaction(() => {
                        for (const type in data) {
                            const items = data[type];
                            for (const id in items) {
                                const value = items[id];
                                if (value)
                                    acts.keySet.run(sessionId, type, id, seal(JSON.stringify(value, BufferJSON.replacer), keyContext(type, id)));
                                else
                                    acts.keyDel.run(sessionId, type, id);
                            }
                        }
                    });
                }
            }
        },
        saveCreds: () => {
            const json = JSON.stringify(creds, BufferJSON.replacer);
            if (json === lastCreds)
                return;
            acts.credsSet.run(sessionId, CREDS_KEY, seal(json, credsContext));
            lastCreds = json;
        },
        /** delete this session's creds and keys (other sessions in the same db are kept) */
        clear: () => {
            transaction(() => {
                acts.clearKeys.run(sessionId);
                acts.clearCreds.run(sessionId);
            });
            lastCreds = undefined;
        },
        /** list every session id stored in this database */
        listSessions: () => db.prepare('SELECT DISTINCT session FROM neo_auth_creds').all().map((r) => r.session),
        close: () => {
            if (owned)
                db.close();
        }
    };
}
