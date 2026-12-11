// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Session cleanup for useMultiFileAuthState folders: keeps the file count small without touching
 * anything the account needs to stay linked.
 *
 * Never removed:
 *   creds.json and its backup, identity keys, pre-keys, app-state sync keys and versions,
 *   LID mappings, tctokens, our own device sessions, and any file this module does not recognise.
 *
 * Removed:
 *   - `.tmp` files left by an interrupted write (older than ten minutes, so never one in flight);
 *   - `.bak` copies of key files whose main file is present (creds.json.bak is always kept);
 *   - after `staleAfterMs` without a write (default 30 days): Signal sessions and group sender keys
 *     of other people, sender-key memory and device-list caches. WhatsApp rebuilds each of them on
 *     the next message through the usual retry, so nothing is lost; a busy chat is never stale.
 *
 * Every deletion holds the same per-file lock as the auth state's own writes, and removes the main
 * file together with its `.bak` and `.tmp`, so a deleted key is never read back from a backup.
 */
import { readdir, readFile, stat, unlink } from 'fs/promises';
import { join } from 'path';
import { Rift } from '../Rift/index.js';
import { acquireFileLock } from './file-locks.js';

const OPERATION = 'startSessionCleanup';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_TIMER_MS = 2_147_483_647;
const TMP_GRACE_MS = 10 * MINUTE;
const CREDS_FILE = 'creds.json';

const DEFAULTS = Object.freeze({ intervalMs: 6 * 60 * MINUTE, staleAfterMs: 30 * DAY, runOnStart: true, dryRun: false });

/** Key types by file prefix, longest first, since `sender-key-` is also the start of `sender-key-memory-`. */
const KINDS = [
    ['sender-key-memory-', 'sender-key-memory', true],
    ['sender-key-', 'sender-key', true],
    ['session-', 'session', true],
    ['device-list-', 'device-list', true],
    ['pre-key-', 'pre-key', false],
    ['app-state-sync-key-', 'app-state-sync-key', false],
    ['app-state-sync-version-', 'app-state-sync-version', false],
    ['lid-mapping-', 'lid-mapping', false],
    ['identity-key-', 'identity-key', false],
    ['tctoken-', 'tctoken', false]
];

/** What a file name is: its key type, its id, whether staleness may remove it, and its suffix. */
export const classifySessionFile = (name) => {
    const suffix = name.endsWith('.tmp') ? 'tmp' : name.endsWith('.bak') ? 'bak' : undefined;
    const main = suffix ? name.slice(0, -4) : name;
    if (main === CREDS_FILE) {
        return { main, suffix, kind: 'creds', stale: false };
    }
    if (!main.endsWith('.json')) {
        return { main, suffix, kind: 'unknown', stale: false };
    }
    const base = main.slice(0, -'.json'.length);
    for (const [prefix, kind, stale] of KINDS) {
        if (base.startsWith(prefix)) {
            return { main, suffix, kind, id: base.slice(prefix.length), stale };
        }
    }
    return { main, suffix, kind: 'unknown', stale: false };
};

/** The user parts of our own ids (phone number and LID), whose device sessions are always kept. */
const readOwnUsers = async (folder) => {
    try {
        const creds = JSON.parse(await readFile(join(folder, CREDS_FILE), 'utf8'));
        return [creds?.me?.id, creds?.me?.lid]
            .filter((jid) => typeof jid === 'string')
            .map((jid) => jid.split('@')[0].split(':')[0])
            .filter(Boolean);
    }
    catch {
        // missing, unreadable or encrypted creds: we cannot tell our own sessions apart
        return undefined;
    }
};

const isOwnSession = (id, ownUsers) => ownUsers.some((user) => id.startsWith(`${user}.`) || id.startsWith(`${user}_`));

const removeIfPresent = async (path) => {
    try {
        const { size } = await stat(path);
        await unlink(path);
        return size;
    }
    catch (err) {
        if (err?.code === 'ENOENT') {
            return undefined;
        }
        throw err;
    }
};

const checkOptions = (options) => {
    if (options === undefined || options === null) {
        options = {};
    }
    if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Rift('INVALID_ARGUMENT', 'startSessionCleanup options must be an object', { operation: OPERATION, field: 'options' });
    }
    const settings = { ...DEFAULTS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) };
    const range = (field, min, max) => {
        const value = settings[field];
        if (!Number.isInteger(value) || value < min || value > max) {
            throw new Rift('INVALID_ARGUMENT', `${field} must be an integer from ${min} to ${max} ms`, { operation: OPERATION, field });
        }
    };
    range('intervalMs', MINUTE, MAX_TIMER_MS);
    range('staleAfterMs', DAY, Number.MAX_SAFE_INTEGER);
    for (const field of ['runOnStart', 'dryRun']) {
        if (typeof settings[field] !== 'boolean') {
            throw new Rift('INVALID_ARGUMENT', `${field} must be a boolean`, { operation: OPERATION, field });
        }
    }
    return settings;
};

/**
 * Clean one session folder once and report what was removed.
 * @param {string} folder The folder given to useMultiFileAuthState.
 * @param {{ staleAfterMs?: number, dryRun?: boolean, now?: number }} [options]
 */
export const cleanSessionFolder = async (folder, options = {}) => {
    if (typeof folder !== 'string' || !folder) {
        throw new Rift('INVALID_ARGUMENT', 'folder must be the session folder path', { operation: OPERATION, field: 'folder' });
    }
    const { staleAfterMs, dryRun } = checkOptions({ staleAfterMs: options.staleAfterMs, dryRun: options.dryRun });
    const now = options.now ?? Date.now();
    const started = Date.now();
    const report = { scanned: 0, removed: 0, freedBytes: 0, byKind: {}, dryRun, durationMs: 0 };

    let names;
    try {
        names = await readdir(folder);
    }
    catch (err) {
        if (err?.code === 'ENOENT') {
            return report;
        }
        throw Rift.wrap(err, 'AUTH_STATE_CONFLICT', 'Cannot read the session folder', { operation: OPERATION });
    }
    // a folder without creds.json is not a session folder: leave it alone
    if (!names.includes(CREDS_FILE)) {
        report.scanned = names.length;
        return report;
    }
    const present = new Set(names);
    const ownUsers = await readOwnUsers(folder);
    report.scanned = names.length;

    const handled = new Set();
    const count = (kind, bytes) => {
        report.removed++;
        report.freedBytes += bytes;
        report.byKind[kind] = (report.byKind[kind] ?? 0) + 1;
    };

    /** Remove `files` (names in the folder) under the lock of their main file. */
    const remove = async (main, files, kind, shouldRemove) => {
        const release = await acquireFileLock(join(folder, main));
        try {
            if (!(await shouldRemove())) {
                return;
            }
            for (const file of files) {
                handled.add(file);
                const path = join(folder, file);
                const bytes = dryRun ? await stat(path).then((info) => info.size, () => undefined) : await removeIfPresent(path);
                if (bytes !== undefined) {
                    count(file === main ? kind : file.endsWith('.tmp') ? 'tmp' : 'bak', bytes);
                }
            }
        }
        finally {
            release();
        }
    };

    const ageOf = async (file) => {
        try {
            return now - (await stat(join(folder, file))).mtimeMs;
        }
        catch {
            return -1;
        }
    };

    for (const name of names) {
        if (handled.has(name)) {
            continue;
        }
        const info = classifySessionFile(name);

        if (info.suffix === 'tmp') {
            await remove(info.main, [name], 'tmp', async () => (await ageOf(name)) > TMP_GRACE_MS);
            continue;
        }
        if (info.suffix === 'bak') {
            // creds.json.bak and backups of unknown files stay; a backup without its main file is a crash in progress
            if (info.kind === 'creds' || info.kind === 'unknown' || !present.has(info.main)) {
                continue;
            }
            await remove(info.main, [name], 'bak', async () => (await ageOf(info.main)) >= 0);
            continue;
        }
        if (!info.stale || !ownUsers) {
            continue;
        }
        if (info.kind === 'session' && isOwnSession(info.id, ownUsers)) {
            continue;
        }
        const companions = [name, `${name}.bak`, `${name}.tmp`].filter((file) => present.has(file));
        await remove(name, companions, info.kind, async () => (await ageOf(name)) > staleAfterMs);
    }

    report.durationMs = Date.now() - started;
    return report;
};

/**
 * Clean a useMultiFileAuthState folder now and then every `intervalMs` (default every 6 hours).
 * The timer does not keep the process alive. Runs never overlap; a failed run is logged and the
 * next one still happens.
 *
 * @param {string} folder The folder given to useMultiFileAuthState.
 * @param {{ intervalMs?: number, staleAfterMs?: number, runOnStart?: boolean, dryRun?: boolean,
 *   logger?: { info?: Function, warn?: Function }, onCleanup?: (report: object) => void }} [options]
 */
export const startSessionCleanup = (folder, options = {}) => {
    if (typeof folder !== 'string' || !folder) {
        throw new Rift('INVALID_ARGUMENT', 'folder must be the session folder path', { operation: OPERATION, field: 'folder' });
    }
    const { intervalMs, staleAfterMs, runOnStart, dryRun } = checkOptions({ ...options, logger: undefined, onCleanup: undefined });
    const { logger, onCleanup } = options ?? {};
    if (onCleanup !== undefined && typeof onCleanup !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'onCleanup must be a function', { operation: OPERATION, field: 'onCleanup' });
    }

    let timer;
    let running;
    let stopped = false;
    let last;

    const run = () => {
        if (running) {
            return running;
        }
        running = cleanSessionFolder(folder, { staleAfterMs, dryRun })
            .then((report) => {
                last = report;
                if (report.removed > 0) {
                    logger?.info?.({ folder, ...report }, 'session cleanup removed files');
                }
                try {
                    onCleanup?.(report);
                }
                catch (err) {
                    logger?.warn?.({ err }, 'session cleanup callback failed');
                }
                return report;
            }, (err) => {
                logger?.warn?.({ err: Rift.from(err) }, 'session cleanup failed');
                return undefined;
            })
            .finally(() => {
                running = undefined;
                schedule();
            });
        return running;
    };

    const schedule = () => {
        clearTimeout(timer);
        if (stopped) {
            return;
        }
        timer = setTimeout(run, intervalMs);
        timer.unref?.();
    };

    if (runOnStart) {
        timer = setTimeout(run, 0);
        timer.unref?.();
    }
    else {
        schedule();
    }

    return {
        /** Clean now; resolves with the report (or undefined when the run failed). */
        run,
        /** Stop the timer; a run in progress finishes. */
        stop() {
            stopped = true;
            clearTimeout(timer);
            return running ?? Promise.resolve(undefined);
        },
        /** The report of the last finished run. */
        get lastReport() {
            return last;
        }
    };
};
