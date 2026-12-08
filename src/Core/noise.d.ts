// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** WhatsApp's Noise_XX_25519_AESGCM_SHA256 symmetric state and frame codec */
export declare class NoiseSession {
    constructor(publicKey: Uint8Array, noiseHeader: Uint8Array, routingInfo?: Uint8Array | null);
    readonly isFinished: boolean;
    readonly bufferedBytes: number;
    getHash(): Uint8Array;
    authenticate(data: Uint8Array): void;
    encrypt(plaintext: Uint8Array): Uint8Array;
    decrypt(ciphertext: Uint8Array): Uint8Array;
    mixIntoKey(data: Uint8Array): void;
    finishInit(): void;
    encodeFrameRaw(data: Uint8Array): Uint8Array;
    feedFrames(data: Uint8Array): void;
    nextFrameRaw(): Uint8Array | undefined;
    clearBuffer(): void;
    /** No-op, kept for compatibility with the WASM class */
    free(): void;
}
