// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Private synchronous boundary for the bundled Baileys Core runtime.
//
// The core's CommonJS distribution initializes its WASM synchronously when loaded.
// Requiring it here on first primitive use keeps the existing synchronous crypto,
// Noise, Signal and app-state APIs intact while avoiding WASM work during package import.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let core;
export let __wasmSimdActive;

const getCore = () => {
    if (!core) {
        // Do not catch/relabel loader failures: the core preserves the original filesystem,
        // module-resolution and WebAssembly causes and codes.
        core = require('../../vendor/baileys-core/dist/index.cjs');
        __wasmSimdActive = core.__wasmSimdActive;
    }
    return core;
};

const lazyFunction = (name) => (...args) => getCore()[name](...args);

const lazyClass = (name) => {
    const classOnly = class {};
    const target = function () {};
    return new Proxy(target, {
        construct(_target, args) {
            const ActualClass = getCore()[name];
            return Reflect.construct(ActualClass, args, ActualClass);
        },
        apply(_target, thisArg, args) {
            // Preserve native class-constructor semantics (classes cannot be called).
            return Reflect.apply(classOnly, thisArg, args);
        },
        get(_target, property) {
            const ActualClass = getCore()[name];
            return Reflect.get(ActualClass, property, ActualClass);
        }
    });
};

// Classes: resolve the real constructor only when a consumer constructs or inspects it.
export const AppStateBatch = lazyClass('AppStateBatch');
export const ExpandedAppStateKeys = lazyClass('ExpandedAppStateKeys');
export const GroupCipher = lazyClass('GroupCipher');
export const GroupSessionBuilder = lazyClass('GroupSessionBuilder');
export const InternalBinaryNode = lazyClass('InternalBinaryNode');
export const LTHashAntiTampering = lazyClass('LTHashAntiTampering');
export const LTHashState = lazyClass('LTHashState');
export const MessageSecretDecryptResult = lazyClass('MessageSecretDecryptResult');
export const NoiseSession = lazyClass('NoiseSession');
export const ProtocolAddress = lazyClass('ProtocolAddress');
export const SenderKeyDistributionMessage = lazyClass('SenderKeyDistributionMessage');
export const SenderKeyName = lazyClass('SenderKeyName');
export const SenderKeyRecord = lazyClass('SenderKeyRecord');
export const SessionRecord = lazyClass('SessionRecord');

// Functions: all operations remain synchronous or async exactly as exported by Baileys Core.
export const _serializeIdentityKeyPair = lazyFunction('_serializeIdentityKeyPair');
export const calculateAgreement = lazyFunction('calculateAgreement');
export const calculateSignature = lazyFunction('calculateSignature');
export const decodeNode = lazyFunction('decodeNode');
export const decryptAddon = lazyFunction('decryptAddon');
export const decryptAddonWithCandidates = lazyFunction('decryptAddonWithCandidates');
export const decryptBotMessage = lazyFunction('decryptBotMessage');
export const decryptBotMessageWithCandidates = lazyFunction('decryptBotMessageWithCandidates');
export const decryptPreKeyWithSnapshot = lazyFunction('decryptPreKeyWithSnapshot');
export const decryptWhisperWithSnapshot = lazyFunction('decryptWhisperWithSnapshot');
export const deriveAddonKey = lazyFunction('deriveAddonKey');
export const deriveBotMessageKey = lazyFunction('deriveBotMessageKey');
export const deriveBotMessageSecret = lazyFunction('deriveBotMessageSecret');
export const encodeNode = lazyFunction('encodeNode');
export const encryptAddon = lazyFunction('encryptAddon');
export const encryptBotMessage = lazyFunction('encryptBotMessage');
export const encryptWithSnapshot = lazyFunction('encryptWithSnapshot');
export const expandAppStateKeys = lazyFunction('expandAppStateKeys');
export const generateContentMac = lazyFunction('generateContentMac');
export const generateIdentityKeyPair = lazyFunction('generateIdentityKeyPair');
export const generateIndexMac = lazyFunction('generateIndexMac');
export const generateKeyPair = lazyFunction('generateKeyPair');
export const generatePatchMac = lazyFunction('generatePatchMac');
export const generatePreKey = lazyFunction('generatePreKey');
export const generateRegistrationId = lazyFunction('generateRegistrationId');
export const generateSignedPreKey = lazyFunction('generateSignedPreKey');
export const generateSnapshotMac = lazyFunction('generateSnapshotMac');
export const getEnabledFeatures = lazyFunction('getEnabledFeatures');
export const getPublicFromPrivateKey = lazyFunction('getPublicFromPrivateKey');
export const getWAConnHeader = lazyFunction('getWAConnHeader');
export const hasLogger = lazyFunction('hasLogger');
export const hkdf = lazyFunction('hkdf');
export const importLegacySessionRecordV1 = lazyFunction('importLegacySessionRecordV1');
export const initSync = lazyFunction('initSync');
export const logMessage = lazyFunction('logMessage');
export const md5 = lazyFunction('md5');
export const processAppStatePatch = lazyFunction('processAppStatePatch');
export const processAppStateSnapshot = lazyFunction('processAppStateSnapshot');
export const processBundleWithSnapshot = lazyFunction('processBundleWithSnapshot');
export const projectLegacySenderKeyRecordV1 = lazyFunction('projectLegacySenderKeyRecordV1');
export const projectLegacySessionRecordV1 = lazyFunction('projectLegacySessionRecordV1');
export const readSessionSkippedKeyLimit = lazyFunction('readSessionSkippedKeyLimit');
export const setLogger = lazyFunction('setLogger');
export const updateLogger = lazyFunction('updateLogger');
export const verifySignature = lazyFunction('verifySignature');
