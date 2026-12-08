# Independence from @whiskeysockets/baileys-core

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Baileys-Neo runs its cryptography and protocol primitives in its own code. This page records what still came from `@whiskeysockets/baileys-core` (a Rust/WASM package of 2.7 MB, MIT) on 2026-12-08, the order in which it moves into `src/Core`, and how each step is proven safe.

## Rules

- `src/Core` is the only module that may import `@whiskeysockets/baileys-core` (`test/core-native.test.mjs` fails otherwise). Every other file imports `../Core/index.js`.
- A primitive moves only with known-answer vectors recorded from the package (`test/core/vectors.json`) and, while the package is installed, a random-input comparison with it.
- No payload sent to WhatsApp changes: protocol snapshots stay identical.
- Stored auth state keeps working: anything a user already saved (sessions, app state keys) is read without a migration step by the user.
- Behaviour visible on a phone (connection, sending, receiving, app state sync) is confirmed with the live check before release.
- Cryptography uses `node:crypto` first. Where Node has no primitive (XEdDSA signatures), an audited, dependency-free library is preferred over hand-written curve arithmetic.

## What came from the package

| Area | Used in | Symbols | Step |
| --- | --- | --- | --- |
| Hashing and key derivation | `Utils/crypto.js` (re-exported), media, pairing, reporting, store | `md5`, `hkdf` | 2, done |
| App state integrity | `Utils/lt-hash.js`, `Utils/chat-utils.js` | `LTHashAntiTampering`, `expandAppStateKeys`, `generateContentMac`, `generateIndexMac`, `generateSnapshotMac`, `generatePatchMac` | 2, done |
| Message-secret crypto | `Utils/message-secret-crypto.js` | `deriveAddonKey`, `encryptAddon`, `decryptAddonWithCandidates`, bot message functions | 2, done (the node:crypto path already existed) |
| Curve25519 | `Utils/crypto.js` (`Curve`, `signedKeyPair`) | `generateKeyPair`, `calculateAgreement`, `calculateSignature`, `verifySignature` | 3, done |
| Noise transport | `Utils/noise-handler.js` | `NoiseSession` (Noise XX handshake, certificate check, frame encryption) | 4, done |
| App state sync | `Utils/app-state.js` | `processAppStatePatch`, `processAppStateSnapshot` (decrypt, verify MACs, reconcile LTHash) | 5, done |
| Signal protocol | `Signal/libsignal.js` and the `libsignal` 7 package, which itself depends on the core | `SessionRecord`, legacy session import and projection, logger; 1:1 sessions, pre-key bundles, sender keys | 6 |
| Package removal | `package.json`, `Signal/Group/legacy-crypto.js` | `@whiskeysockets/baileys-core` and `libsignal` dependencies | 7 |

## Steps

1. **Core seam** (done). `src/Core/index.js` re-exports what the library needs; every import goes through it.
2. **Hashes, MACs, LTHash, message secrets** (done). Native on `node:crypto`, checked against recorded vectors.
3. **Curve25519 and XEdDSA** (done). Key pairs and agreement on `node:crypto` X25519; XEdDSA signatures in the Signal form (the Edwards sign bit in the last byte) on `@noble/curves` 1.x point arithmetic (MIT, audited, no WASM). Vectors: agreement outputs equal, signatures made by the package verify with the native code and the reverse, tampered signatures are refused by both.
4. **Noise transport** (done). `src/Core/noise.js` keeps the `Noise_XX_25519_AESGCM_SHA256` symmetric state, counters and 3-byte frames, with the intro header and routing info on the first frame; the Diffie-Hellman steps and the certificate chain check were already in `Utils/noise-handler.js`. Verified in lockstep with the package and against recorded transcripts; a live connection confirms it before release.
5. **App state sync** (done). `src/Core/app-state-sync.js` ports the rules of wacore-appstate at the revision the package was built from (oxidezap/whatsapp-rust `f326af6`, MIT): last record per index in snapshots, the LTHash rule for patches (a REMOVE resolves against stored MACs, a SET against an earlier SET in the same patch, a SET whose index is also removed in the patch subtracts nothing), the version check, the order of checks and the same error names and messages. `src/Core/protobuf-strict.js` reads decrypted actions as the core's codec did (strict wire, its schema in the generated `src/Core/sync-action-schema.js`, unknown fields and closed-enum strays dropped, repeated singular messages merged) before protococktail decodes them. Verified against recorded core outcomes and, offline, by tens of thousands of random and corrupted snapshots and patches with no difference; a live resync confirms it before release.
6. **Signal protocol.** 1:1 sessions (X3DH, Double Ratchet), pre-key bundles and group sender keys in `src/Signal`, reading the session records the package stored (current and legacy formats) so existing sessions keep decrypting. The largest step; it gets its own audit page before code.
7. **Removal.** Drop `@whiskeysockets/baileys-core` and `libsignal`, remove the deprecated `Signal/Group` shim, update NOTICE.md, COMPATIBILITY.md and the README; live check; release.

## Status

| Step | State | Pull request |
| --- | --- | --- |
| 1 Core seam | Done | this branch |
| 2 Hashes, MACs, LTHash, message secrets | Done | this branch |
| 3 Curve25519 and XEdDSA | Done | this branch |
| 4 Noise transport | Done | this branch |
| 5 App state sync | Done | this branch |
| 6 Signal protocol | Next | |
| 7 Removal | Planned | |
