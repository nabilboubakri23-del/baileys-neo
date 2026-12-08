// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export interface HkdfInfo {
    salt?: Uint8Array;
    info?: string;
}
/** MD5 digest of a buffer */
export declare const md5: (buffer: Uint8Array) => Uint8Array;
/** HKDF-SHA256 (RFC 5869) */
export declare const hkdf: (buffer: Uint8Array, expandedLength: number, info?: HkdfInfo) => Uint8Array;
