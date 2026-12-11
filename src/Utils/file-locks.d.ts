// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** Internal: waits for the per-path lock and resolves with its release function. */
export declare const acquireFileLock: (path: string) => Promise<() => void>;
