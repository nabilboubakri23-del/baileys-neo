// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// LTHash as WhatsApp uses it for app state integrity: each item is expanded with HKDF to
// 128 bytes and the hash is the pointwise sum of 64 little-endian 16-bit words, modulo 2^16.
import { hkdf } from './hash.js';
const SIZE = 128;
const INFO = 'WhatsApp Patch Integrity';
const combine = (state, item, sign) => {
    const expanded = hkdf(item, SIZE, { info: INFO });
    const words = new DataView(state.buffer, state.byteOffset, SIZE);
    const delta = new DataView(expanded.buffer, expanded.byteOffset, SIZE);
    for (let offset = 0; offset < SIZE; offset += 2) {
        words.setUint16(offset, (words.getUint16(offset, true) + sign * delta.getUint16(offset, true)) & 0xffff, true);
    }
};
export class LTHashAntiTampering {
    /** A new hash: `base` minus every item of `subtract`, plus every item of `add`; `base` is not changed */
    subtractThenAdd(base, subtract, add) {
        const state = new Uint8Array(SIZE);
        state.set(base.subarray(0, SIZE));
        for (const item of subtract)
            combine(state, item, -1);
        for (const item of add)
            combine(state, item, 1);
        return state;
    }
    /** Kept for call sites written against the WASM class; nothing to release */
    free() { }
}
