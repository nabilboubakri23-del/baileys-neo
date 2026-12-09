# Core independence inventory

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

## Scope and method

This document is an inventory and decision plan only. It does not delete files, remove imports, rewrite implementation code, narrow exports, or change public APIs.

The inventory covers tracked JavaScript, TypeScript, declaration, test, example and library paths in the v2.20.0 release tree. The repository has `src/`, `WAProto/`, `docs/`, `scripts/` and `test/` directories. It has no `lib/` directory and no `src/Core/` directory.

There are 10 runtime import sites for `@whiskeysockets/baileys-core`. Two additional declaration sites re-export or type-reference the same dependency. The package also has two non-import text mentions: a deprecation warning in `src/Signal/Group/legacy-crypto.js` and a compiler note in `test/types/env.d.ts`. Those mentions are recorded below but are not dependency imports.

## Core dependency map

Counts below are references after the import declaration in the named file. Re-exports are counted as public type/runtime forwarding sites rather than local calls.

| Import from `@whiskeysockets/baileys-core` | Used in and line | Count | Feature | Critical? | Decision |
| --- | --- | ---: | --- | --- | --- |
| `hasLogger`, `importLegacySessionRecordV1`, `projectLegacySessionRecordV1`, `readSessionSkippedKeyLimit`, `SessionRecord`, `setLogger` | `src/Signal/libsignal.js:3`; calls at lines 48, 50, 61, 194, 376 | 1 each | Signal session storage, legacy migration and logger bridge | Yes | **B — Move in v3; Large** |
| `processAppStatePatch`, `processAppStateSnapshot` | `src/Utils/app-state.js:3`; calls at lines 82 and 95 | 1 each | App-state snapshot and patch verification | Yes | **B — Move in v3; Large** |
| `expandAppStateKeys`, `generateContentMac`, `generateIndexMac`, `generatePatchMac as generateCorePatchMac`, `generateSnapshotMac as generateCoreSnapshotMac` | `src/Utils/chat-utils.js:3`; calls at lines 29, 148, 149, 156 and 158 | 1 each | App-state key expansion and MAC construction | Yes | **B — Move in v3; Medium** |
| `NoiseSession` | `src/Utils/noise-handler.js:3`; constructor call at line 85 | 1 | Noise handshake and transport encryption | Yes | **B — Move in v3; Large** |
| `calculateAgreement`, `calculateSignature`, `generateKeyPair`, `verifySignature` | `src/Utils/crypto.js:2`; calls at lines 12, 20, 23 and 28 | 1, 1, 3, 2 respectively | Signal Curve25519 agreement, signing and verification | Yes | **B — Move in v3; Large** |
| `md5`, `hkdf` | `src/Utils/crypto.js:5` | Re-exported; no local call | Compatibility crypto exports | No | **A — Keep** |
| `md5`, `hkdf` | `src/Utils/crypto.d.ts:3` | Declaration re-export | Compatibility type surface for crypto exports | No | **A — Keep** |
| `LTHashAntiTampering` | `src/Utils/lt-hash.js:2`; instantiation at line 8 | 1 | App-state LTHash integrity calculation | Yes | **B — Move in v3; Medium** |
| `LTHashAntiTampering` | `src/Utils/lt-hash.d.ts:2` | Declaration type reference | App-state LTHash type surface | Yes | **B — Move in v3; Medium** |
| Namespace `bridge` | `src/Utils/message-secret-crypto.js:3`; assigned at line 112 and inspected at lines 119–126 | 3 namespace references after import | Optional Rust/WASM message-secret and bot-message crypto | Yes | **B — Move in v3; Medium** |

### Non-import mentions

| File and line | Mention | Decision |
| --- | --- | --- |
| `src/Signal/Group/legacy-crypto.js:17` | Deprecation warning says group encryption now runs in `baileys-core` | Documentation text only; no import and no action in Step 4 |
| `test/types/env.d.ts:6` | Type-test comment documents an undeclared global from `baileys-core` | Test comment only; no import and no action in Step 4 |
| `src/Utils/message-secret-crypto.d.ts:6` | Documentation says the optional Rust implementation comes from `baileys-core` | Declaration comment only; no import and no action in Step 4 |

## Our core inventory

`src/Core/` does not exist in the v2.20.0 repository tree. Therefore there are no files to classify as copies, wrappers or original implementations, and there are no `src/Core/` files that import `@whiskeysockets/baileys-core`.

| File in `src/Core` | What it does | Original / Copy / Wrapper | Still imports `baileys-core`? |
| --- | --- | --- | --- |
| *(none; directory absent)* | No local Core implementation exists in this release line | Not applicable | Not applicable |

The current project-owned implementations are distributed across `src/Signal/`, `src/Utils/` and the socket layers. They are not a `src/Core/` inventory and are not moved or reorganized in Step 4.

## Classification totals

| Category | Meaning | Count | Items |
| --- | --- | ---: | --- |
| **A — Keep** | Stable compatibility primitives with no current v3 independence priority | 2 declaration/runtime re-export sites | `md5`, `hkdf` in `crypto.js` and `crypto.d.ts` |
| **B — Move in v3** | Critical protocol or cryptographic implementation still supplied by `baileys-core` | 10 import/type sites | Signal sessions, Noise, Curve crypto, app-state processing and MACs, LTHash, optional message-secret bridge |
| **C — Already ours** | Already implemented in `src/Core/`; use the local implementation instead | 0 | No `src/Core/` directory exists |
| **D — Remove** | Dead dependency import with no runtime or declaration use | 0 | Every import site has a live use or deliberate re-export |

The total is 12 import or declaration sites: 10 runtime imports and 2 declaration sites. The two non-import text mentions are excluded from the total.

## Risk analysis

### If `baileys-core` makes a breaking change

Signal session serialization is the first high-risk area because `src/Signal/libsignal.js` depends on native record construction, legacy record migration, skipped-key limits and logger integration. A changed serialized shape can make stored sessions unreadable or prevent message decryption.

Noise is the next high-risk area. `NoiseSession` owns the handshake state machine and transport frame protection. Constructor, frame, authentication or WASM behavior changes can stop every connection before the socket reaches the message layer.

App-state synchronization is also exposed. Snapshot and patch processing, key expansion, MAC generation and LTHash must agree byte-for-byte with WhatsApp Web. A mismatch causes sync failures or forces snapshot recovery.

Curve cryptography is a protocol boundary. Changes to key encoding, agreement, signing or verification can break pairing, pre-key sessions, identity verification and message encryption.

The optional message-secret bridge has a controlled Node fallback, so its immediate availability risk is lower. Its native path still affects performance and compatibility for addon and bot-message encryption.

### If `baileys-core` is abandoned

The library can continue using the category A compatibility primitives while category B remains available at the pinned dependency range. It cannot become independent by retaining only category A: Signal, Noise, app-state integrity, LTHash and message-secret bridge behavior would still require replacement implementations. The v3 move plan below is therefore required for true core independence.

### Top five dependencies to move in v3

1. **Signal session record and legacy migration APIs** — highest data-loss and decryption risk; large effort because serialized compatibility and stored sessions must be preserved.
2. **NoiseSession** — connection-critical state machine; large effort because handshake vectors and transport framing need protocol-level parity.
3. **Curve crypto primitives** — security-critical key agreement and signatures; large effort because native implementation, encoding and negative verification cases need independent validation.
4. **App-state processing, key expansion and MACs** — synchronization-critical; large effort when combined with snapshot and patch fixtures.
5. **LTHashAntiTampering and message-secret bridge** — integrity and addon-crypto boundary; medium effort, with known-answer vectors and the existing Node fallback reducing migration risk.

## v3 move plan

| Phase | Work | Estimate | Exit proof |
| --- | --- | --- | --- |
| 1 | Create a dedicated project-owned core boundary under `src/Core/` without changing public exports. Add adapters around the current dependency so tests can compare both implementations. | Medium | Existing 42-suite run remains green; adapter tests cover every current call site. |
| 2 | Move Curve primitives and Signal session serialization. Preserve legacy session import/export and stored-record compatibility. | Large | Known-answer crypto vectors, session round trips, legacy migration fixtures and negative signature tests pass. |
| 3 | Move Noise handshake and transport framing. | Large | Handshake, certificate, frame and reconnect tests pass against protocol fixtures. |
| 4 | Move app-state key expansion, MACs, snapshot/patch processing and LTHash. | Large | Snapshot, patch, external patch, recovery and LTHash vectors match the current implementation. |
| 5 | Move message-secret native functionality or make the Node implementation the v3 default. | Medium | Addon and bot-message known-answer vectors match both current bridge paths and the documented fallback. |
| 6 | Reclassify each dependency after parity, then narrow v3 exports only with a migration guide. | Medium | No unclassified import remains; package, consumer and full protocol checks pass. |

## Safe packaging decisions in Step 4

### sharp

The optional `sharp` peer range is changed from `>=0.33.0` to `^0.33.0`. This keeps the supported 0.33 minor line and prevents an unreviewed future major from entering a v2 installation.

### Node.js

v2.20 supports Node.js 20 and Node.js 22. Node.js 20 is deprecated for this release policy because it reached upstream end of life in April 2026, but it remains supported for v2 compatibility. The package engine remains `>=20.0.0`, `src/runtime-check` remains at `MIN_NODE_MAJOR = 20`, and CI validates exactly Node 20 and Node 22. v3 will require Node.js 22 or newer.

### WAProto

`WAProto/` remains in the package and in the exports map. It is a compatibility re-export of the protocol buffers for code written against upstream Baileys. The library runtime imports `protococktail` directly, but removing the `baileys-neo/WAProto` entry would break existing v2 consumers. Removal is deferred to v3 with a migration guide.

## Step 4 boundaries

No file is deleted. No `@whiskeysockets/baileys-core` import is removed. No `src/Core/` implementation is created. The `./src/*` export remains unchanged. Message builders, `Builders`, and `messageCompat` are untouched.
