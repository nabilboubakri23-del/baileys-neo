# Upstream Baileys 7.2.0 and 7.2.1: gap list

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Prepared on 2026-12-13 against `main` at 3.7.2 (`c5ef775`). Upstream: WhiskeySockets/Baileys
[v7.2.0](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.2.0) (2026-12-09) and
[v7.2.1](https://github.com/WhiskeySockets/Baileys/releases/tag/v7.2.1) (2026-12-11), read from the
release notes (`docs/release-notes/v7-2-0.mdx`, `v7-2-1.mdx` upstream) and the merge diffs of every
pull request in `v7.1.1..v7.2.1`. Each change was checked against `src/`.

Status: **ported** (in this branch), **have** (Baileys-Neo already does it, often in its own way),
**partial**, **missing**, **n/a** (does not apply to Baileys-Neo). Priority: P1 wire or delivery
bugs, P2 visible behaviour, P3 nice to have.

## LID and sessions

| Upstream | Change | Status | Files | Priority |
| --- | --- | --- | --- | --- |
| #3025 | Retries from own LID devices name the chat as `recipient`; own devices matched by LID or PN, never digits alone | ported | `Socket/messages-send.js` | P1 |
| #3067 | Device lookups force a session refresh only for newly mapped LIDs (was: every contact's primary on almost every send) | ported | `Socket/messages-send.js`, `Signal/lid-mapping.js` (`useUSync: false`, from #2904) | P1 |
| #3089 | Refused pre-keys for one device no longer fail the whole send | ported | `Socket/messages-send.js`, `Utils/signal.js` | P1 |
| #3091 | 1:1 quote with a device suffix or LID/PN alias no longer marked as another chat | ported | `Utils/messages.js` | P2 |
| #3092 | `groupParticipantsUpdate` returns `phoneNumber` next to the LID | ported | `Socket/groups.js` | P2 |
| #3066 | `USyncBotProfileProtocol` reads its own `<bot>`; a bot without a profile no longer fails the query | ported | `WAUSync/Protocols/UsyncBotProfileProtocol.js` | P2 |

## Retries and 479

| Upstream | Change | Status | Files | Priority |
| --- | --- | --- | --- | --- |
| #3082 | A retry resend was encrypted twice for the requester; the server answered 479. Now one `<enc>`, session ensured first | ported | `Socket/messages-send.js` | P1 |
| #3084 | Retry receipt charged twice against `maxMsgRetryCount`; batched receipts checked per id | ported | `Socket/messages-recv.js` | P1 |
| #3027 | `decrypt-fail="hide"` on every add-on (edits, poll votes, encrypted reactions...), kept on retry resends | partial: pins, reactions and keep-in-chat only | `Socket/messages-send.js` | P2 |
| #3028 | A decrypt-failure (CIPHERTEXT) stub is not marked processed, so the resent copy under the same id is processed | missing | `Utils/process-message.js` | P1 |

## Other fixes

| Upstream | Change | Status | Files | Priority |
| --- | --- | --- | --- | --- |
| #3011 | `encrypt` notification without `<count>` no longer throws | missing (`countChild.attrs` throws) | `Socket/messages-recv.js` | P2 |
| #3012 | Pre-key refill like WA Web: 812 per refill, unuploaded keys reused | missing (refill of 5 below 5) | `Socket/messages-recv.js`, `Socket/socket.js` | P2 |
| #3013 | Stream errors map like WA Web (no code: 408, not 500 `badSession`; other `<conflict>` and 516: 401) | missing | `Utils/generics.js` | P1 |
| #3014 | Offline catch-up asks for further batches of 100 until it ends | missing (one batch) | `Socket/socket.js`, `Defaults` | P1 |
| #3015 | Removed member tags emit `group.member-tag.update` with `label: ''` | missing | `Utils/process-message.js` | P3 |
| #3016 | `requestPairingCode` waits for the server and throws on refusal | have | `Socket/socket.js` | - |
| #3017 | One shared `AsyncLocalStorage` for every key store (memory on Node 20/22) | missing (one per store) | `Utils/auth-utils.js` | P2 |
| #3018 | App state record that decrypts but does not decode is skipped | missing | `Utils/chat-utils.js` | P2 |
| #3019 | `server_sync` acked at once; every listed collection resynced | missing (first collection only) | `Socket/messages-recv.js` | P2 |
| #3020 | `companion_reg_refresh`: rotate the adv secret and re-render the QR | missing | `Socket/messages-recv.js`, `Socket/socket.js` | P2 |
| #3021 | Picture `contacts.update` names the contact or group that changed; no false `imgUrl: 'removed'` | missing | `Socket/messages-recv.js` | P3 |
| #3022 | Reupload on 404/410 | have (status read from `status`/`statusCode`); JSON-loaded key half not verified | `Utils/messages.js` | P3 |
| #3023 | Receipts in 1:1 no longer overwrite `messageTimestamp` | missing | `Socket/messages-recv.js` | P2 |
| #3024 | Upload stall timeout (60 s inactivity, `mediaUploadTimeoutMs`) | partial: option exists, no idle default | `Utils/messages-media.js` | P3 |
| #3026 | View once sends carry `<meta view_once="true"/>` | missing | `Socket/messages-send.js` | P2 |
| #3029, #3069 | Channel media: thumbnail, dimensions, duration, waveform; server thumbnail kept | have | `Utils/messages.js`, `Utils/messages-media.js` | - |
| #3064 | Sound stickers unwrap from `audioStickerMessage` | have | `Utils/sound-sticker.js`, `Utils/message-inspector.js` | - |
| #3065 | `communityMetadata` / `communityFetchAllParticipating` read `<group>` nodes | have | `Socket/communities.js` | - |
| #3068 | `pollCreationMessageV6` counted, stored, sent as `type="poll"` | missing | `Socket/messages-send.js`, `Utils/messages.js` | P2 |
| #3070 | Group notification stubs keep the author's push name (`notify`) | missing | `Socket/messages-recv.js` | P3 |
| #3071 | `offline_preview` log keeps its counts | have (logs the whole node) | `Socket/socket.js` | - |
| #3081 | `getCatalog` / `getCollections` through MEX (old `w:biz:catalog` times out with 408) | missing | `Socket/business.js` | P1 |
| #3083 | Video `seconds`/`width`/`height` read from the MP4; portrait rotation | missing | `Utils/messages-media.js` | P2 |
| #3085 | Animated WebP stickers flagged `isAnimated` from the file | missing (explicit flag only) | `Utils/messages.js` | P3 |
| #3086 | Waveform with `audio-decode` 3.x and 4.x | partial: not verified with 3.x/4.x | `Utils/messages-media.js` | P3 |
| #3087 | `newsletterCreate` returns the channel when it has no picture | have | `Socket/newsletter.js` | - |
| #3088 | A `creds.update` without a push name no longer sends presence (`markOnlineOnConnect: false`) | missing | `Socket/socket.js` | P1 |
| #3090 | `<enc mediatype>` picked from the unwrapped message (view once, ephemeral, document with caption) | missing | `Socket/messages-send.js` | P1 |
| #3095 | `music-metadata` dropped; audio duration read from the file header | missing (still an optional dependency) | `Utils/messages-media.js` | P3 |

## Features

| Upstream | Change | Status | Files | Priority |
| --- | --- | --- | --- | --- |
| #2904 | `<status>` stanzas decrypted to `messages.upsert` with `statusKind`; status-scoped Signal sessions | partial: `<status>` is processed, no status sessions or `statusKind` | `Socket/messages-recv.js`, `Signal/libsignal.js` | P2 |
| #3030 | Message secrets stored in the key store (`message-secret`); configurable `recentMessageCache` | partial: secrets come from `getMessage` only | `Utils/process-message.js`, `Utils/message-retry-manager.js` | P2 |
| #3031 | Buttons, lists, templates, interactive and `<biz>` node; `getInteractiveResponse` | have (Rich, interactive builders, `Utils/interactive-biz.js`); upstream helper names not exported | `Rich/`, `Socket/message-builders.js` | P3 |
| #3032 | Group statuses; status mentions (`statusMentions`, `getStatusMention`) | have for group statuses (`Socket/group-status.js`); status-mention helper names not exported | `Socket/group-status.js` | P3 |
| #3033 | Group message history (`sendGroupHistory`, `importGroupHistoryBundle`, toggle) | missing (only `memberShareGroupHistoryMode` at AI-group create) | new | P3 |
| #3039 | `sock.setCallStanzaHandler` for calling plugins | missing | `Socket/messages-recv.js` | P3 |
| #3035 | `baileys-voip` package | n/a (separate package) | - | - |
| #3047, #3050 | `baileys-core` 0.6.1 unscoped | n/a (Baileys-Neo vendors and replaces the core) | - | - |
| #3007, #3053, #3074 | protococktail updates | separate (`COMPATIBILITY.md` protocol tuple, `npm run protocol:drift`) | `vendor/protococktail` | P3 |

## Compatibility fixture

`test/baileys-compat.test.mjs` still pins `@whiskeysockets/baileys 7.1.1`. Against 7.2.1, no shared
export changes kind, but 63 upstream exports are absent from Baileys-Neo: the group history API, the
interactive and status-mention helpers, `MessageSecretStore`, `getVideoMetadata`, `isAnimatedWebp`,
the offline batch constants and similar. The fixture moves to 7.2.1 once those land (or once they are
deliberately listed as out of scope).
