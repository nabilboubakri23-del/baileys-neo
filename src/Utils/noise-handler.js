// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
import { getBaileysCore } from './crypto-wasm.js';
import { Mutex } from '#vendor/async-mutex';
import { proto } from '#vendor/protococktail';
import { WA_CERT_DETAILS } from '../Defaults/index.js';
import { decodeBinaryNode } from '../WABinary/index.js';
import { Curve } from './crypto.js';
const IV_LENGTH = 12;
/** Retained for consumers of the existing test helper export. */
export const __testOnly_ivForCounter = (counter) => {
    const iv = new Uint8Array(IV_LENGTH);
    new DataView(iv.buffer).setUint32(8, counter);
    return iv;
};
const invalidCertificate = (message) => new Rift('HANDSHAKE_FAILED', message, { operation: 'processHandshake', field: 'certificate' });
const parseNoiseCertificate = (cert, name) => {
    if (!cert?.details?.length || !cert?.signature?.length) {
        throw invalidCertificate(`invalid noise ${name} certificate`);
    }
    let details;
    try {
        details = proto.CertChain.NoiseCertificate.Details.decode(cert.details);
    }
    catch {
        throw invalidCertificate(`invalid noise ${name} certificate details`);
    }
    const { serial, issuerSerial, key } = details;
    if (serial === null || serial === undefined) {
        throw invalidCertificate(`noise ${name} certificate is missing its serial`);
    }
    if (issuerSerial === null || issuerSerial === undefined) {
        throw invalidCertificate(`noise ${name} certificate is missing its issuer serial`);
    }
    if (!key?.length) {
        throw invalidCertificate(`noise ${name} certificate is missing its key`);
    }
    return { serial, issuerSerial, key, details: cert.details, signature: cert.signature };
};
/**
 * Verifies the certificate chain the server sends in its Noise hello, the same way
 * WhatsApp Web does (WAVerifyChainCertificateWA6):
 * - the intermediate is issued (issuer serial) and signed by the pinned WhatsApp root,
 * - the leaf is issued (issuer serial) and signed by the intermediate,
 * - the leaf key is the server static key from this handshake.
 * Without the last check a valid chain could be replayed next to any other static key.
 * Throws a 400 Rift when any check fails.
 */
export const verifyNoiseCertificateChain = (certChain, serverStaticKey, root = { publicKey: WA_CERT_DETAILS.PUBLIC_KEY, serial: WA_CERT_DETAILS.SERIAL }) => {
    let decoded;
    try {
        decoded = proto.CertChain.decode(certChain);
    }
    catch {
        throw invalidCertificate('invalid noise certificate chain');
    }
    const intermediate = parseNoiseCertificate(decoded.intermediate, 'intermediate');
    if (intermediate.issuerSerial !== (root.serial ?? 0)) {
        throw invalidCertificate('noise intermediate certificate was not issued by the root');
    }
    if (!Curve.verify(Buffer.from(root.publicKey), intermediate.details, intermediate.signature)) {
        throw invalidCertificate('noise intermediate certificate signature invalid');
    }
    const leaf = parseNoiseCertificate(decoded.leaf, 'leaf');
    if (leaf.issuerSerial !== intermediate.serial) {
        throw invalidCertificate('noise leaf certificate was not issued by the intermediate');
    }
    if (!Curve.verify(intermediate.key, leaf.details, leaf.signature)) {
        throw invalidCertificate('noise certificate signature invalid');
    }
    if (!Buffer.from(leaf.key).equals(Buffer.from(serverStaticKey))) {
        throw invalidCertificate('noise leaf certificate key does not match the server static key');
    }
};
const runNoise = (operation) => {
    try {
        return operation();
    }
    catch (error) {
        throw error instanceof Error ? error : new Rift('DECRYPTION_FAILED', String(error), { operation: 'receive:frame' });
    }
};
export const makeNoiseHandler = ({ keyPair: { private: privateKey, public: publicKey }, NOISE_HEADER, logger, routingInfo, certificateRoot }) => {
    logger = logger.child({ class: 'ns' });
    const session = runNoise(() => new (getBaileysCore('makeNoiseHandler').NoiseSession)(publicKey, NOISE_HEADER, routingInfo));
    const decodeFrameMutex = new Mutex();
    let waitingForClientFinish = false;
    let pendingOnFrame;
    const authenticate = (data) => session.authenticate(data);
    const encrypt = (data) => runNoise(() => session.encrypt(data));
    const decrypt = (data) => runNoise(() => session.decrypt(data));
    const mixIntoKey = (data) => runNoise(() => session.mixIntoKey(data));
    const drainFrames = async (onFrame) => {
        let rawFrame = runNoise(() => session.nextFrameRaw());
        while (rawFrame) {
            const frame = session.isFinished ? await decodeBinaryNode(Buffer.from(rawFrame)) : rawFrame;
            if (logger.level === 'trace') {
                logger.trace({ msg: frame instanceof Uint8Array ? undefined : frame.attrs.id }, 'recv frame');
            }
            onFrame(frame);
            rawFrame = runNoise(() => session.nextFrameRaw());
        }
    };
    return {
        encrypt,
        decrypt,
        authenticate,
        mixIntoKey,
        finishInit: () => decodeFrameMutex.runExclusive(async () => {
            runNoise(() => session.finishInit());
            waitingForClientFinish = false;
            logger.trace('Noise handler transitioned to Transport state');
            const onFrame = pendingOnFrame;
            pendingOnFrame = undefined;
            if (onFrame)
                await drainFrames(onFrame);
        }),
        processHandshake: ({ serverHello }, noiseKey) => {
            if (!serverHello?.ephemeral?.length || !serverHello.static?.length || !serverHello.payload?.length) {
                throw new Rift('HANDSHAKE_FAILED', 'invalid noise server hello', { operation: 'processHandshake' });
            }
            authenticate(serverHello.ephemeral);
            mixIntoKey(Curve.sharedKey(privateKey, serverHello.ephemeral));
            const serverStaticKey = decrypt(serverHello.static);
            mixIntoKey(Curve.sharedKey(privateKey, serverStaticKey));
            const certificate = decrypt(serverHello.payload);
            verifyNoiseCertificateChain(certificate, serverStaticKey, certificateRoot);
            const encryptedKey = encrypt(noiseKey.public);
            mixIntoKey(Curve.sharedKey(noiseKey.private, serverHello.ephemeral));
            // The server can send transport data before the client-finish send callback runs.
            waitingForClientFinish = true;
            return encryptedKey;
        },
        encodeFrame: (data) => runNoise(() => Buffer.from(session.encodeFrameRaw(data))),
        /**
         * @param onFrame - Callback with the signature `(frame: Uint8Array | BinaryNode) => void`.
         * It receives raw bytes during the handshake and a decoded {@link BinaryNode} in transport mode.
         */
        decodeFrame: (data, onFrame) => decodeFrameMutex.runExclusive(async () => {
            runNoise(() => session.feedFrames(data));
            if (waitingForClientFinish) {
                pendingOnFrame = onFrame;
                return;
            }
            await drainFrames(onFrame);
        })
    };
};
