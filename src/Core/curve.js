// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Curve25519 as the Signal protocol uses it: X25519 key pairs and agreement on node:crypto, and
// XEdDSA signatures (the Signal variant that stores the Edwards sign bit in the last signature byte)
// on the audited @noble/curves point arithmetic.
import { Boom } from '@hapi/boom';
import { ed25519 } from '@noble/curves/ed25519';
import { createHash, createPrivateKey, createPublicKey, diffieHellman, randomBytes } from 'crypto';
const KEY_TYPE = 0x05;
const KEY_LENGTH = 32;
const SIGNATURE_LENGTH = 64;
const PKCS8_X25519 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const SPKI_X25519 = Buffer.from('302a300506032b656e032100', 'hex');
const HASH1_PREFIX = Buffer.concat([Buffer.from([0xfe]), Buffer.alloc(31, 0xff)]);
const Point = ed25519.ExtendedPoint;
const { p: P, n: L } = ed25519.CURVE;
const mod = (value, modulus) => {
    const result = value % modulus;
    return result >= 0n ? result : result + modulus;
};
const pow = (base, exponent, modulus) => {
    let result = 1n;
    base = mod(base, modulus);
    for (; exponent > 0n; exponent >>= 1n, base = (base * base) % modulus) {
        if (exponent & 1n)
            result = (result * base) % modulus;
    }
    return result;
};
const toNumber = (bytes) => BigInt('0x' + (Buffer.from(bytes).reverse().toString('hex') || '0'));
const toBytes = (value) => Buffer.from(value.toString(16).padStart(64, '0'), 'hex').reverse();
const sha512 = (...parts) => {
    const hash = createHash('sha512');
    for (const part of parts)
        hash.update(part);
    return hash.digest();
};
const assertLength = (bytes, length, what) => {
    if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
        throw new Boom(`invalid ${what}: expected ${length} bytes, got ${bytes?.length}`, { statusCode: 400 });
    }
};
/** The 32 bytes of a public key, from its 33-byte (0x05-prefixed) or bare form */
const publicBytes = (publicKey) => {
    if (publicKey?.length === KEY_LENGTH + 1) {
        if (publicKey[0] !== KEY_TYPE)
            throw new Boom(`invalid public key type: ${publicKey[0]}`, { statusCode: 400 });
        return publicKey.subarray(1);
    }
    assertLength(publicKey, KEY_LENGTH, 'public key');
    return publicKey;
};
const clamp = (privateKey) => {
    const clamped = Buffer.from(privateKey);
    clamped[0] &= 248;
    clamped[31] &= 127;
    clamped[31] |= 64;
    return clamped;
};
const privateKeyObject = (privateKey) => createPrivateKey({ key: Buffer.concat([PKCS8_X25519, privateKey]), format: 'der', type: 'pkcs8' });
const publicKeyObject = (publicKey) => createPublicKey({ key: Buffer.concat([SPKI_X25519, publicKey]), format: 'der', type: 'spki' });
/** The 33-byte public key (0x05-prefixed) of a 32-byte private key */
export const publicKeyFromPrivate = (privateKey) => {
    assertLength(privateKey, KEY_LENGTH, 'private key');
    const raw = createPublicKey(privateKeyObject(clamp(privateKey))).export({ format: 'der', type: 'spki' }).subarray(SPKI_X25519.length);
    return new Uint8Array(Buffer.concat([Buffer.from([KEY_TYPE]), raw]));
};
/** A new key pair: a clamped 32-byte private key and its 33-byte public key */
export const generateKeyPair = () => {
    const privKey = new Uint8Array(clamp(randomBytes(KEY_LENGTH)));
    return { pubKey: publicKeyFromPrivate(privKey), privKey };
};
/** X25519 shared secret of a public key (33 or 32 bytes) and a private key */
export const calculateAgreement = (publicKey, privateKey) => {
    assertLength(privateKey, KEY_LENGTH, 'private key');
    try {
        return new Uint8Array(diffieHellman({ privateKey: privateKeyObject(clamp(privateKey)), publicKey: publicKeyObject(publicBytes(publicKey)) }));
    }
    catch (error) {
        // node:crypto refuses small-order public keys, whose shared secret would be all zeros
        throw new Boom('invalid public key: key agreement failed', { statusCode: 400, data: { cause: error?.message } });
    }
};
/** XEdDSA signature of a message with a Curve25519 private key; randomised, 64 bytes */
export const calculateSignature = (privateKey, message, random = randomBytes(64)) => {
    assertLength(privateKey, KEY_LENGTH, 'private key');
    assertLength(random, 64, 'signature randomness');
    const a = clamp(privateKey);
    const scalar = mod(toNumber(a), L);
    const publicPoint = Point.BASE.multiply(scalar).toRawBytes();
    const signBit = publicPoint[31] & 0x80;
    const r = mod(toNumber(sha512(HASH1_PREFIX, a, message, random)), L);
    const R = Point.BASE.multiply(r === 0n ? L : r).toRawBytes();
    const h = mod(toNumber(sha512(R, publicPoint, message)), L);
    const s = toBytes(mod(r + h * scalar, L));
    s[31] = (s[31] & 0x7f) | signBit;
    return new Uint8Array(Buffer.concat([R, s]));
};
/** Whether a 64-byte XEdDSA signature of a message is valid for a public key (33 or 32 bytes); throws on malformed input */
export const verifySignature = (publicKey, message, signature) => {
    const u = toNumber(publicBytes(publicKey));
    assertLength(signature, SIGNATURE_LENGTH, 'signature');
    if (u >= P || u === P - 1n)
        return false;
    // Montgomery u to Edwards y, with the sign bit carried in the signature
    const y = mod((u - 1n) * pow(u + 1n, P - 2n, P), P);
    const encodedA = toBytes(y);
    encodedA[31] = (encodedA[31] & 0x7f) | (signature[63] & 0x80);
    const s = Buffer.from(signature.subarray(32, 64));
    s[31] &= 0x7f;
    const sValue = toNumber(s);
    if (sValue >= L)
        return false;
    let A;
    try {
        A = Point.fromHex(encodedA);
    }
    catch {
        return false;
    }
    const R = signature.subarray(0, 32);
    const h = mod(toNumber(sha512(R, encodedA, message)), L);
    const check = Point.BASE.multiplyUnsafe(sValue).subtract(A.multiplyUnsafe(h));
    return Buffer.from(check.toRawBytes()).equals(Buffer.from(R));
};
