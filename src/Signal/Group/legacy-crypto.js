// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
/**
 * The #vendor/libsignal-node 6.x primitives the deprecated `Signal/Group` modules were
 * written against, kept with their Buffer-returning shapes and implemented on
 * `#vendor/libsignal/crypto` and `#vendor/libsignal/curve` (#vendor/libsignal 7).
 */
import { Rift } from '../../Rift/index.js';
import { aesCbcDecrypt, aesCbcEncrypt, deriveSecrets as deriveSecretChunks, hmacSha256 } from '#vendor/libsignal/crypto';
import { calculateSignature as sign, generateKeyPair as generateCurveKeyPair, verifySignature as verify } from '#vendor/libsignal/curve';
const toBuffer = (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
let warned = false;
/** Emitted once per process, the first time any `Signal/Group` module is loaded. */
export const warnDeprecatedGroupModules = () => {
    if (warned)
        return;
    warned = true;
    process.emitWarning("baileys/lib/Signal/Group is deprecated and will be removed in the next major. Group encryption now runs in the internal protocol runtime; use the socket's signalRepository (encryptGroupMessage, decryptGroupMessage, processSenderKeyDistributionMessage) instead.", { type: 'DeprecationWarning', code: 'BAILEYS_SIGNAL_GROUP' });
};
warnDeprecatedGroupModules();
/** AES-256-CBC, as #vendor/libsignal's `crypto.encrypt(key, data, iv)`. */
export function encrypt(key, data, iv) {
    return toBuffer(aesCbcEncrypt(key, data, iv));
}
/** AES-256-CBC, as #vendor/libsignal's `crypto.decrypt(key, data, iv)`. */
export function decrypt(key, data, iv) {
    return toBuffer(aesCbcDecrypt(key, data, iv));
}
/** HMAC-SHA256, as #vendor/libsignal's `crypto.calculateMAC(key, data)`. */
export function calculateMAC(key, data) {
    return toBuffer(hmacSha256(key, data));
}
/** HKDF-SHA256 split into 32-byte chunks, as #vendor/libsignal's `crypto.deriveSecrets`. */
export function deriveSecrets(input, salt, info, chunks = 3) {
    if (chunks < 1 || chunks > 3)
        throw new Rift('INVALID_ARGUMENT', 'chunks must be between 1 and 3', { operation: 'deriveSecrets', field: 'chunks' });
    return deriveSecretChunks(input, salt, info, chunks).map(toBuffer);
}
/** As #vendor/libsignal's `curve.generateKeyPair()`: `pubKey` carries the 0x05 type byte. */
export function generateKeyPair() {
    const pair = generateCurveKeyPair();
    return { pubKey: toBuffer(pair.public), privKey: toBuffer(pair.private) };
}
export function calculateSignature(privKey, message) {
    return toBuffer(sign(privKey, message));
}
/** True for a valid signature, as #vendor/libsignal's `curve.verifySignature`. */
export function verifySignature(pubKey, message, signature) {
    return verify(pubKey, message, signature);
}
