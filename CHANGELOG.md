# Changelog

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

All notable changes to Baileys-Neo. Releases before 2.17.0 are described on the [Releases](https://github.com/nabilboubakri23-del/baileys-neo/releases) page.

## Unreleased

Phase 2: API completeness, one category at a time.

### Added
- Feature inventory (`docs/FEATURES.md`): every public API by category with its documentation, test and live status, and the Phase 2 order. `test/feature-inventory.test.mjs` keeps it in step with the code, and checks that every API of a reviewed category is on its reference page and in its tests.
- API reference in `docs/api/`, one page per category: [Connection](docs/api/connection.md) (24 APIs), [Messaging](docs/api/messaging.md) (44 APIs), [Groups and Communities](docs/api/groups.md) (42 APIs), [Account and Chats](docs/api/account.md) (37 APIs), [Channels](docs/api/channels.md) (21 APIs), [Media](docs/api/media.md) (43 APIs), [Authentication](docs/api/auth.md) (13 APIs), [Database](docs/api/database.md) (2 APIs), [Interactive Messages](docs/api/interactive.md) (62 APIs), [Plugins](docs/api/plugins.md) (7 APIs), [Monitoring](docs/api/monitoring.md) (10 APIs), [Advanced](docs/api/advanced.md) (27 APIs) and [Compatibility](docs/api/compatibility.md) (8 APIs).
- Mock WhatsApp server for API tests (`test/helpers/mock-server.mjs`), `test/connection-api.test.mjs`, `test/messaging-api.test.mjs`, `test/groups-api.test.mjs`, `test/account-api.test.mjs`, `test/channels-api.test.mjs`, `test/media-api.test.mjs`, `test/auth-api.test.mjs`, `test/database-api.test.mjs`, `test/interactive-api.test.mjs`, `test/plugins-api.test.mjs`, `test/monitoring-api.test.mjs`, `test/advanced-api.test.mjs` and `test/compatibility-api.test.mjs`.

### Changed
- `requestPairingCode` accepts numbers written with spaces, dashes, dots, brackets or a leading `+`. It refuses a number that is not 7 to 15 digits or a custom code that is not 8 letters or digits (400), and an auth state that is already paired (409), before touching the credentials.
- `onWhatsApp` refuses arguments that are not phone numbers (400) instead of querying them.
- `sendPresenceUpdate`, `presenceSubscribe`, `rejectCall`, `sendReceipt`, `fetchMessageHistory` and `sendStatusMentions` check their arguments and throw 400 with a clear message instead of failing inside the stanza builder. Calls that need a paired session throw 428 instead of a status-less error.
- A received event response in `messages.update` also carries the protobuf `EventResponse` fields (`eventResponseMessage`, `timestampMs`), so it can be stored as one.
- `generateForwardMessageContent` leaves out the original message secret; the forward gets its own when it is sent.
- An error the server returns in a query answer keeps the server's code as its Boom status (403, 404, 406, 409 ...) instead of 500; `error.data` still holds the raw code.
- Every group and community method checks its arguments (group jids, participant jids, actions, settings, modes, timers, invite codes) and throws 400 naming the method and the argument. Invite methods accept a whole `chat.whatsapp.com` link as well as the code.
- Privacy setters check the value against the ones WhatsApp accepts for that category (400) and update the cached settings, so `readMessages` sees a change at once. Profile, block, business profile, status, label, quick reply and member label methods check their arguments (400).
- `chatModify` and the methods built on it are async throughout: an unsupported modification rejects instead of throwing synchronously, and is a 400 naming the modification.
- `fetchStatus` and `fetchDisappearingDuration` return `[]` instead of `undefined` when there is nothing to return.
- Channel methods check their arguments (400): channel jids, names, user jids, counts, server ids. `newsletterMetadata('invite', …)` accepts the whole channel link, and `'id'` is read as `'jid'`.
- A MEX GraphQL error keeps an HTTP-like server code as its status, otherwise 400 (an out-of-range code used to become the status as is). An answer without the expected data is 422 instead of 400.
- `getAudioWaveform` falls back to FFmpeg when the optional `audio-decode` package is not installed; before, voice notes got no waveform without it.
- `getUrlInfo` checks the address before loading `link-preview-js`, and a missing `link-preview-js` is a 501 naming the package. An empty text returns `undefined`.
- `extensionForMediaMessage` returns the extension without a dot for every type (location and product thumbnails returned `'.jpeg'`), reads the content type rather than the first key, and returns `undefined` without a mimetype instead of throwing.
- A missing FFmpeg binary and a forced image library that is not installed are 501 (missing optional dependency) instead of 500.
- `createAuthCipher` and `resolveAuthCipher` throw Boom 400 errors instead of `TypeError` for a missing, short or wrong-sized key; messages are unchanged.
- `migrateAuthState` checks that `from` and `to` are auth states and that `batchSize` is a positive whole number (400).
- `useSqliteAuthState` refuses an empty `sessionId` (400) and adopts a legacy migrated row in one transaction, sealing it once.
- The AI rich response generators and send methods check their arguments (400): titles, headers, rows, items, code, links, LaTeX expressions, render and upload functions, captured responses. Table headers are turned into strings like the cells.
- The builders (`Button`, `ButtonV2`, `Carousel`, `AIRich`) and `createFlowReplyRouter` throw Boom 400 errors instead of `TypeError`; messages are unchanged. `Carousel.send` refuses a carousel without cards.
- `toNativeFlowButton` reports a raw `buttonParamsJson` that is not JSON as 400 instead of a `SyntaxError`; `toNativeFlowButtons` refuses a value that is not an array.
- `definePlugin`, `createPluginHost` and the plugin host throw Boom 400 errors instead of `TypeError` (16 places, same messages).
- `createSocketHealthMonitor` throws Boom 400 errors instead of `TypeError` for a missing socket or bad options.
- Business methods check their arguments (400): catalog and collections need a jid or a paired socket, orders need the id and token, products need a name or fields, deletes need ids, profiles need the documented shapes. Business hours times are sent as strings.
- `createCallLink` accepts only `'audio'` or `'video'`, and `executeUSyncQuery` refuses anything that is not a query (400; both errors were status-less).
- The message compatibility layer and the inspector throw Boom 400 errors instead of `TypeError` (7 places, same messages).
- Group and community participants share one parser: community members now carry `phoneNumber`, `lid` and `username` like group members.

### Fixed
- `onWhatsApp` returns `[]` instead of `undefined` when WhatsApp sends no result list.
- `fetchLatestBaileysVersion` finds the version anywhere in upstream's defaults file instead of on a fixed line.
- `fetchLatestWaWebVersion` reports a page without a version as a Boom error (422) instead of a plain object.
- `getAggregateResponsesInEventMessage` counted no responses: it read a field the received responses do not have. It now reads every stored shape.
- `getAggregateVotesInPollMessage` compares option hashes as hex, so a vote decoded as `Uint8Array` is counted and two hashes can no longer collide through UTF-8 decoding.
- `generateWAMessageFromContent` no longer throws when a plain `conversation` is quoted or given a disappearing timer; it is sent as `extendedTextMessage`.
- `generateForwardMessageContent` reads the content type with `getContentType` instead of taking the first key.
- `communityMetadata`, `communityGetInviteInfo`, `communityAcceptInvite` and `communityFetchAllParticipating` read the `<group>` node the server answers with; before, they threw a `TypeError` or returned nothing unless the answer used a `<community>` node.
- `communityCreate` and `communityCreateGroup` no longer lose the new group's metadata when the server returns its id as a full jid.
- `groupAcceptInviteV4` and `communityAcceptInviteV4` no longer throw a `TypeError` for an invite without an expiration.
- A malformed group metadata answer is a 422 error instead of a status-less one.
- `star` starred only the first of several messages; it now sends one patch per message.
- `getChatId` errors are 400 instead of status-less; the profile picture "no jid" error is 400.
- `newsletterCreate` threw a `TypeError` when the new channel had no picture; optional fields are now optional.
- `newsletterAdminCount` returns a number.
- `isWhatsAppMediaHost` and `extractUrlFromText` no longer throw on a missing value.
- `getPlatformId` and `getCompanionWebClientType` no longer throw for a missing or malformed browser; they fall back to Chrome and `OTHER_WEB_CLIENT`.
- `productUpdate` threw a `TypeError` for an update without images (a price change, for example).
- `productCreate` no longer changes the object passed to it.
- `getCodeFromWSError` threw a `TypeError` for an error with a numeric `code` (a websocket close code); it now returns 500 for it.
- `generateCodeBlockContentV2` (and `sendCodeBlockV2`) ignored the `title` option; it is now shown above the code.
- `generateLinkContentV2` (and `sendLinkV2`) quoted without `stanzaId`, so the quote did not point at its message.
- README: `newsletterMetadata` takes `'jid'`, not `'id'`, and `newsletterSubscribers` returns `{ subscribers }`.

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
