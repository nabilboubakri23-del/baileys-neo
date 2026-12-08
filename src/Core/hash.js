// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Hashing and key derivation on node:crypto, in place of the WASM core.
import { createHash, hkdfSync } from 'crypto';
const EMPTY = Buffer.alloc(0);
/** MD5 digest of a buffer */
export const md5 = (buffer) => new Uint8Array(createHash('md5').update(buffer).digest());
/** HKDF-SHA256 (RFC 5869); an absent salt is the empty salt, an absent info the empty string */
export const hkdf = (buffer, expandedLength, { salt, info } = {}) => new Uint8Array(hkdfSync('sha256', buffer, salt ?? EMPTY, info ?? '', expandedLength));
