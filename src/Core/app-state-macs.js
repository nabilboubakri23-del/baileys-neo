// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// App state (syncd) key expansion and MACs on node:crypto.
import { createHmac } from 'crypto';
import { hkdf } from './hash.js';
const MUTATION_KEYS_INFO = 'WhatsApp Mutation Keys';
const hmac = (algorithm, key, ...parts) => {
    const mac = createHmac(algorithm, key);
    for (const part of parts)
        mac.update(part);
    return mac.digest();
};
const uint64 = (value) => {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(value));
    return buffer;
};
/** The five 32-byte keys of an app state sync key */
export const expandAppStateKeys = (keyData) => {
    const expanded = hkdf(keyData, 160, { info: MUTATION_KEYS_INFO });
    return {
        indexKey: expanded.slice(0, 32),
        valueEncryptionKey: expanded.slice(32, 64),
        valueMacKey: expanded.slice(64, 96),
        snapshotMacKey: expanded.slice(96, 128),
        patchMacKey: expanded.slice(128, 160),
        free() { }
    };
};
/** Value MAC: HMAC-SHA512 over operation, key id, data and the key data length, first 32 bytes */
export const generateContentMac = (operation, data, keyId, key) => {
    const keyData = Buffer.concat([Buffer.from([operation]), keyId]);
    const last = Buffer.alloc(8);
    last[7] = keyData.length;
    return new Uint8Array(hmac('sha512', key, keyData, data, last).subarray(0, 32));
};
/** Index MAC: HMAC-SHA256 of the index */
export const generateIndexMac = (indexBytes, key) => new Uint8Array(hmac('sha256', key, indexBytes));
/** Snapshot MAC: HMAC-SHA256 over the LTHash, the version (64-bit big-endian) and the collection name */
export const generateSnapshotMac = (ltHash, version, name, key) => new Uint8Array(hmac('sha256', key, ltHash, uint64(version), Buffer.from(name, 'utf8')));
/** Patch MAC: HMAC-SHA256 over the snapshot MAC, every value MAC, the version and the collection name */
export const generatePatchMac = (snapshotMac, valueMacs, version, name, key) => new Uint8Array(hmac('sha256', key, snapshotMac, ...valueMacs, uint64(version), Buffer.from(name, 'utf8')));
