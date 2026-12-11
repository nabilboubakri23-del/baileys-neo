// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

/** What one cleanup removed. */
export interface SessionCleanupReport {
    /** Files in the folder when the run started. */
    scanned: number;
    /** Files removed (or that would be, with `dryRun`). */
    removed: number;
    freedBytes: number;
    /** Removed files by kind: `tmp`, `bak`, `session`, `sender-key`, `sender-key-memory`, `device-list`. */
    byKind: Record<string, number>;
    dryRun: boolean;
    durationMs: number;
}

export interface SessionCleanupOptions {
    /** Time between runs, in ms: 60 000 to 2 147 483 647. Default 21 600 000 (6 hours). */
    intervalMs?: number;
    /** Sessions, sender keys and caches not written for this long are removed, in ms: one day or more. Default 30 days. */
    staleAfterMs?: number;
    /** Run once right away. Default true. */
    runOnStart?: boolean;
    /** Report what would be removed without removing anything. Default false. */
    dryRun?: boolean;
    logger?: { info?: (obj: object, msg?: string) => void; warn?: (obj: object, msg?: string) => void };
    /** Called with every finished run's report. */
    onCleanup?: (report: SessionCleanupReport) => void;
}

export interface SessionCleanup {
    /** Clean now; resolves with the report, or undefined when the run failed. */
    run(): Promise<SessionCleanupReport | undefined>;
    /** Stop the timer; a run in progress finishes. */
    stop(): Promise<SessionCleanupReport | undefined>;
    /** The report of the last finished run. */
    readonly lastReport: SessionCleanupReport | undefined;
}

/**
 * Clean a useMultiFileAuthState folder once. Never touches creds.json, identity keys, pre-keys,
 * app-state keys and versions, LID mappings, tctokens, our own sessions or unknown files.
 */
export declare const cleanSessionFolder: (folder: string, options?: Pick<SessionCleanupOptions, 'staleAfterMs' | 'dryRun'>) => Promise<SessionCleanupReport>;

/** Clean a useMultiFileAuthState folder now and then every `intervalMs`. */
export declare const startSessionCleanup: (folder: string, options?: SessionCleanupOptions) => SessionCleanup;

/** Internal: what a session file name is. */
export declare const classifySessionFile: (name: string) => { main: string; suffix?: 'tmp' | 'bak'; kind: string; id?: string; stale: boolean };
