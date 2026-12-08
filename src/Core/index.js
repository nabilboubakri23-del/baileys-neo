// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Baileys-Neo core: the one module through which the library reaches cryptography and protocol
// primitives. Everything marked "native" runs on node:crypto in this repository. Everything marked
// "pending" still comes from @whiskeysockets/baileys-core and moves here step by step (see
// docs/INDEPENDENCE.md). No other file may import @whiskeysockets/baileys-core.
// native
export { md5, hkdf } from './hash.js';
export { LTHashAntiTampering } from './lt-hash.js';
export { expandAppStateKeys, generateContentMac, generateIndexMac, generatePatchMac, generateSnapshotMac } from './app-state-macs.js';
// pending: Curve25519 and XEdDSA (step 3)
export { calculateAgreement, calculateSignature, generateKeyPair, verifySignature } from '@whiskeysockets/baileys-core';
// pending: Noise transport (step 4)
export { NoiseSession } from '@whiskeysockets/baileys-core';
// pending: app state patch and snapshot processing (step 5)
export { processAppStatePatch, processAppStateSnapshot } from '@whiskeysockets/baileys-core';
// pending: Signal sessions and the legacy session format (step 6)
export { hasLogger, importLegacySessionRecordV1, projectLegacySessionRecordV1, readSessionSkippedKeyLimit, SessionRecord, setLogger } from '@whiskeysockets/baileys-core';
