// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * One mutex per file path, shared by useMultiFileAuthState and startSessionCleanup so a cleanup
 * never deletes a file while it is being written. The map is pruned on every release, so a
 * long-lived process touching many distinct keys does not keep entries forever.
 * Internal: not exported from the package.
 */
import { Mutex } from '#vendor/async-mutex';

const fileLocks = new Map();

/** Wait for the lock on `path`; resolves with the function that releases it. */
export const acquireFileLock = async (path) => {
    let entry = fileLocks.get(path);
    if (!entry) {
        entry = { mutex: new Mutex(), refCount: 0 };
        fileLocks.set(path, entry);
    }
    entry.refCount++;
    const release = await entry.mutex.acquire();
    return () => {
        release();
        entry.refCount--;
        // Drop the entry only when the last caller leaves and the map still holds it.
        if (entry.refCount === 0 && fileLocks.get(path) === entry) {
            fileLocks.delete(path);
        }
    };
};
