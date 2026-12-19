# Changelog

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

All notable changes to Baileys-Neo. Releases before 2.17.0 are described on the [Releases](https://github.com/nabilboubakri23-del/baileys-neo/releases) page.

## Unreleased

Prepared by NABIL (NEO) on 2026-12-13: the LID and retry fixes of upstream WhiskeySockets/Baileys 7.2.0 and 7.2.1, ported to Baileys-Neo. Every existing call keeps its shape; `groupParticipantsUpdate` entries gain an optional field. The full upstream gap list is in `docs/UPSTREAM-7.2.md`.

### Fixed
- **Retry resends failing with 479** (upstream #3082): a retry was encrypted twice for the device that asked for it (once in the fan-out, once in the retry `<enc>`), and the server rejected the stanza with `479`, so the device asked again. A retry is now encrypted once, in 1:1 chats and in groups, after its session is ensured.
- **Retry budget** (upstream #3084): a retry receipt was charged twice against `maxMsgRetryCount`, so the default of 5 allowed two resends and a limit of 1 allowed none. Each accepted id is charged once, and each id of a batched receipt is checked on its own.
- **Retries from the account's own LID devices** (upstream #3025): they now name the chat as `recipient` and get the `deviceSentMessage` wrapper. Own devices are matched by LID or by PN, never by digits alone, so a phone number that shares its digits with the account's LID is no longer taken for one of its devices.
- **Forced session refreshes** (upstream #3067): a device lookup forced a new session with each contact's primary device on almost every send. Only newly mapped LIDs are refreshed now; known ones keep their open session.
- **Refused pre-keys** (upstream #3089): when the server refused the keys of one device (usually a removed companion still in the device cache), the whole send failed. The other devices now get their sessions and the message, and the send fails only when no device is left.
- **Bot profiles** (upstream #3066): `USyncBotProfileProtocol` threw for every bot (it looked for a nested `<bot>`). It reads the profile now, and a bot without a public profile no longer fails the query (the user entry simply has no `bot` key).
- **Quoted replies in 1:1 chats** (upstream #3091): a quote whose key had a device suffix or the chat's LID/PN alias was marked as coming from another chat, and mobile clients hid it. `contextInfo.remoteJid` is now set only for another chat.

### Added
- `groupParticipantsUpdate` entries carry `phoneNumber` next to the LID in LID groups, when the server names it (upstream #3092).
- `LIDMappingStore#getLIDsForPNs(pns, { useUSync: false })` and `getLIDForPN(pn, { useUSync: false })` answer from the local store only (`LIDLookupOptions`).

Tests: `test/upstream-7-2-1.test.mjs` (end to end against the peer harness: the requester decrypts the single `<enc>`, the retry budget, own LID devices, session refreshes, refused pre-keys, quotes, participant phone numbers and bot profiles).

## 3.7.2

Released by NABIL (NEO) on 2026-12-11: `Rich.ai.html` refinements. Every existing call keeps its shape.

### Changed
- **`Rich.ai.html`**: `footer` is now also a `GenAIMetadataTextPrimitive` line under the page (the section `AIRich#addTip` writes), so it shows in the rendered view, not only in submessages. The message carries the same `messageContextInfo` as `AIRich`, so a page moved off the deprecated builder renders the same.

### Added
- `trustedSources` option: the https origins a page may load from (fonts, images); anything else fails with a 400 `INVALID_ARGUMENT`.
- A 512 KiB limit on the page, refused before sending with a clear message; a non-string `footer` is refused too. Tests: `test/rich.test.mjs`.

## 3.7.1

Released by NABIL (NEO) on 2026-12-11: `Rich.ai.html`. Every existing call keeps its shape and its results.

### Added
- **`Rich.ai.html(html, { title?, footer?, headerText? })`**: an HTML page inside the bubble. `title` becomes a text submessage above the page, `footer` one below it, and the page travels in the section's `GenAIaeacdsnwHtmlPrimitive` payload. It is plain `sendMessage` content (`{ aiRich: { html } }`), so it takes the normal send path and quoting works like the other AI kinds. Generator: `generateHtmlContent(html, title?, quoted?, { headerText?, footer? })`. `sendAdvancedMessage({ type: 'html', html, title })` works too. Empty or non-string `html` fails with a 400 `INVALID_ARGUMENT`. Tests: `test/rich.test.mjs`, `test/interactive-api.test.mjs`.

### Note
Before this, the only public way to send that message shape was the deprecated `AIRich` builder's raw `addSection`.

## 3.7.0

Released by NABIL (NEO) on 2026-12-11: session cleanup. Every existing call keeps its shape and its results.

### Added
- **Session cleanup**: `startSessionCleanup(folder, options)` cleans a `useMultiFileAuthState` folder right away and then every 6 hours (`intervalMs`), on a timer that does not keep the process alive; `cleanSessionFolder(folder)` runs once. It removes leftover `.tmp` files, `.bak` copies whose main file exists, and sessions, group sender keys, sender-key memory and device lists not written for 30 days (`staleAfterMs`), which WhatsApp rebuilds on the next message. It never removes `creds.json`, identity keys, pre-keys, app-state keys and versions, LID mappings, tctokens, the account's own sessions or unknown files, and does nothing in a folder without `creds.json`. Deletions take the same per-file lock as the auth state's writes. Tests: `test/session-cleanup.test.mjs`.

### Changed
- The per-file locks of `useMultiFileAuthState` moved to the internal `src/Utils/file-locks.js`, shared with the cleanup. Behaviour is unchanged.

## 3.6.0

Released by NABIL (NEO) on 2026-12-11: the one-time startup banner. Every existing call keeps its shape and its results.

### Added
- **Startup banner**: the first `makeWASocket()` call in a process prints one line before anything else, `Thank you for using my baileys-neo library — by NABIL (NEO)`, in Cyan on a terminal and as plain text when piped or with `NO_COLOR`. Once per process (reconnects and extra sockets print nothing), never on import, written with `console.log` so a custom or silent logger does not hide it. The text is fixed in `src/Utils/banner.js`; no option, file or export changes it, and `BAILEYS_NEO_QUIET=1` (`true`, `yes`) is the only way to hide it. Tests: `test/banner.test.mjs`.

## 3.5.0

Released by NABIL (NEO) on 2026-12-11: view-once recovery, pairing in one call, payments, the history-sync chunk queue and the outbound send scheduler. Every existing call keeps its shape and its results.

### Added
- **View-once recovery** (PR #101): `handleViewOnce`, `downloadViewOnceMessage`, `getViewOnceMedia`, `isViewOnceMessage` and `VIEW_ONCE_MEDIA_TYPES`. A view-once is downloaded from its keys when present, otherwise recovered from a copy the sender shared: same sender by LID or phone number (alt ids and the LID mapping store), same chat, same media type, and the same file when its SHA-256 is known (`verified`). Bounded memory (copies per sender, byte budget, TTL), messages handled in arrival order, `recover`, `listPending`, `getStats`, `clearCache`, `idle`, `stop`, the `view-once.recovered`, `view-once.pending` and `view-once.failed` events, and a pluggable downloader. Based on the view-once handler of xhclintohn/Baileys (MIT), redesigned. Reference: `docs/api/view-once.md`; tests: `test/view-once.test.mjs`.
- **Pairing in one call** (PR #102): `startPairing`, `isPairingActive` and `normalizePhoneNumber`. Pairs a socket (or a socket factory) by pairing code or QR code and resolves when the connection opens: E.164 number and custom code checked first, `ALREADY_PAIRED` for a linked auth state, one pairing per socket and per number (`CONFLICT`), the same code requested again after a reconnect, the restart after pairing followed by the socket's own reconnect or a new socket from the factory, `timeoutMs`, `AbortSignal`, a bounded restart budget, and Rift errors (`SOCKET_DESTROYED`, `TIMED_OUT`, `CANCELLED`, `QR_EXPIRED`, `PAIRING_FAILED`). Listeners, timers and locks are always released, and a failed code pairing clears the `creds.me` it wrote. Based on the pairing helper (`src/Utils/pairing.ts`) of xhclintohn/Baileys (MIT), redesigned. Reference: `docs/api/pairing.md`; tests: `test/start-pairing.test.mjs`.
- **Payments** (PR #103): `sock.requestPayment`, `sock.sendPayment`, `sock.declinePaymentRequest`, `sock.cancelPaymentRequest` and `sock.sendPaymentInvite` on a new top socket layer (`makePaymentSocket`, `bindPaymentSuite`), and the builders `buildRequestPaymentMessage`, `buildSendPaymentMessage`, `buildDeclinePaymentRequestMessage` and `buildCancelPaymentRequestMessage` with `getCurrencyDecimals`, `ISO_4217_CURRENCIES` and `PAYMENT_LIMITS`. Amounts are integers in thousandths checked against the currency's ISO 4217 minor unit (List One of 2026-09-17), and the `amount` Money object uses `offset` as the divisor (`{ value: 1050, offset: 100 }` is 10.50) where toxic writes the decimal count; `requestFrom` is the payer, defaulting to the chat in a user chat and required in a group, where toxic defaults it to your own account. Chats, payers, request keys (their side: decline vs cancel; a group key needs its participant and must belong to the chat), notes, expiries and backgrounds are checked, each failure a Rift with its operation and field; `PAYMENT_LIMITS` are loose library guards (65536-character notes, expiries up to 365 days, which still catches a millisecond timestamp). Every send carries a fresh message secret, goes through the single send step and emits `payment.requested`, `payment.sent`, `payment.declined`, `payment.cancelled` or `payment.invite`. Payloads otherwise match toxic's for the same request (`test/fixtures/payments-toxic.json`). Based on `src/Socket/payment.ts` of xhclintohn/Baileys (MIT), redesigned. Reference: `docs/api/payments.md`; tests: `test/payments.test.mjs`.
- **History-sync chunk queue** (PR #104): `makeHistoryChunkQueue`, `isRetryableHistoryError`, `HISTORY_CHUNK_STATUSES`, `DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS`, the `historySyncQueue` socket option and `sock.historySyncQueue`. Every history-sync notification is deduped (message id and file hash, while held and after applying), held at most `maxQueued` at a time with backpressure, downloaded `concurrency` at a time with exponential-backoff retries for retryable errors only (network, timeout, 5xx, 429), and applied one at a time in `chunkOrder` for INITIAL_BOOTSTRAP, FULL and RECENT (a gap never blocks; a hung earlier chunk holds later ones at most `maxOrderWaitMs`). The `messaging-history.set` payload is unchanged; `background: true` lets message processing go on while chunks download; `historySyncQueue: false` keeps the inline download. `messaging-history.chunk` event per step, `getStats`, `list`, `idle`, `stop` (with the socket), Rift errors. Based on the history chunk queue of xhclintohn/Baileys (MIT), redesigned. Reference: `docs/api/history-chunk-queue.md`; tests: `test/history-chunk-queue.test.mjs`.
- **Outbound send scheduler** (PR #105): `createOutboundSendScheduler` adds bounded queueing, per-chat FIFO, cross-chat concurrency, live pacing controls, pause/resume/drain/close, and queue metrics without changing direct `sock.sendMessage`. Reference: `docs/api/messaging.md`; tests: `test/outbound-scheduler.test.mjs`.
- Rift codes `VIEW_ONCE_UNRECOVERABLE` (404, media, in the `MEDIA_DOWNLOAD_FAILED` family) and `SCHEDULER_QUEUE_FULL` (PR #105; 429, rate-limit, retryable: wait for local queue capacity): 70 codes.

### Changed
- `docs/FEATURES.md` Summary lists every category with its own row count (AI Groups, Interop, Usernames, iOS compatibility, group and channel status, chat themes, HD and image polls and Reporting were missing, and Connection was under-counted), and the Total is their sum.
- `normalizePhoneNumber`, used by `requestPairingCode` and `onWhatsApp`, moved from the socket to `src/Utils/pairing.js` and is exported; behaviour unchanged. An invalid custom pairing code now names its field (`customPairingCode`).
- `NOTICE.md` and `vendor/NOTICES.md` list xhclintohn/Baileys with its copyright and MIT notice.
- History-sync notifications now go through the history chunk queue by default (`historySyncQueue: {}`): message processing still waits for each chunk, `messaging-history.set` keeps its payload and its place among the events of a message, and a chunk downloading when the socket ends is still applied. Retryable download failures (network errors including `fetch failed`, timeouts, 5xx, 429) are now retried, a redelivered chunk is applied once, and a chunk that fails for good throws a Rift (`MEDIA_DOWNLOAD_FAILED` or the download's own) instead of the raw error. `historySyncQueue: false` restores the inline download.

## 3.4.0

Released by NABIL (NEO) on 2026-12-10: chat themes, HD media and image polls, reporting, sound stickers, and the project's identity and attribution terms. Every existing call keeps its shape and its results.

### Added
- **Chat themes and wallpapers** (PR #94): `setChatTheme`, `setChatThemeColor`, `clearChatTheme`, `setChatWallpaper`, `applyChatThemeBatch` and `CHAT_THEMES`, the `chat-theme.update` event, and the new top socket layer `makeChatThemeSocket`. Reference: `docs/api/chat-theme.md`.
- **HD dual upload and image polls** (PR #95): `sendHDMedia`, `buildImagePollContent` and `sendImagePoll`, with their events. Reference: `docs/api/hd-poll.md`.
- **Reporting** (PR #96): the spam reporting suite as the `makeReportSocket` layer, with `reportAndBlock`, a report id from every call and the `report.sent` event. Reference: `docs/api/report.md`.
- **Sound stickers and premium sticker metadata** (PR #97): the `soundSticker` content key, `buildSoundStickerContent`, `extractSoundStickerSpec`, `isSoundSticker`, `getSoundStickerAudio` and `isPremiumSticker`.

### Changed
- Identity and notices: `LICENSE` holds the complete GNU GPL v3.0 text, so the license is detected; `NOTICE.md` names the upstream repositories and sets the attribution terms (GPL-3.0 section 7(b)): any reuse, however small, keeps the repository, the source and the signature NABIL (NEO). The full third-party inventory, MIT notices and WASM fingerprints moved to `vendor/NOTICES.md`.
- README: highlights, API reference links and the socket layer chain cover every layer up to chat themes; contributing rules and the license section state the attribution terms. `docs/api/README.md` lists every reference page.
- Deprecation notices name v4 as the removal release: the builders, `sendAdvancedMessage` and `messageCompat` were kept through 3.x.
- `package.json` description and keywords describe the current library.

### Fixed
- Group music status accepts `sha` and `mediaKey` on the artwork (PR #98).

## 3.3.0

Released by NABIL (NEO) on 2026-12-10: four socket layers. Every existing call keeps its shape and its results.

### Added
- **Interop.** `fetchIntegrators`, `listOptedInIntegrators`, `optInIntegrators`, `optOutIntegrators`, `acceptInteropTOS`, `initInterop`, `resolveInteropUsers`, `resolveInteropUser`, `resolveIntegratorId`, `getReachabilitySettings`, `setReachabilitySettings`, `blockInteropUser`, `unblockInteropUser`, `reportInteropSpam` and `trustInteropContact`, with `INTEGRATOR_BIRDYCHAT`, `INTEGRATOR_HAIKET`, `INTEROP_BATCH_MAX` and `KNOWN_INTEGRATORS` on the socket. Each sends its `w:interop`, `tos`, `spam` or `privacy` stanza (PR #88).
- **Usernames.** `checkUsername`, `checkUsernameMulti`, `setUsername`, `deleteUsername`, `getMyUsername`, `getUsernameRecommendations`, `setUsernamePin`, `claimUsername` and `normalizeUsername`, plus `setUsernameQueryIds` for when WhatsApp rotates the GraphQL query ids, with `USERNAME_QUERY_IDS`, `USERNAME_CHECK_RESULT` and `USERNAME_SOURCE` on the socket (PR #89).
- **iOS interactive compatibility.** `sendInteractive`, `sendInteractiveButtons`, `inappsignup`, `inapp_signup` and `formatInteractiveAsText`, with `isIOSDevice`, `getPairedPlatform` and `IOS_PLATFORMS`. On an account paired from an iPhone the call sends a readable text menu that lists every option instead of a payload that shows nothing (PR #90).
- **Group and channel status.** `sendGroupStatus`, `sendGroupMusicStatus`, `sendGroupStatusBatch`, `deleteGroupStatus`, `sendChannelStatus` and `decodeChannelStatus`, with the `group-status.sent`, `group-status.deleted`, `channel-status.sent` and `channel-status.receive` events and the `StatusSourceType`, `StatusAttributionType` and `MediaKeyDomainE2EE` constants (PR #92).
- A reference page per layer in `docs/api/`, a section per layer in `docs/FEATURES.md`, and a suite per layer: `test/interop.test.mjs`, `test/usernames.test.mjs`, `test/ios-compat.test.mjs` and `test/group-status.test.mjs`.

### Changed
- The socket layer chain is now Communities, AI Groups, Interop, Usernames, iOS compatibility, Group and channel status, and `test/repo-hygiene.test.mjs` pins every link.

### Fixed
- `sendInteractive` sends the interactive shape this library builds (`interactiveButtons`); the earlier `interactive` content key was not one this library handles, so every interactive send fell back to text.
- `sendInteractive` converts a `{ text, buttonParamsJson }` button into the shorthand the button builder accepts.
- `deleteGroupStatus` raises `CONNECTION_CLOSED`, a catalog code, instead of an unknown `NOT_CONNECTED`.
- The username layer no longer redefines `findUserByUsername` and `fetchContactUsernames`; the shipped Chats implementations keep their documented return shapes.

## 3.2.0

Released by NABIL (NEO) on 2026-12-10: AI group management. Every existing group and socket call keeps its shape and its results.

### Added
- The AI groups layer, a socket-scoped factory in `src/Socket/aigroups.js` with 14 methods: `aiGroupCreate(subject, participants?, options?)` (with `options.autoAddBot`), `aiGroupMetadata`, `aiGroupHasBot`, `aiGroupListBots`, `aiGroupAddBot`, `aiGroupRemoveBot`, `aiGroupParticipantsUpdate`, `aiGroupUpdateSubject`, `aiGroupSettingUpdate`, `aiGroupToggleEphemeral`, `aiGroupLeave`, `aiGroupInviteCode`, `aiGroupRevokeInvite` and `aiGroupAcceptInvite`.
- `ai-groups.upsert`, `ai-groups.update` and `ai-groups.participants.update` events. They fire only for groups that hold an `@bot` participant, so ordinary groups still arrive through `groups.upsert`, `groups.update` and `group-participants.update` exactly as before, once.
- `docs/api/ai-groups.md`, an `## AI Groups` section in `docs/FEATURES.md`, and `test/ai-groups.test.mjs`, which covers create, bot add/remove, metadata, the group actions and the invite calls.

### Changed
- `extractAIGroupMetadata` delegates to `extractGroupMetadata`, so AI group metadata carries `ownerPn`, `restrict`, `announce`, `isCommunity` and `memberAddMode` like every other group.
- The socket layer chain in `src/Socket/index.js` now runs `makeCommunitiesSocket` then `makeAIGroupsSocket`, and `test/repo-hygiene.test.mjs` pins both links.

## 3.1.0

Released by NABIL (NEO) on 2026-12-10: linked identity resolution. `findUserId` keeps its shape and its results.

### Added
- `sock.resolveIdentity(input?, context?)` returns the complete identity WhatsApp currently exposes for a user: `id`/`jid`, `phoneNumber`, `lid`, `username`, `mention`, `mentionJid`, `name`, `notify`, `verifiedName`, `imgUrl`, `status`, `source` and `resolved`. It accepts an international number, a PN/LID JID, a contact-like object, a message, an explicit mention, a quoted sender or a message author (PR #83).
- `sock.findUserByUsername(username, pin?)` resolves a WhatsApp username through the USync contact protocol, and `sock.fetchContactUsernames(...jids)` fetches usernames for several known JIDs in one request.
- `ResolvedIdentity` and `IdentityInput` in the socket declarations, with the new methods documented in `docs/FEATURES.md`, `docs/api/connection.md` and the README.

### Changed
- The resolver lives in `src/Utils/identity-resolver.js` as a socket-scoped factory, so the LID/PN mapping store it reads belongs to that socket's auth state.
- Hosted PN/LID identities (`@hosted`, `@hosted.lid`) are accepted wherever pairs are collected: group metadata, group notifications, history sync and linked-profile updates. A pair that mixes a hosted and a standard form is still rejected, because those two do not name the same user.
- `lid-mapping.update` is emitted only after the mapping store accepts the pairs, and history-sync pairs are normalized before they are stored.

### Fixed
- `parseGroupParticipant` keeps a hosted participant's phone number and username instead of dropping them.
- `test/lid-pn.test.mjs` expected a hosted pair from a fixture that never contained one, and `test/types/consumer.ts` used `jid` before its declaration, which failed the TypeScript check.

## 3.0.2

Released by NABIL (NEO) on 2026-12-10: the ESM import fix and a smaller package. No public API change.

### Fixed
- `src/Utils/zip.js` imported `crc32` as a named export of `zlib`, which only exists from Node 20.15 and 22.2. ESM resolves builtin named imports at link time, so the package failed to load on Node 20.0.0-20.14.x and on Node 22.0.0-22.1.x before any code ran. It now imports the `zlib` namespace and reads `crc32` off it, which keeps the table fallback reachable (PR #72).

### Changed
- Package contents only: vendor declaration files that the published type graph does not reach, and the five `protococktail` data JSON mirrors that duplicate their generated JavaScript, are no longer published. The tarball drops from 4,276,228 to 3,307,392 bytes and the unpacked package from 23,950,560 to 18,650,045 bytes. Runtime files, licenses, WASM assets and `NOTICE.md` are unchanged.
- CI installs the exact Node floor for each matrix entry (20.0.0, 22.12.0) instead of a bare major, so a link-time failure cannot hide behind the newest patch.

## 3.0.1

Prepared for release on 2026-12-10: completes the independence migration while preserving the v3.0.0 public API.

### Changed
- Vendored Baileys Core, libsignal, protococktail, and the required utility runtime closure. Removed their mandatory external runtime dependencies.
- Replaced internal Pino usage with injectable loggers and made `music-metadata` an optional, lazy-loaded peer.
- Raised the optional `music-metadata` peer floor to patched `^11.16.1` after CI audit found high-severity parser denial-of-service advisories in earlier releases; pinned the same version for audio integration tests.
- Added tarball, installed-consumer, WASM integrity, package-content, logger, audio-peer, and public API compatibility verification.
- Added vendor maintenance guidance and updated installation, logger, optional-audio, and attribution documentation.

## 3.0.0

Released by NABIL (NEO) on 2026-12-09: `Rift`, the library's complete error system, replaces Boom (PR #67). **Breaking**: see [Errors, upgrading from Boom](docs/api/errors.md#upgrading-from-boom).

### Added
- `Rift` (`src/Rift/`): one error system for the whole library. Every error has a stable `code` from one catalog of 68 (`RIFT_CODES`: connection, auth, session, protocol, server, message, media, validation, plugin, dependency, rate-limit, operation, internal), a `statusCode`, a `category`, `retryable`, `retryAfter`, `handledBy`, a `hint`, the `operation` and `field` that failed, the `jid` and `sessionId` it happened to, the `disconnectReason` when WhatsApp ended the connection, `data`, `cause`, `isOperational` and a `timestamp`.
- Colored terminal output: `error.format({ colors, stack, cause })` and `console.log(error)` draw a block colored by category and retry advice (`RIFT_CATEGORY_COLORS`); colors follow the terminal, `FORCE_COLOR` and `NO_COLOR`, and the text is identical without them.
- `error.toString()`, `error.toJSON()` (no stack unless asked), `error.is(...codes)`, `error.withContext()`.
- `Rift.from(anything)` (never throws; reads catalog codes, status codes, Node.js network errors and foreign Boom errors), `Rift.disconnect(statusCode, message)`, `Rift.shouldReconnect(error)`, `Rift.isRift()`.
- Code families: a code can refine a broader one (`INVALID_JID` refines `INVALID_ARGUMENT`, every server code refines `SERVER_ERROR`), and `error.is()` / `Rift.isRift(value, ...codes)` match the family.
- Server errors by name: `Rift.server(errorNode)` maps WhatsApp's `<error code text/>` to `SERVER_BAD_REQUEST` (400), `NOT_AUTHORIZED` (401), `NOT_ALLOWED` (403), `ITEM_NOT_FOUND` (404), `NOT_ACCEPTABLE` (406), `SERVER_CONFLICT` (409), `RATE_LIMITED` (429), `SERVER_UNAVAILABLE` (503) or `SERVER_ERROR`, keeping `data.serverCode` and `data.text`. Used by `assertNodeErrorFree`, group and community metadata, and MEX queries.
- `INVALID_JID` for a malformed or wrong kind of jid (group, channel, participant and `onWhatsApp` checks, Signal addresses).
- `operation` and `field` on every validation error, always set by the thrower: every validation call site in the library names its public function and, where there is one, the argument (a test scans `src` for any that does not). Rich reads them from its fixed `type: "field" ...` message shape in one place. Shown as an `at` row in the terminal and in JSON. Rift itself never guesses them from message text (an earlier guess named the function as the field in 22 places).
- `handledBy: 'library'` on codes the library already recovers from (`SIGNAL_SESSION_MISSING`, `SIGNAL_INVALID_MESSAGE`, `APP_STATE_*`), shown as "handled by the library".
- `error.toResponse({ expose })`: a safe HTTP answer for a bot's own API (valid HTTP status, `Retry-After`, payload); like Boom, the message and `data` of a 5xx or a bug stay private unless `expose: true`.
- `Rift.wrap(error, code)` (Boom's `boomify`, keeping the original as the cause), `Rift.assert(condition, code, message)` (a TypeScript assertion), `Rift.fromJSON(json)` (a full round trip across worker threads and processes).
- Precise codes where `INVALID_ARGUMENT` was wrong: `MEDIA_INTEGRITY_FAILED` (MAC mismatch, truncated or empty media; retryable, refines `MEDIA_DOWNLOAD_FAILED`), `MEDIA_URL_REJECTED` (a received message pointing outside WhatsApp media hosts, or a redirect away from them), `HANDSHAKE_FAILED` (invalid Noise server hello or certificate; retryable).
- Every error the library raises names a public `operation` (a test parses `src` and rejects a missing or internal name); problems in received data use `receive:<what>`. More precise codes for received data: sender key distribution messages raise `SIGNAL_INVALID_MESSAGE`, a received key without a chat `INVALID_STANZA`; a wrong IV when encrypting is `INVALID_ARGUMENT`, not `DECRYPTION_FAILED`.
- Redacted logs: `toJSON()` (and `format()`) hide secret keys, show Buffers by size and cut cycles; `toJSON({ redact: false })` keeps `data` exactly. The error object itself is never changed.
- The stack starts where the error was raised, not inside Rift; `toJSON` follows at most 5 causes.
- Socket option `sessionId`, carried by every connection error of that socket.
- `lastDisconnect.error` is always a Rift naming the account (without the device), the session and the exact `disconnectReason`; `retryable` matches `defaultReconnectPolicy` for every `DisconnectReason` (tested).
- `test/rift.test.mjs`; reference page `docs/api/errors.md`.

### Changed
- All 411 errors the library raises now have a precise code chosen per call site (`INVALID_ARGUMENT`, `BINARY_DECODE_FAILED`, `SIGNAL_SESSION_MISSING`, `APP_STATE_KEY_MISSING`, `MEDIA_UPLOAD_FAILED`, `PLUGIN_PERMISSION_DENIED`, `DEPENDENCY_MISSING` ...), written as `new Rift('CODE', message, options)`. A few status codes follow their new code (for example an unparsable digest response is 422, a cancelled timeout 499).
- `AuthDecryptError` (`DECRYPTION_FAILED`), `AuthFileCorruptError` (`AUTH_STATE_CORRUPT`) and `LTHashMismatchError` (`APP_STATE_MISMATCH`) extend Rift.
- `library-hardening` enforces: no Boom anywhere in src, and every `new Rift(...)` starts with a catalog code.
- Types: `lastDisconnect.error` and `ConnectionState.lastDisconnect.error` are `Rift`.

### Removed
- `@hapi/boom` dependency, and on every error: `isBoom`, `output` (with `output.headers` and `output.payload`), `reformat()`, `typeof`, `isServer`. Read `error.statusCode` and `error.code` instead.

## 2.20.0

Released by NABIL (NEO) on 2026-12-09: `Rich`, the one way to build a message (PR #65), and hosted LID mapping identity (PR #60).

Phase 3.8, `Rich`: one way to build a message, built on the unified rich-message core of 2.19.x. By NABIL (NEO). Designed with Nabil: `Rich` builds, `sendMessage` sends, `sendPreparedMessage` sends a message built elsewhere, `relayMessage` stays the protocol layer. Nothing sent to WhatsApp changes.

### Added
- `Rich`: one synchronous function per message type returning plain `sendMessage` content (`Rich.text`, `Rich.image`, `Rich.document`, `Rich.buttons`, `Rich.list`, `Rich.carousel`, `Rich.poll`, `Rich.location`, ... 41 functions covering the 39 registry types) and `Rich.ai.*` for AI rich responses (table, list, code, link, LaTeX, mixed responses). Mistakes fail with a 400 Boom naming the builder and the field. Reference: `docs/api/rich.md`.
- `sendMessage` accepts `{ aiRich: { <kind>: fields } }` (what `Rich.ai` returns): the response is built with the quoted message from the send options and sent in one step. New registry type `aiRich`.
- Each registry entry names its Rich function; `docs/MESSAGES.md` has a Rich column.
- `test/rich.test.mjs`: every registry type is built by its Rich function; 30 Rich messages send exactly the payloads recorded in `send-paths.json`; validation; deprecation notices.
- `docs/MIGRATING-TO-RICH.md`: before and after for every deprecated API.
- Hardening: no input makes a Rich builder throw anything but a 400 Boom naming the builder (`test/rich.test.mjs` calls all 50 builders 3,800 times with hostile values). `Rich.ai.*` is checked when it is built, by the same generator that sends it, so a mistake fails at the call that made it rather than inside `sendMessage`; generator errors reach `sendMessage` as `Rich.ai.<kind>: ...` 400s, never as a `TypeError`. `null` options are treated as no options everywhere.

### Changed
- One implementation per type: the spec builders moved from `Utils/message-compat.js` to `src/Rich/` (`shared`, `text`, `media`, `interactive`, `cards`, `rich-response`, `specs`); `Rich` and `sendAdvancedMessage` both use them. `buildAdvancedMessage`, `ADVANCED_MESSAGE_TYPES` and `toMediaSource` keep their exports and behaviour.
- README: Quick Start, TypeScript and the core modules use `Rich`.
- Unified AIRich, V1 and V2 rich-message construction through one internal profile-based builder while preserving v2.x public wrappers and payload behavior.
- Routed the `unifiedResponse` payload of every rich-response generator through one encoder, `encodeUnifiedResponse` in `src/Utils/rich-message-core.js`, instead of five copies of the base64 JSON document with a fresh response id. Output is byte-identical.
- Collapsed the three code tokenizers (`tokenizeCode`, `tokenizeCodeV2` and `AIRich.tokenizer`) into one implementation, `src/Utils/code-tokenizer.js`, chosen by a version flag. The keyword tables, highlight values, token merge rule and argument checks now live in one place instead of three.
- The `legacy` line scanner stays a strategy inside that module: its output differs from the stream scanner by design and it is public API, so forcing it through the stream scanner would have changed `tokenizeCode` results.
- `AIRich.tokenizer` still scans a non-string argument as empty instead of throwing, exactly as before. No public name, return shape or payload changed.
- Added `test/code-tokenizer-parity.test.mjs`, which pins all three tokenizers against a baseline captured before the unification: 144 cases across 8 language settings.

### Deprecated (removed in v3)
- `Button`, `ButtonV2`, `Carousel`, `AIRich`: one `DeprecationWarning` per process, code `NEO_DEP_BUILDERS`.
- `sock.sendAdvancedMessage`, `sock.messageCompat`: code `NEO_DEP_COMPAT`.
- `sock.messageBuilders`: marked `@deprecated` in the declarations.

### Removed
- Dropped the unused `quoted` parameter from the product, interactive, interactive-buttons and carousel builders. The quoted message is applied by `sendPreparedMessage`, which injects the quoted `contextInfo` into the content those builders return, so the argument was never read. Runtime behaviour and the declared signatures are unchanged.

### Fixed
- Hosted PN and LID mappings resolve to one identity in storage, cache, DB and USync paths (`test/lid-mapping-hosted.test.mjs`, PR #60).

## 2.19.5

Released by NABIL (NEO) as the project identity and versioning consistency patch.

### Changed

- Standardized the independent package identity as `baileys-neo` and the maintainer identity as `NABIL (NEO)` in project metadata and documentation.
- Documented the separation between the baileys-neo project release, the upstream compatibility fixture `@whiskeysockets/baileys 7.1.1`, and the bundled WhatsApp Web protocol tuple.
- Added repository hygiene checks that prevent project and upstream version identifiers from being conflated.

## 2.19.4

Released by NABIL (NEO) as the final rich-message core routing patch.

### Changed

- Routed legacy and V2 rich link context construction through the internal core.
- Preserved link forwarding profiles, quoted-message fields and public APIs.
- Added value-level regression coverage for rich link contexts.

## 2.19.3

Released by NABIL (NEO) as an internal rich-message construction refactor.

### Changed

- Centralized rich-message `contextInfo` and quoted-message construction in an internal core with compatibility profiles for legacy V1, V2 and the AIRich builder.
- Reused the shared table-row conversion across V1/V2 generators and the AIRich builder.
- Preserved all public builder names, current payload profiles and existing quoted-message behavior.

## 2.19.2

Released by NABIL (NEO) as a rich-message regression and consistency patch.

### Fixed

- Preserved carousel card `header.subtitle` in the `sendMessage` path so it matches the public `Carousel` builder.

### Added

- Added value-level regression coverage for interactive buttons, raw interactive messages, carousels, AIRich V1/V2, quoted messages, forwarding metadata and `viewOnce` wrappers.
- Updated the protocol payload catalog for the intentional carousel subtitle field.

## 2.19.1

Released by NABIL (NEO) as a security patch.

### Security

- Fixed Noise handshake certificate validation for GHSA-xq6x-f65q-gm4j. The intermediate certificate must be issued and signed by the pinned root, the leaf must be issued and signed by the intermediate, and the leaf key must match the server static key from the handshake.
- Restored the boolean result from signature verification so invalid Noise and account signatures are rejected.
- Added regression coverage for valid chains, invalid signatures, wrong issuers and mismatched server keys.

## 2.19.0

Released by NABIL (NEO). Phase 3: message delivery, identity handling, type declarations, packaging and stability. All phases 3.1–3.7 are integrated with their original history.

The final integration passed all required [CI checks](https://github.com/nabilboubakri23-del/baileys-neo/actions/runs/48176064682): 39 test suites on Node.js 20, 22 and 24, type checks, stability benchmarks, dependency audit, and independent GitHub/tarball consumer installations.

### Release hardening

By NABIL (NEO).

#### Fixed
- CI installs a pinned Linux x64 FFmpeg 7.0.2 binary from the `b6.1.1` GitHub asset and verifies its SHA-256 before execution. Download retries are bounded; FFmpeg tests remain mandatory. The workflow no longer depends on parsing a mutable upstream README.
- The package job retains the required `Package` check name from the repository ruleset while running all GitHub and packed-artifact standalone-consumer checks. No protection rule is bypassed or weakened.
- Rich helpers preserve the enumerable `messageId` property in 2.x, including object spread and JSON serialization, while returning a `WAMessage`. Regression tests cover all three access forms; `key.id` is the preferred API.

### Phase 3.7: standalone consumer verification

By NABIL (NEO). The consumer project installs Baileys-Neo independently from GitHub and from the packed npm artifact.

#### Added
- `test/consumer-project/` is a separate Node.js ESM project with runtime and TypeScript smoke checks for the package root, `package.json`, `WAProto`, and the supported `src/*` compatibility export.
- `npm run test:consumer` creates clean temporary consumers and installs the selected GitHub commit and `npm pack` tarball separately; CI tests both installation routes.

### Phase 3.6: stability

By NABIL (NEO). No public API or WhatsApp payload changes.

#### Added
- `test/baileys-compat.test.mjs` compares every runtime export and value kind with the exact upstream Baileys version pinned for development; the upstream package is not a runtime dependency.
- `test/media-matrix.test.mjs` covers encrypted upload metadata and protobuf output for image, video, audio, voice note, sticker and document media.
- `test/lid-pn-stability.test.mjs` checks direct and group message decoding in both LID- and PN-addressing modes, plus decryption-address selection.
- `scripts/benchmark-stability.mjs` measures message construction, protobuf decoding, app-state LTHash updates, bounded store throughput and retained memory. `benchmarks/stability-baseline.json` stores the measured reference; CI checks for regressions with a documented 6x allowance for runner variance.

### Phase 3.5: packaging

By NABIL (NEO). Nothing here changes the API; the breaking packaging changes wait for v3.

#### Changed
- No install script: the `preinstall` hook (`engine-requirements.js`), which ran in every consumer install, is replaced by a check on import that throws a 426 Boom on Node.js older than 20. `MIN_NODE_MAJOR` and `assertSupportedNode` are exported.
- `sharp` peer range is `>=0.33.0` instead of `*`.

#### Added
- `test/packaging.test.mjs`: what `npm pack` would publish is the library only, a declaration beside every module, every export target present with `types` first, no install scripts, bounded optional peers, tarball under 1 MB.

#### Deprecated
- Deep imports through `baileys-neo/src/*`. They keep working in 2.x; v3 exposes only the package root and `baileys-neo/WAProto`.

### Phase 3.4: identity mapping and reporting tokens

By NABIL (NEO). These changes correct message identity and reporting-token construction.

#### Fixed
- Reporting token (R1, inherited from upstream): it was computed over the padded message bytes, which the field scan rejected, so `<reporting>` was attached to only a few messages. It is now computed over the message protobuf and attached to every eligible message; a test recomputes it from what the peer decrypts. The send-path snapshots now include `reporting` (26 deliveries).
- Quoting your own message in a LID chat names your LID (`contextInfo.participant`) instead of your phone number; the id the message was sent as is used when the key carries it. `generateWAMessageFromContent` takes `userLid`, which `sendMessage` fills from `creds.me.lid`.

#### Added
- LID / phone number pairs named by `groupMetadata`, `groupFetchAllParticipating` and `w:gp2` notifications are stored in `signalRepository.lidMapping` and announced with `lid-mapping.update`, as pairs from usync and messages already were. Helpers: `collectLidPnPairs`, `getGroupMetadataLidPnPairs`, `getGroupNotificationLidPnPairs`.
- `test/lid-pn.test.mjs`: group mapping, identity selection and quoted-message regression checks.
- Six LID / PN TODOs resolved.

### Phase 3.3: type declarations

By NABIL (NEO). Type definitions only; no runtime code changed.

#### Changed
- Socket declarations from one source (S2): each layer's `.d.ts` now declares `ReturnType<typeof <layer below>> & { its own members }` instead of repeating every member of the layers beneath it. `src/Socket/*.d.ts` went from 1,947 to 572 lines; a compiler dump of all 200 socket members shows the same types as before except the stale copies listed below.
- No `any` left in the type definitions (T1, 124 occurrences):
  - `query` is `<T = BinaryNode>(node, timeoutMs?) => Promise<T>` (`sock.query<any>(...)` keeps the 2.x result); `sendWAMBuffer`, `issuePrivacyTokens`, `removeCoverPhoto`, `updateBussinesProfile` and `newsletterFetchMessages` resolve to `BinaryNode`; `groupAcceptInviteV4` and `communityAcceptInviteV4` to the group jid (`string`).
  - `WAMessage.messageStubParameters` is `string[] | null`; `newsletter-settings.update` carries `{ name?, description? }` and the other settings; `creds.additionalData` is `Record<string, unknown>`; `extractImageThumb` returns a `Buffer` and numeric dimensions; `trimUndefined` keeps its argument's type.
  - The inspector's parsed JSON is `InspectedJson`, its buttons `InspectedButton`; the media engine, health monitor, plugin host and `createMessageCompat` take the socket members they use (plugins default to `WASocket`); custom advanced types read their spec fields as `unknown`.
- Stale copies corrected by the single source: `onWhatsApp`, `fetchStatus` and `fetchDisappearingDuration` resolve to an array (never `undefined`), and `newsletterFetchMessages` takes `since` and `after` as optional.

#### Added
- `test/repo-hygiene.test.mjs` fails on an `any` in `src/**/*.d.ts` and on a socket layer that does not extend the layer below it; `test/types/consumer.ts` checks the precise results.

### Phase 3.2: unified message system

By NABIL (NEO). No payload changed: the 64 send-path snapshots are identical apart from the return values listed below.

#### Added
- `sock.sendPreparedMessage(jid, message, options?)`: the single relay step for a message that is already built (a `proto.IMessage` or a `WAMessage`), with label nodes, the own-message event and a `WAMessage` result. The Neo handlers in `sendMessage`, the AI rich helpers, `Button`, `ButtonV2`, `Carousel`, `AIRich` and `sendAdvancedMessage` now send through it instead of calling `relayMessage` directly (M2).
- Message type registry (`src/Utils/message-types.js`): `MESSAGE_TYPES`, `MESSAGE_MODIFIERS`, `MESSAGE_ENTRY_POINTS`, `detectMessageTypes`, `getMessageTypeEntry` (M5), and `docs/MESSAGES.md` generated from it by `scripts/generate-message-docs.mjs`.
- `sendMessage` logs a warning when core content names two message types; only the first was ever sent (M4).

#### Changed
- The AI rich helpers (`sendTable`, `sendList`, `sendCodeBlock`, `sendLink`, `sendRichMessage` and their variants) resolve to the sent `WAMessage`; `messageId` is still readable on it (deprecated, use `key.id`) (M3).
- Messages sent by the Neo handlers, the AI rich helpers and the builders now emit the own-message event (`messages.upsert`, type `append`) like every other `sendMessage`, when `emitOwnEvents` is on.
- Status mention notices are relayed with the id of the message that was built for them.
- A group status and `AIRich.send` still resolve to the message id in 2.x; they move to `WAMessage` in v3.

### Phase 3.1: safety net

By NABIL (NEO). No library code changed; no payload changed.

#### Added
- `test/message-pipeline.test.mjs` with `test/helpers/peer.mjs`: the send and receive pipelines end to end against peers that hold their own Signal repositories. Covers the Signal round trip (pre-key and regular messages, sender keys in groups), the receive pipeline down to `messages.upsert`, and 64 send paths (core `sendMessage` content, the Neo handlers, `sendAdvancedMessage`, the AI rich helpers, the fluent builders, status mentions), each decrypted by the peer and compared with `test/protocol/send-paths.json`.
- `scripts/run-tests.mjs`: `npm test` runs each suite in its own process, reports its time, keeps going after a failure and lists the failed suites. `npm test -- <word>` runs matching suites.

#### Changed
- `npm run protocol:update` also records the send-path snapshots.

### Architecture audit

By NABIL (NEO).

#### Added
- `docs/ARCHITECTURE-AUDIT.md`: Phase 3 architecture audit (structure, message paths, supported types, `any`, LID/PN TODOs, packaging, test gaps) and the phased plan that follows from it. By NABIL (NEO). No code changed.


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
