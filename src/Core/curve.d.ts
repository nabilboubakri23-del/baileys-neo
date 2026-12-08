// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export interface CurveKeyPair {
    /** 33 bytes, 0x05-prefixed */
    pubKey: Uint8Array;
    /** 32 bytes, clamped */
    privKey: Uint8Array;
}
/** The 33-byte public key (0x05-prefixed) of a 32-byte private key */
export declare const publicKeyFromPrivate: (privateKey: Uint8Array) => Uint8Array;
/** A new Curve25519 key pair */
export declare const generateKeyPair: () => CurveKeyPair;
/** X25519 shared secret of a public key (33 or 32 bytes) and a private key */
export declare const calculateAgreement: (publicKey: Uint8Array, privateKey: Uint8Array) => Uint8Array;
/** XEdDSA signature, 64 bytes; `random` defaults to 64 fresh random bytes */
export declare const calculateSignature: (privateKey: Uint8Array, message: Uint8Array, random?: Uint8Array) => Uint8Array;
/** Whether an XEdDSA signature is valid; throws a 400 Boom on malformed input */
export declare const verifySignature: (publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
