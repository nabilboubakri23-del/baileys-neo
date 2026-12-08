# Changelog

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

All notable changes to Baileys-Neo. Releases before 2.17.0 are described on the [Releases](https://github.com/nabilboubakri23-del/baileys-neo/releases) page.

## Unreleased

Independence from `@whiskeysockets/baileys-core`, steps 1 to 4 (see [docs/INDEPENDENCE.md](docs/INDEPENDENCE.md)). By NABIL (NEO). No payload sent to WhatsApp changed.

### Added
- `src/Core`: the one module through which the library reaches cryptography and protocol primitives. No other file imports `@whiskeysockets/baileys-core`; `test/core-native.test.mjs` enforces it.
- `test/core/vectors.json`: known-answer vectors recorded from `@whiskeysockets/baileys-core` 0.6.0, so the native code stays checked after the package is gone.

### Changed
- `md5`, `hkdf`, the LTHash, app state key expansion and the content, index, snapshot and patch MACs run on `node:crypto` in `src/Core`, byte for byte as before.
- Curve25519 key pairs and agreement run on `node:crypto` X25519, and XEdDSA signatures on `@noble/curves` (new dependency: MIT, audited, pure JavaScript). Signatures are interchangeable with the WASM core in both directions.
- The Noise transport (handshake state, frame encryption and framing) runs in `src/Core/noise.js` on `node:crypto`, frame for frame as the WASM core.
- Message-secret crypto (poll votes, reactions, comments, event responses, edits, bot replies) always runs on `node:crypto`. An unknown use case is a 400 error, as the WASM core refused it. `wasmMessageSecretCrypto` is now always `undefined` and deprecated.

## 2.18.0

Released by NABIL (NEO). Phase 2: API completeness. Every category of the feature inventory was reviewed: all 340 public APIs are documented, tested and have defined errors (57 were at the start). No payload sent to WhatsApp changed; protocol snapshots are unchanged.

### Attribution and CI (NABIL)
- Every file in `src/`, `test/`, `scripts/` and `WAProto/` opens with its attribution line: `Author: NABIL (NEO)` for Baileys-Neo code, `Maintained by NABIL (NEO) … Based on …` for ported code, `Modified by NABIL (NEO) …` for upstream files changed here, and `Maintained by NABIL (NEO) … Unchanged from upstream` for the rest. `test/repo-hygiene.test.mjs` requires it, so no file can be added without one.
- CI installs FFmpeg from a prebuilt binary instead of the apt mirror, whose timeout made the FFmpeg suite skip on Node 20, and sets `REQUIRE_FFMPEG` so a missing binary fails the job instead of skipping. Verified locally on Node 20.20 and 22.23 with FFmpeg 7.1.
- Workflows use `actions/checkout@v5` and `actions/setup-node@v5` (Node 24 runtime), removing the Node 20 deprecation warning.

### Added
- Feature inventory (`docs/FEATURES.md`): every public API by category with its documentation, test and live status. `test/feature-inventory.test.mjs` keeps it in step with the code and checks that every API is on its category's reference page and in its tests.
- API reference in [`docs/api/`](docs/api/README.md), one page per category, with parameters, return values and errors: [Connection](docs/api/connection.md), [Messaging](docs/api/messaging.md), [Groups and Communities](docs/api/groups.md), [Account and Chats](docs/api/account.md), [Channels](docs/api/channels.md), [Media](docs/api/media.md), [Authentication](docs/api/auth.md), [Database](docs/api/database.md), [Interactive Messages](docs/api/interactive.md), [Plugins](docs/api/plugins.md), [Monitoring](docs/api/monitoring.md), [Advanced](docs/api/advanced.md) and [Compatibility](docs/api/compatibility.md).
- A mock WhatsApp server for API tests (`test/helpers/mock-server.mjs`) and one suite per category: `test/<category>-api.test.mjs` (13 suites).
- `test/library-hardening.test.mjs` also refuses `TypeError`, `RangeError` and `SyntaxError` throws and Boom errors without a status code.

### Changed
- Errors. Every error now carries a status code that names the problem (see README, Errors):
  - Argument checks with 400 errors naming the method and the argument across every category: presence, receipts, calls, history, status mentions, groups and communities, privacy values, profile, block, labels, quick replies, channels, business, call links, USync, rich messages, builders, plugins, auth ciphers, migration and the SQLite session id.
  - `TypeError`, `RangeError` and `SyntaxError` throws became Boom 400 errors with the same messages (auth cipher, builders, flow router, native flow buttons, plugins, health monitor, media engine, compatibility layer, inspector, store).
  - An error the server returns keeps its code as the status (403, 404 …) instead of 500; GraphQL errors keep an HTTP-like code, otherwise 400; an answer without the expected data is 422. `error.data` still holds the raw code.
  - Status-less errors got their codes: 428 "Not authenticated", 404 missing app state keys and Signal keys, 422 malformed stanzas, patches and pairing signatures, 413 media over the size limit, 499 cancelled queries, 501 missing optional packages (FFmpeg, image library, `link-preview-js`).
- `requestPairingCode` accepts numbers with spaces, dashes, dots, brackets or a leading `+`, and refuses an invalid number or code (400) and an already paired auth state (409) before touching the credentials.
- Invite methods accept a whole `chat.whatsapp.com` link, and `newsletterMetadata('invite', …)` a whole channel link; `newsletterMetadata` reads `'id'` as `'jid'`.
- Privacy setters update the cached settings, so `readMessages` sees a change at once.
- `chatModify` and the methods built on it are async throughout: an unsupported modification rejects instead of throwing synchronously.
- `onWhatsApp`, `fetchStatus` and `fetchDisappearingDuration` always return an array.
- `generateForwardMessageContent` leaves out the original message secret; the forward gets its own when it is sent.
- A received event response in `messages.update` also carries the protobuf `EventResponse` fields (`eventResponseMessage`, `timestampMs`).
- Group and community participants share one parser: community members carry `phoneNumber`, `lid` and `username` like group members.
- `getAudioWaveform` falls back to FFmpeg when the optional `audio-decode` is not installed.
- `getUrlInfo` checks the address before loading `link-preview-js`; an empty text returns `undefined`.
- `extensionForMediaMessage` returns the extension without a dot for every type (location and product returned `'.jpeg'`).
- `useSqliteAuthState` adopts a legacy migrated row in one transaction.

### Fixed
- Messaging: `getAggregateResponsesInEventMessage` counted no responses; `getAggregateVotesInPollMessage` missed votes decoded as `Uint8Array` and could collide hashes through UTF-8; `generateWAMessageFromContent` threw for a quoted or expiring `conversation`; `generateForwardMessageContent` took the first key as the content type.
- Groups: community metadata, invite info, accept invite and listing threw or returned nothing for the `<group>` answer the server sends; `communityCreate` and `communityCreateGroup` lost the new group for a full-jid id; V4 invite accept threw without an expiration.
- Account: `star` starred only the first of several messages.
- Channels: `newsletterCreate` threw for a new channel without a picture; `newsletterAdminCount` returns a number.
- Media: voice notes had no waveform without `audio-decode`; `isWhatsAppMediaHost` and `extractUrlFromText` threw on a missing value; `extensionForMediaMessage` threw without a mimetype.
- Interactive: `sendCodeBlockV2` ignored its title; `sendLinkV2` quoted without `stanzaId`; `Carousel.send` sent an empty carousel.
- Advanced: `productUpdate` threw for an update without images; `productCreate` changed the object passed to it.
- Connection and monitoring: `fetchLatestBaileysVersion` depended on a fixed line of the upstream file; `fetchLatestWaWebVersion` reported a missing version as a plain object; `getCodeFromWSError` threw for a numeric error code.
- Compatibility: `getPlatformId` and `getCompanionWebClientType` threw for a missing browser.
- README: `newsletterMetadata` takes `'jid'`, not `'id'`; `newsletterSubscribers` returns `{ subscribers }`.

## 2.17.0

Phase 1 hardening. No new message features and no change to what is sent.

### Changed
- Every error the library throws is a Boom error with a status code that names the problem (see README, Errors). Messages are unchanged. `AuthDecryptError`, `AuthFileCorruptError` and `LTHashMismatchError` are now Boom errors (`isBoom`, status 422) and keep their classes, names and fields.
- Library code imports protocol buffers from `protococktail` only. `WAProto/` stays as a compatibility re-export.
- `package.json` has an `exports` map: the main entry, `WAProto`, `src/*` deep imports and `package.json`.

### Fixed
- Six catch blocks that discarded errors now log them: websocket close (two places), a failing plugin `onError` handler, the `node:sqlite` fallback, the session-file permission change, and a failed SQLite rollback.

### Added
- `useSqliteAuthState` accepts an optional `logger`.
- `test/library-hardening.test.mjs` keeps these guarantees: Boom errors only, no empty catch blocks, one protobuf source, working entry points.

### Removed
- Three empty `import {}` statements.
