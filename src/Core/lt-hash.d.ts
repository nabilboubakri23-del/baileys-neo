// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export declare class LTHashAntiTampering {
    /** A new hash: `base` minus every item of `subtract`, plus every item of `add` */
    subtractThenAdd(base: Uint8Array, subtract: Uint8Array[], add: Uint8Array[]): Uint8Array;
    /** No-op, kept for compatibility with the WASM class */
    free(): void;
}
