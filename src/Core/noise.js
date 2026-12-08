// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// The Noise transport WhatsApp speaks: Noise_XX_25519_AESGCM_SHA256 with WhatsApp's prologue,
// 3-byte length-prefixed frames, and an intro header (with optional routing info) on the first frame.
// The Diffie-Hellman steps and the certificate check stay in Utils/noise-handler.js; this class keeps
// the symmetric state, the frame buffer and the counters, on node:crypto.
import { Boom } from '@hapi/boom';
import { createCipheriv, createDecipheriv, createHash } from 'crypto';
import { hkdf } from './hash.js';
const NOISE_MODE = Buffer.from('Noise_XX_25519_AESGCM_SHA256\0\0\0\0');
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const FRAME_HEADER_LENGTH = 3;
const MAX_FRAME_LENGTH = 0xffffff;
const EMPTY = Buffer.alloc(0);
const iv = (counter) => {
    const buffer = Buffer.alloc(IV_LENGTH);
    buffer.writeUInt32BE(counter, 8);
    return buffer;
};
const sha256 = (...parts) => {
    const hash = createHash('sha256');
    for (const part of parts)
        hash.update(part);
    return hash.digest();
};
const seal = (plaintext, key, counter, aad) => {
    const cipher = createCipheriv('aes-256-gcm', key, iv(counter));
    cipher.setAAD(aad);
    return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
};
const open = (ciphertext, key, counter, aad) => {
    if (ciphertext.length < TAG_LENGTH)
        throw new Boom('noise ciphertext too short', { statusCode: 400 });
    const decipher = createDecipheriv('aes-256-gcm', key, iv(counter));
    decipher.setAAD(aad);
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - TAG_LENGTH));
    return Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - TAG_LENGTH)), decipher.final()]);
};
const split = (data, salt) => {
    const key = Buffer.from(hkdf(data, 64, { salt, info: '' }));
    return [key.subarray(0, 32), key.subarray(32)];
};
const lengthPrefix = (length) => {
    const prefix = Buffer.alloc(FRAME_HEADER_LENGTH);
    prefix.writeUIntBE(length, 0, FRAME_HEADER_LENGTH);
    return prefix;
};
const introHeader = (noiseHeader, routingInfo) => {
    if (!routingInfo?.length)
        return Buffer.from(noiseHeader);
    return Buffer.concat([Buffer.from('ED'), Buffer.from([0, 1]), lengthPrefix(routingInfo.length), Buffer.from(routingInfo), Buffer.from(noiseHeader)]);
};
export class NoiseSession {
    #hash;
    #salt;
    #encKey;
    #decKey;
    #readCounter = 0;
    #writeCounter = 0;
    #finished = false;
    #intro;
    #buffer = EMPTY;
    /** Starts the handshake: the prologue and the client's ephemeral public key enter the hash */
    constructor(publicKey, noiseHeader, routingInfo) {
        this.#hash = NOISE_MODE.length === 32 ? Buffer.from(NOISE_MODE) : sha256(NOISE_MODE);
        this.#salt = this.#hash;
        this.#encKey = this.#hash;
        this.#decKey = this.#hash;
        this.#intro = introHeader(noiseHeader, routingInfo);
        this.authenticate(noiseHeader);
        this.authenticate(publicKey);
    }
    /** Whether the handshake is over and frames are transport messages */
    get isFinished() {
        return this.#finished;
    }
    /** Bytes received but not yet returned as a frame */
    get bufferedBytes() {
        return this.#buffer.length;
    }
    /** The handshake hash */
    getHash() {
        return new Uint8Array(this.#hash);
    }
    /** Mixes data into the handshake hash; no-op once the handshake is over */
    authenticate(data) {
        if (!this.#finished)
            this.#hash = sha256(this.#hash, data);
    }
    /** Encrypts with the current key, the write counter and the handshake hash as associated data */
    encrypt(plaintext) {
        const ciphertext = seal(plaintext, this.#encKey, this.#writeCounter++, this.#hash);
        this.authenticate(ciphertext);
        return new Uint8Array(ciphertext);
    }
    /** Decrypts with the current key; during the handshake both directions share the write counter */
    decrypt(ciphertext) {
        const counter = this.#finished ? this.#readCounter++ : this.#writeCounter++;
        const plaintext = open(Buffer.from(ciphertext), this.#decKey, counter, this.#hash);
        this.authenticate(ciphertext);
        return new Uint8Array(plaintext);
    }
    /** Mixes a Diffie-Hellman output into the chaining key and resets the counters */
    mixIntoKey(data) {
        const [write, read] = split(data, this.#salt);
        this.#salt = write;
        this.#encKey = read;
        this.#decKey = read;
        this.#readCounter = 0;
        this.#writeCounter = 0;
    }
    /** Ends the handshake: separate send and receive keys, empty associated data */
    finishInit() {
        const [write, read] = split(EMPTY, this.#salt);
        this.#encKey = write;
        this.#decKey = read;
        this.#hash = EMPTY;
        this.#readCounter = 0;
        this.#writeCounter = 0;
        this.#finished = true;
    }
    /** A frame to send: encrypted once the handshake is over, the intro header on the first one */
    encodeFrameRaw(data) {
        const payload = this.#finished ? Buffer.from(this.encrypt(data)) : Buffer.from(data);
        if (payload.length > MAX_FRAME_LENGTH)
            throw new Boom(`noise frame too large: ${payload.length} bytes`, { statusCode: 413 });
        const intro = this.#intro;
        this.#intro = EMPTY;
        return new Uint8Array(Buffer.concat([intro, lengthPrefix(payload.length), payload]));
    }
    /** Adds received bytes to the frame buffer */
    feedFrames(data) {
        this.#buffer = this.#buffer.length ? Buffer.concat([this.#buffer, data]) : Buffer.from(data);
    }
    /** The next complete frame, decrypted once the handshake is over, or undefined */
    nextFrameRaw() {
        if (this.#buffer.length < FRAME_HEADER_LENGTH)
            return undefined;
        const size = this.#buffer.readUIntBE(0, FRAME_HEADER_LENGTH);
        if (this.#buffer.length < FRAME_HEADER_LENGTH + size)
            return undefined;
        const frame = this.#buffer.subarray(FRAME_HEADER_LENGTH, FRAME_HEADER_LENGTH + size);
        this.#buffer = this.#buffer.subarray(FRAME_HEADER_LENGTH + size);
        return this.#finished ? this.decrypt(frame) : new Uint8Array(frame);
    }
    /** Drops any buffered bytes */
    clearBuffer() {
        this.#buffer = EMPTY;
    }
    /** Kept for call sites written against the WASM class; nothing to release */
    free() { }
}
