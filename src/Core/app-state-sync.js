// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// Based on wacore-appstate (oxidezap/whatsapp-rust, rev f326af6, MIT) and the AppStateBatch binding of
// @whiskeysockets/baileys-core 0.6.0 (MIT), which this module replaces. See NOTICE.md.
//
// Decodes app state (syncd) snapshots and patches, folds their value MACs into the LTHash and
// checks every MAC, with the same rules, the same order of checks and the same errors as the
// WASM core, so the stored state and the recovery paths in Utils/app-state.js behave as before.
import { Boom } from '@hapi/boom';
import { createDecipheriv, createHmac, timingSafeEqual } from 'crypto';
import { proto } from 'protococktail';
import { expandAppStateKeys, generateContentMac, generateSnapshotMac } from './app-state-macs.js';
import { LTHashAntiTampering } from './lt-hash.js';
import { canonicalProtobuf } from './protobuf-strict.js';
const SET = proto.SyncdMutation.SyncdOperation.SET;
const REMOVE = proto.SyncdMutation.SyncdOperation.REMOVE;
const MAC_LENGTH = 32;
const IV_LENGTH = 16;
const LT_HASH = new LTHashAntiTampering();
const ZERO_HASH = new Uint8Array(128);
const MESSAGES = {
    MismatchingLTHash: 'mismatching LTHash',
    MismatchingContentMAC: 'mismatching content MAC',
    MismatchingIndexMAC: 'mismatching index MAC',
    KeyNotFound: "didn't find app state key",
    MissingValueBlob: 'missing value blob in record',
    ValueBlobTooShort: 'value blob too short (need at least 48 bytes for IV + MAC)',
    DecryptionFailed: 'decryption failed',
    DecodeFailed: 'failed to decode protobuf',
    MissingIndexMAC: 'missing index MAC in record',
    MissingKeyId: 'missing key ID in record',
    SnapshotMACMismatch: 'snapshot MAC mismatch',
    SnapshotMACMissing: 'snapshot MAC missing',
    PatchSnapshotMACMismatch: 'patch snapshot MAC mismatch',
    PatchMACMismatch: 'patch MAC mismatch',
    DuplicateIndexInPatch: 'duplicate index within a single patch'
};
const STATUS = { AppStateKeyNotFound: 404, LTHashMismatchError: 409, AppStateProcessingError: 422 };
const ERROR_NAMES = {
    KeyNotFound: 'AppStateKeyNotFound',
    MismatchingLTHash: 'LTHashMismatchError',
    SnapshotMACMismatch: 'LTHashMismatchError',
    PatchSnapshotMACMismatch: 'LTHashMismatchError'
};
/** The error the WASM core threw, as a Boom: its name tells Utils/app-state.js which recovery to take */
const appStateError = (kind, message = MESSAGES[kind]) => {
    const name = ERROR_NAMES[kind] ?? 'AppStateProcessingError';
    const error = new Boom(message, { statusCode: STATUS[name], data: { kind } });
    error.name = name;
    return error;
};
const present = (value) => value !== null && value !== undefined;
const toBigInt = (value) => {
    if (!present(value))
        return 0n;
    if (typeof value === 'bigint')
        return value;
    if (typeof value === 'number')
        return BigInt(value);
    return BigInt.asUintN(64, (BigInt(value.high >>> 0) << 32n) | BigInt(value.low >>> 0));
};
const base64 = (bytes) => Buffer.from(bytes).toString('base64');
const equal = (a, b) => a.length === b.length && timingSafeEqual(a, b);
/** The value MAC at the end of a value blob; a blob shorter than a MAC folds what WA Web folds */
const valueMacTail = (blob) => blob.subarray(blob.length >= MAC_LENGTH ? blob.length - MAC_LENGTH : Math.max(0, 2 * blob.length - MAC_LENGTH));
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });
const isWellFormed = (text) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text);
/** The index as a list of strings, or empty when it is not one: serde_json's Vec<String> in the core */
const parseIndex = (bytes) => {
    try {
        const parsed = JSON.parse(STRICT_UTF8.decode(bytes));
        if (Array.isArray(parsed) && parsed.every((part) => typeof part === 'string' && isWellFormed(part)))
            return parsed;
    }
    catch {
        // not UTF-8 or not JSON: an empty index, as in the core
    }
    return [];
};
const indexMacOf = (mutation) => mutation.record?.index?.blob ?? undefined;
const knownOperation = (operation) => {
    if (!present(operation))
        return SET;
    if (operation === SET || operation === REMOVE)
        return operation;
    throw appStateError('UnsupportedSyncdOperation', `unsupported syncd operation ${operation} in patch`);
};
const to64BitNetworkOrder = (version) => {
    const out = Buffer.alloc(8);
    out.writeUInt32BE(Number(BigInt.asUintN(32, version)), 4);
    return out;
};
const patchMac = (patch, name, key, version) => {
    const hmac = createHmac('sha256', key);
    if (present(patch.snapshotMac))
        hmac.update(patch.snapshotMac);
    for (const mutation of patch.mutations) {
        const blob = mutation.record?.value?.blob;
        if (present(blob))
            hmac.update(valueMacTail(blob));
    }
    hmac.update(to64BitNetworkOrder(version));
    hmac.update(name);
    return hmac.digest();
};
const snapshotMac = (hash, version, name, key) => Buffer.from(generateSnapshotMac(hash, BigInt.asUintN(32, version), name, key));
/** Key lookup by key id, expanding each key once per call, as the core's lookup_app_state_key */
const keyLookup = (keys) => {
    const expanded = new Map();
    return (keyId) => {
        const id = base64(keyId);
        let key = expanded.get(id);
        if (!key) {
            const data = keys.get(id);
            if (data === undefined)
                throw appStateError('KeyNotFound');
            key = expandAppStateKeys(data);
            expanded.set(id, key);
        }
        return key;
    };
};
/** Decrypts and checks one record: the core's decode_record */
const decodeRecord = (operation, record, keys, keyId, validateMacs) => {
    const blob = record.value?.blob;
    if (!present(blob))
        throw appStateError('MissingValueBlob');
    if (blob.length < IV_LENGTH + MAC_LENGTH)
        throw appStateError('ValueBlobTooShort');
    const iv = blob.subarray(0, IV_LENGTH);
    const ciphertext = blob.subarray(IV_LENGTH, blob.length - MAC_LENGTH);
    const valueMac = blob.subarray(blob.length - MAC_LENGTH);
    if (validateMacs) {
        const expected = Buffer.from(generateContentMac(operation === SET ? 1 : 2, blob.subarray(0, blob.length - MAC_LENGTH), keyId, keys.valueMacKey));
        if (!equal(expected, Buffer.from(valueMac)))
            throw appStateError('MismatchingContentMAC');
    }
    let plaintext;
    try {
        const decipher = createDecipheriv('aes-256-cbc', keys.valueEncryptionKey, iv);
        plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    }
    catch {
        throw appStateError('DecryptionFailed');
    }
    // read as the core's codec did (strict wire, its schema), then decode the canonical bytes
    const canonical = canonicalProtobuf(plaintext);
    if (!canonical)
        throw appStateError('DecodeFailed');
    let action;
    try {
        action = proto.SyncActionData.decode(canonical);
    }
    catch {
        throw appStateError('DecodeFailed');
    }
    const index = action.index ?? new Uint8Array(0);
    if (validateMacs) {
        const stored = record.index?.blob;
        if (!present(stored))
            throw appStateError('MissingIndexMAC');
        const computed = createHmac('sha256', keys.indexKey).update(index).digest();
        if (!equal(computed, Buffer.from(stored)))
            throw appStateError('MismatchingIndexMAC');
    }
    const indexList = parseIndex(index);
    const indexMac = record.index?.blob;
    if (!present(indexMac))
        throw appStateError('MissingIndexMAC');
    return {
        mutation: { index: indexList, value: action.value ?? undefined },
        macs: { indexMac: new Uint8Array(indexMac), valueMac: new Uint8Array(valueMac) }
    };
};
/** What one snapshot or patch produced; the same surface as the WASM AppStateBatch */
export class AppStateBatch {
    #mutations;
    #added;
    #removed;
    constructor(version, hash, mutations, added, removed) {
        this.version = version;
        this.hash = hash;
        this.#mutations = mutations;
        this.#added = added;
        this.#removed = removed;
    }
    /** Each mutation as encoded SyncActionData: the index list and the action value */
    actions() {
        return this.#mutations.map(({ index, value }) => proto.SyncActionData.encode({ index: Buffer.from(JSON.stringify(index)), value }).finish());
    }
    /** base64 index MAC to value MAC, for every SET */
    addedMacs() {
        return new Map(this.#added.map(({ indexMac, valueMac }) => [base64(indexMac), valueMac]));
    }
    /** The index MAC of every REMOVE */
    removedMacs() {
        return this.#removed.map((indexMac) => indexMac);
    }
    /** Nothing to release; kept for call sites written against the WASM class */
    free() { }
}
/** Folds and decodes a full snapshot, from an empty hash */
export const processAppStateSnapshot = (name, bytes, keys, validateMacs) => {
    const snapshot = proto.SyncdSnapshot.decode(bytes);
    const version = toBigInt(snapshot.version?.version);
    const getKeys = keyLookup(keys);
    const records = snapshot.records ?? [];
    // the last record of each index wins, in the order the snapshot lists them
    const seen = new Set();
    const winners = [];
    for (let i = records.length - 1; i >= 0; i--) {
        const record = records[i];
        if (!present(record.value?.blob))
            continue;
        const index = base64(record.index?.blob ?? new Uint8Array(0));
        if (!seen.has(index)) {
            seen.add(index);
            winners.push(record);
        }
    }
    winners.reverse();
    const hash = Buffer.from(LT_HASH.subtractThenAdd(ZERO_HASH, [], winners.map((record) => valueMacTail(record.value.blob))));
    if (records.some((record) => !present(record.value?.blob)))
        throw appStateError('MissingValueBlob');
    if (validateMacs) {
        const keyId = snapshot.keyId?.id;
        if (!present(snapshot.mac) || !present(keyId))
            throw appStateError('SnapshotMACMissing');
        const keys = getKeys(keyId);
        if (!equal(snapshotMac(hash, version, name, keys.snapshotMacKey), Buffer.from(snapshot.mac)))
            throw appStateError('SnapshotMACMismatch');
    }
    const mutations = [];
    const added = [];
    for (const record of winners) {
        const keyId = record.keyId?.id;
        if (!present(keyId))
            throw appStateError('MissingKeyId');
        const { mutation, macs } = decodeRecord(SET, record, getKeys(keyId), keyId, validateMacs);
        added.push(macs);
        mutations.push(mutation);
    }
    return new AppStateBatch(version, new Uint8Array(hash), mutations, added, []);
};
/** Applies one patch on top of the given version and hash; previousMacs maps base64 index MACs to stored value MACs */
export const processAppStatePatch = (name, bytes, version, hash, keys, previousMacs, validateMacs) => {
    const patch = proto.SyncdPatch.decode(bytes);
    if (hash?.length !== 128)
        throw new Boom('app-state hash must be 128 bytes', { statusCode: 400 });
    const getKeys = keyLookup(keys);
    const mutations = patch.mutations ?? [];
    const originalVersion = BigInt(version);
    const hadNoPriorState = originalVersion === 0n && Buffer.from(hash).equals(Buffer.from(ZERO_HASH));
    const patchVersion = toBigInt(patch.version?.version);
    const expectedVersion = originalVersion + 1n;
    if (!hadNoPriorState && patchVersion !== expectedVersion) {
        throw appStateError('PatchVersionMismatch', `patch version mismatch: expected ${expectedVersion}, got ${patchVersion}`);
    }
    const operations = mutations.map((mutation) => knownOperation(mutation.operation));
    if (validateMacs) {
        if (!patch.keyId?.id?.length)
            throw appStateError('MissingKeyId');
        if (!present(patch.patchMac))
            throw appStateError('PatchMACMismatch');
        if (!present(patch.snapshotMac))
            throw appStateError('PatchSnapshotMACMismatch');
    }
    // LTHash: add every SET value MAC, subtract what each mutation replaces. A REMOVE always resolves
    // against the stored MACs; a SET first against an earlier SET of the same index in this patch.
    // When every mutation has an index, a SET whose index is also removed in this patch subtracts nothing.
    const indexMode = mutations.every((mutation) => present(indexMacOf(mutation)));
    const removedInPatch = new Set();
    if (indexMode) {
        mutations.forEach((mutation, i) => {
            if (operations[i] === REMOVE && present(mutation.operation))
                removedInPatch.add(base64(indexMacOf(mutation)));
        });
    }
    const inPatch = new Map();
    const subtract = [];
    const add = [];
    mutations.forEach((mutation, i) => {
        const isSet = operations[i] === SET;
        const blob = mutation.record?.value?.blob;
        if (isSet && present(blob))
            add.push(valueMacTail(blob));
        const indexMac = indexMacOf(mutation);
        if (!present(indexMac))
            return;
        const id = base64(indexMac);
        if (isSet && removedInPatch.has(id))
            return;
        const previous = isSet && inPatch.has(id) ? inPatch.get(id) : previousMacs.get(id);
        if (isSet && present(blob))
            inPatch.set(id, valueMacTail(blob));
        if (previous !== undefined)
            subtract.push(previous);
    });
    const nextHash = Buffer.from(LT_HASH.subtractThenAdd(hash, subtract, add));
    let diverged = false;
    if (validateMacs) {
        const keys = getKeys(patch.keyId.id);
        if (!equal(patchMac(patch, name, keys.patchMacKey, patchVersion), Buffer.from(patch.patchMac)))
            throw appStateError('PatchMACMismatch');
        diverged = !equal(snapshotMac(nextHash, patchVersion, name, keys.snapshotMacKey), Buffer.from(patch.snapshotMac));
        // a repeated index within one operation is a tampering signal, as in WA Web
        const seen = { [SET]: new Set(), [REMOVE]: new Set() };
        mutations.forEach((mutation, i) => {
            const indexMac = indexMacOf(mutation);
            if (!present(indexMac))
                return;
            const id = base64(indexMac);
            if (seen[operations[i]].has(id))
                throw appStateError('DuplicateIndexInPatch');
            seen[operations[i]].add(id);
        });
    }
    const decoded = [];
    const added = [];
    const removed = [];
    mutations.forEach((mutation, i) => {
        if (!present(mutation.record))
            return;
        const keyId = mutation.record.keyId?.id;
        if (!present(keyId))
            throw appStateError('MissingKeyId');
        const { mutation: decodedMutation, macs } = decodeRecord(operations[i], mutation.record, getKeys(keyId), keyId, validateMacs);
        if (operations[i] === SET)
            added.push(macs);
        else
            removed.push(macs.indexMac);
        decoded.push(decodedMutation);
    });
    // an authentic patch (valid patch MAC) whose snapshot MAC cannot match means the local hash diverged
    if (diverged)
        throw appStateError('MismatchingLTHash');
    return new AppStateBatch(patchVersion, new Uint8Array(nextHash), decoded, added, removed);
};
