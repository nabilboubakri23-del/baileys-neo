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
| Curve25519 | `Utils/crypto.js` (`Curve`, `signedKeyPair`) | `generateKeyPair`, `calculateAgreement`, `calculateSignature`, `verifySignature` | 3 |
| Noise transport | `Utils/noise-handler.js` | `NoiseSession` (Noise XX handshake, certificate check, frame encryption) | 4 |
| App state sync | `Utils/app-state.js` | `processAppStatePatch`, `processAppStateSnapshot` (decrypt, verify MACs, reconcile LTHash) | 5 |
| Signal protocol | `Signal/libsignal.js` and the `libsignal` 7 package, which itself depends on the core | `SessionRecord`, legacy session import and projection, logger; 1:1 sessions, pre-key bundles, sender keys | 6 |
| Package removal | `package.json`, `Signal/Group/legacy-crypto.js` | `@whiskeysockets/baileys-core` and `libsignal` dependencies | 7 |

## Steps

1. **Core seam** (done). `src/Core/index.js` re-exports what the library needs; every import goes through it.
2. **Hashes, MACs, LTHash, message secrets** (done). Native on `node:crypto`, checked against recorded vectors.
3. **Curve25519 and XEdDSA.** Key pairs and agreement on `node:crypto` X25519; signatures with XEdDSA as Signal specifies it. Vectors: signatures made by the package verify with the native code and the reverse, agreement outputs equal.
4. **Noise transport.** `Noise_XX_25519_AESGCM_SHA256` with WhatsApp's prologue, server certificate chain check and frame counter. Verified against a recorded handshake and by connecting to WhatsApp.
5. **App state sync.** Snapshot and patch processing in JavaScript: decrypt each mutation, verify index and value MACs, rebuild the LTHash, verify the snapshot and patch MACs. Verified on recorded patches and by a live resync.
6. **Signal protocol.** 1:1 sessions (X3DH, Double Ratchet), pre-key bundles and group sender keys in `src/Signal`, reading the session records the package stored (current and legacy formats) so existing sessions keep decrypting. The largest step; it gets its own audit page before code.
7. **Removal.** Drop `@whiskeysockets/baileys-core` and `libsignal`, remove the deprecated `Signal/Group` shim, update NOTICE.md, COMPATIBILITY.md and the README; live check; release.

## Status

| Step | State | Pull request |
| --- | --- | --- |
| 1 Core seam | Done | this branch |
| 2 Hashes, MACs, LTHash, message secrets | Done | this branch |
| 3 Curve25519 and XEdDSA | Next | |
| 4 Noise transport | Planned | |
| 5 App state sync | Planned | |
| 6 Signal protocol | Planned | |
| 7 Removal | Planned | |
