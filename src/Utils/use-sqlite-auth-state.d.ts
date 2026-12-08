// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { AuthenticationState } from '../Types/index.js';
import type { AuthEncryptionOptions } from './auth-encryption.js';
/** A prepared statement of the synchronous SQLite drivers Baileys-Neo supports. */
export interface SqliteStatementLike {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
}
/**
 * An open SQLite database handle: `bun:sqlite` `Database`, `node:sqlite` `DatabaseSync`
 * or a `better-sqlite3` `Database`. Only the members Baileys-Neo calls are listed.
 */
export interface SqliteDatabaseLike {
    exec(sql: string): unknown;
    prepare(sql: string): SqliteStatementLike;
    close(): unknown;
}
export interface SqliteAuthStateOptions extends AuthEncryptionOptions {
    /** Database file, when the options object is passed as the first argument. Default `'./session.db'`. */
    dbPath?: string;
    /** A database you already opened. Baileys-Neo will not close a database it did not open. */
    database?: SqliteDatabaseLike;
    /** Several sessions (sub-bots) can share one database; each uses its own id. Default `'default'`. */
    sessionId?: string;
    /** One-time import of an existing `useMultiFileAuthState` folder when the session is empty. */
    migrateFrom?: string;
    /** Optional logger (for example the socket's pino logger) for driver fallback, file-mode and rollback problems. */
    logger?: {
        debug?: (obj: unknown, msg?: string) => void;
        warn?: (obj: unknown, msg?: string) => void;
        error?: (obj: unknown, msg?: string) => void;
    };
}
export interface SqliteAuthState {
    state: AuthenticationState;
    /** Writes the creds row (skipped when nothing changed). */
    saveCreds: () => void;
    /** Deletes this session's creds and keys; other sessions in the same database are kept. */
    clear: () => void;
    /** Every session id stored in this database. */
    listSessions: () => string[];
    /** Closes the database when Baileys-Neo opened it. */
    close: () => void;
}
/**
 * Store creds and Signal keys in SQLite.
 * Driver order: `bun:sqlite`, `node:sqlite` (Node >= 22.13), `better-sqlite3`.
 *
 * @example
 * const { state, saveCreds } = await useSqliteAuthState('./session.db', { sessionId: 'bot-1' })
 */
export declare function useSqliteAuthState(dbPath?: string, options?: SqliteAuthStateOptions | SqliteDatabaseLike): Promise<SqliteAuthState>;
/** Upstream Baileys style: one options object, or an already opened database. */
export declare function useSqliteAuthState(options: SqliteAuthStateOptions | SqliteDatabaseLike): Promise<SqliteAuthState>;
