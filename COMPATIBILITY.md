# Compatibility

Baileys-Neo
Copyright (C) 2026 NABIL (NEO). Maintained by NABIL (NEO).

This document states, for every message feature, how it is verified and the known limits of where WhatsApp renders it. WhatsApp changes its clients without notice, so it is kept as a living record.

## How to read it

| Column | Meaning |
| --- | --- |
| **Payload** | Built through the real builders, round-tripped through the bundled WAProto with no dropped field, and matched against a recorded shape snapshot (`test/protocol/snapshots.json`). Every row passes. |
| **Live** | Sent to WhatsApp servers by the live check (`npm run test:live`). Recorded as the date, the WhatsApp Web version and the furthest status reached (`server ack`, `delivered`, `received`). Features marked ◎ also need their display confirmed on the receiving phone; the entry then ends with `displayed` or `not displayed` and the client. A payload that builds is not proof that WhatsApp accepts or displays it: until this column is filled, a feature is unverified. |
| **Renders on** | Known client limits. "All" means every current official client: Android, iOS, Web and Desktop. |

Live results are only recorded from real runs. A row marked *pending* has not been run against WhatsApp yet; it is not a claim that the feature fails.

## Protocol watch

WhatsApp changes its protocol without notice. Three checks guard against silent breakage:

| Check | What it catches | Where |
| --- | --- | --- |
| Payload snapshots | A builder change that alters the payload a feature sends (field added, removed or retyped) | `npm test` (`test/protocol-compat.test.mjs`); record a deliberate change with `npm run protocol:update` |
| Dropped fields | A field the bundled WAProto does not know, which protobuf would silently discard | Same suite |
| Send paths | Any change in what a send path delivers: the decrypted payload shape, the stanza around it, or the return value, for 64 paths through the real Signal pipeline | `npm test` (`test/message-pipeline.test.mjs`); `npm run protocol:update` records it |
| Version drift | A newer WhatsApp Web version than the one bundled in `src/Defaults` | `npm run protocol:drift`; weekly in the **Protocol watch** workflow |
| Stanza attributes | Attributes WhatsApp expects beside a payload (for example `edit="7"` when a sender releases a keep) | Same suite |

### Handling a drift warning

A drift warning is a signal to review, never an automatic update. Protocol watch does not change the code; it opens (or updates) one issue labelled `protocol-drift`. The bundled version changes only through a pull request that:

1. Reads the changes between the two versions where they are known (other forks, WAProto updates).
2. Runs the full live check with the new version (`version: [...]` in the socket config) on the test accounts, including every ◎ feature.
3. Records the results in this file and updates `src/Defaults` and, when payloads change on purpose, the snapshots (`npm run protocol:update`).
4. Passes CI. `main` is protected: nothing merges without the required checks.

Until then, consumers who need the newest version can pass it themselves with `fetchLatestWaWebVersion()`; that choice stays theirs.

## API and media stability checks

`test/baileys-compat.test.mjs` compares the complete runtime export surface and JavaScript value kinds with the exact `@whiskeysockets/baileys` release pinned in `devDependencies`. The upstream package is a test fixture only; it is not installed by consumers as a runtime dependency. Updating the upstream pin is an explicit compatibility review, not an automatic update.

`test/media-matrix.test.mjs` runs each supported encrypted-upload path through the real media preparation code and checks the media key, both SHA-256 digests, file length, media type and output protobuf. The matrix covers image, video, audio, voice note, sticker and document. Newsletter upload and source handling (buffer, data URL, URL, file and stream) are covered by `test/newsletter-media.test.mjs`, `test/media-api.test.mjs` and `test/media-engine.test.mjs`. Payload construction is not a live-delivery or client-rendering guarantee; those results remain recorded separately above.

`test/lid-pn-stability.test.mjs` checks private and group message envelopes under both LID and PN addressing, verifies alternate-identity fields remain on the decoded message key, and checks that known PN senders resolve to the LID used by Signal.

`npm run benchmark:stability` compares message construction, protobuf decode, app-state LTHash, bounded store upserts and retained memory with `benchmarks/stability-baseline.json`. The checked-in baseline is a reference, and CI allows up to 6x variance across Node versions and hosted runners. Refresh it deliberately with `npm run benchmark:stability:update` after reviewing a benchmark change; include the refreshed file and explanation in the same pull request.

## Live verification priority

These features carry the highest risk that a correct payload is still refused or shown as unsupported. They are checked first and marked ◎ below.

| Feature | Live check name | What to confirm on the phone |
| --- | --- | --- |
| AI rich responses | `ai rich: table`, `ai rich: code block` | Table and code render as rich content, not as plain or unsupported text |
| Native flow | `native flow` | Button visible and tappable; the tap arrives as a reply |
| Carousel | `carousel` | Cards swipe; each card's button works |
| Payment messages | `payment invitation`, `invoice` (`NEO_LIVE_PAYMENTS=1`) | Shown on a payments-enabled account; placeholder elsewhere |
| Keep in Chat | `keep in chat`, `keep in chat (undo)` (`NEO_LIVE_KEEP_JID`) | Bookmark icon appears, then clears on undo |
| Interactive as template | `interactive as template` | Button visible on Android, iOS and Web |

Set `NEO_LIVE_GROUP_JID` to repeat them in a test group, since some interactive formats behave differently in groups. Run only these with `NEO_LIVE_ONLY="ai rich: table,ai rich: code block,native flow,carousel,interactive as template"`.

## Standard messages

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| Text, mentions, mention all | `text`, `mentions`, `mentionAll` | Yes | 2026-12-08, 2.3000.1057620564, received, displayed (Android) | All |
| Image, video, audio, voice note, sticker, document | `image`, `video`, `audio`, `sticker`, `document` | Yes | pending | All |
| Location, contact, reaction | `location`, `contacts`, `react` | Yes | 2026-12-08, 2.3000.1057620564, server ack (`react` only; location and contact pending) | All |
| Poll | `poll` | Yes | 2026-12-08, 2.3000.1057620564, delivered, displayed (Android) | All |
| Edit, delete, pin | `edit`, `delete`, `pin` | Yes | pending | All |
| Disappearing messages | `disappearingMessagesInChat`, `ephemeral` | Yes | 2026-12-08, 2.3000.1057620564, delivered, displayed (Android, `ephemeral`) | All |
| ◎ Keep in Chat | `keepInChat`, `undo` | Yes | pending | Chats with disappearing messages only. Sent with `decrypt-fail="hide"`; releasing a keep on one's own message adds `edit="7"`, as WhatsApp Web does |
| View once (v1, v2, v2 extension) | `viewOnce`, `viewOnceV2`, `viewOnceV2Extension` | Yes | pending | Mobile clients open view-once media; Web and Desktop show a placeholder |
| Spoiler | `spoiler` | Yes | pending | Recent clients; older ones show the content as unsupported |
| AI icon | `ai` | Yes | pending | Private chats only |

## Interactive messages

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| ◎ Native flow buttons (quick reply, URL, copy, call) | `interactiveButtons`, `interactiveMessage` | Yes | 2026-12-08, 2.3000.1057620564, received, displayed with quick reply button (Android) | Rendering of interactive messages from non-business accounts varies by client and region |
| List (single select) | `interactiveMessage` | Yes | pending | Same as native flow buttons |
| ◎ Carousel | `interactiveMessage.carouselMessage` | Yes | 2026-12-08, 2.3000.1057620564, received, displayed with image cards (Android, v2.16.1: two image cards, each with a Select button; tapping it sends the reply). Cards without a media header: received, shown as an empty bubble on the sender's phone; use image or video headers. Before v2.16.1 no carousel was displayed, because no `<biz>` node was attached | Mobile clients; every card needs an image or video header |
| ◎ Interactive as template | `interactiveAsTemplate` | Yes | 2026-12-08, 2.3000.1057620564, received (`templateMessage`), not displayed: the sender's phone (WhatsApp Business, Android) shows "your version of WhatsApp doesn't support it" | Template messages are displayed only when sent through the WhatsApp Business API; from a linked device use native flow buttons |
| Album | `album` | Yes | pending | All |
| Event | `event` | Yes | pending | All |
| Sticker pack | `makeStickerPack` | Yes | pending | Recent mobile clients |
| Group status | `groupStatus` | Yes | pending | Recent clients |
| ◎ AI rich responses (tables, code, lists, links) | `AIRich`, rich content | Yes | 2026-12-08, 2.3000.1057620564, received, displayed (Android: table, code block) | Recent clients |
| Replies to interactive messages | `flowReply`, `buttonReply`, `listReply`, `parseFlowReply` | Yes | 2026-12-08, 2.3000.1057620564, received, not displayed (Android: "update WhatsApp" placeholder; the sender's own phone shows plain text "Ping") | Read on every client; sending replies is for tests and bot-to-bot flows |

## Commerce and payments

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| Product | `productMessage` | Yes | pending | All; the product must exist in the sender's catalog for checkout |
| Payment request | `requestPaymentMessage`, `requestPaymentFrom` | Yes | pending | Accounts with WhatsApp payments active (UPI India, PIX Brazil) |
| ◎ Payment invitation | `paymentInvite`, `paymentInviteServiceType` | Yes | pending | Same as payment request |
| ◎ Invoice | `invoice`, `invoiceNote` | Yes | pending | Same as payment request; other clients show an unsupported-message placeholder |
| ◎ Payment request (socket method) | `sock.requestPayment` | Yes | pending | Same as payment request |
| ◎ Payment | `sock.sendPayment` (`sendPaymentMessage`) | Yes | pending | Same as payment request |
| ◎ Decline / cancel a request | `sock.declinePaymentRequest`, `sock.cancelPaymentRequest` | Yes | pending | Same as payment request |
| ◎ Payment invitation (socket method) | `sock.sendPaymentInvite` | Yes | pending | Same as payment request |

`getPaymentSupport(service)` returns the known regions and status of each payment service.

## Auth states

| Store | Encryption at rest | Cross-process safe | Notes |
| --- | --- | --- | --- |
| `useMultiFileAuthState` | Yes (`encryptionKey`) | No | One file per key; development and migrations |
| `useSingleFileAuthState` | Yes (`encryptionKey`) | No | One file, debounced atomic writes |
| `useSqliteAuthState` | Yes (`encryptionKey`) | Yes | Recommended for production; Node 22.13+, Bun, or `better-sqlite3` |

## Runtime

| Runtime | Status |
| --- | --- |
| Node.js 20 to 22.12 | Supported; SQLite auth state needs `npm install better-sqlite3` (not installed with the library) |
| Node.js 22, 24 | Supported; tested in CI |
| Bun | SQLite auth state through `bun:sqlite` |

## Parity with other forks

Features studied from [itsliaaa/baileys](https://github.com/itsliaaa/baileys) and how they are carried in Baileys-Neo. Implementations are Baileys-Neo's own; the content names of that fork are accepted as aliases so existing code keeps working.

| Feature | Baileys-Neo | Status |
| --- | --- | --- |
| Keep chat (`keep`, `type`) | `keepInChat`, alias accepted | Ported |
| Invite payment (`paymentInviteServiceType`) | `paymentInvite`, alias accepted | Ported |
| Invoice (`invoiceNote`) | `invoice` with attachment upload, alias accepted | Ported |
| Request payment (`requestPaymentFrom`) | `requestPaymentMessage`, alias accepted | Ported |
| Flow reply (`flowReply` with `paramsJson`) | `flowReply`, both shapes accepted | Ported |
| Ephemeral wrapper (`ephemeral`) | `ephemeral` | Ported |
| AI icon (`ai`) | `ai` | Already present |
| Find user id (`findUserId`) | `sock.findUserId` | Ported |
| Custom pairing code | `requestPairingCode(phone, code)` | Already present |
| Secure meta service label, spoiler, lottie, view once v2 | Message flags | Already present |
| Raw messages (`raw`) | Not ported | By design: arbitrary protocol payloads are an abuse vector |
| Hydrated template buttons (`templateButtons`) | Not ported | Legacy format; use native flow buttons or `interactiveAsTemplate` |
| Order message (`orderText`) | Not ported | Planned |

## Recording a live result

1. Pair two dedicated test accounts (sender and receiver) into encrypted single-file sessions: `NEO_PAIR_FILE=./sender.json NEO_PAIR_PHONE=2126xxxxxxxx npm run live:pair`. Without `NEO_PAIR_FILE` the session goes to `./live-<phone>.json`; an existing file is never overwritten or opened with a new key, and a failed pairing leaves no file behind. The key is printed once, after pairing succeeds.
2. Run `npm run test:live` with `NEO_LIVE_SESSION` and `NEO_LIVE_RECEIVER_SESSION` (or the **Live WhatsApp check** workflow, which keeps the JSON report as an artifact).
3. Each feature is reported as `received` (the receiver got the expected message type), `delivered`, `server ack`, `sent` or `fail`; rows marked `visual` need the phone check above.
4. Replace *pending* with the date, the WhatsApp Web version and the status, for example `2026-12-07, 2.3000.x, received, displayed (Android)`.
5. A `fail` or `not displayed` result is recorded too, with the client, and opens an issue.
