// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** What one app state snapshot or patch produced */
export declare class AppStateBatch {
    private constructor();
    readonly version: bigint;
    /** The LTHash after the batch, 128 bytes */
    readonly hash: Uint8Array;
    /** Each mutation as encoded SyncActionData (index list and action value) */
    actions(): Uint8Array[];
    /** base64 index MAC to value MAC, for every SET */
    addedMacs(): Map<string, Uint8Array>;
    /** The index MAC of every REMOVE */
    removedMacs(): Uint8Array[];
    /** No-op, kept for compatibility with the WASM class */
    free(): void;
}
/**
 * Folds and decodes a full snapshot from an empty hash. `keys` maps base64 key ids to key data.
 * Errors carry the core's names: AppStateKeyNotFound, LTHashMismatchError or AppStateProcessingError.
 */
export declare const processAppStateSnapshot: (name: string, bytes: Uint8Array, keys: Map<string, Uint8Array>, validateMacs: boolean) => AppStateBatch;
/**
 * Applies one patch on top of `version` and `hash`. `previousMacs` maps base64 index MACs to the
 * stored value MACs of the indexes the patch touches.
 */
export declare const processAppStatePatch: (name: string, bytes: Uint8Array, version: bigint, hash: Uint8Array, keys: Map<string, Uint8Array>, previousMacs: Map<string, Uint8Array>, validateMacs: boolean) => AppStateBatch;
