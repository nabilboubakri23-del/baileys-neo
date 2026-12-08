// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export interface ExpandedAppStateKeys {
    readonly indexKey: Uint8Array;
    readonly valueEncryptionKey: Uint8Array;
    readonly valueMacKey: Uint8Array;
    readonly snapshotMacKey: Uint8Array;
    readonly patchMacKey: Uint8Array;
    /** No-op, kept for compatibility with the WASM class */
    free(): void;
}
export declare const expandAppStateKeys: (keyData: Uint8Array) => ExpandedAppStateKeys;
export declare const generateContentMac: (operation: number, data: Uint8Array, keyId: Uint8Array, key: Uint8Array) => Uint8Array;
export declare const generateIndexMac: (indexBytes: Uint8Array, key: Uint8Array) => Uint8Array;
export declare const generateSnapshotMac: (ltHash: Uint8Array, version: number | bigint, name: string, key: Uint8Array) => Uint8Array;
export declare const generatePatchMac: (snapshotMac: Uint8Array, valueMacs: Uint8Array[], version: number | bigint, name: string, key: Uint8Array) => Uint8Array;
