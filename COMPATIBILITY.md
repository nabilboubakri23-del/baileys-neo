# Compatibility

Baileys-Neo
Copyright (C) 2026 NABIL (NEO). Maintained by NABIL.

This document states, for every message feature, how it is verified and the known limits of where WhatsApp renders it. WhatsApp changes its clients without notice, so it is kept as a living record.

## How to read it

| Column | Meaning |
| --- | --- |
| **Payload** | Built through the real builders, round-tripped through the bundled WAProto with no dropped field, and matched against a recorded shape snapshot (`test/protocol/snapshots.json`). Every row passes. |
| **Live** | Sent to WhatsApp servers by the live check (`npm run test:live`) and acknowledged. The result is recorded with the date and the WhatsApp Web version the socket reported. |
| **Renders on** | Known client limits. "All" means every current official client: Android, iOS, Web and Desktop. |

Live results are only recorded from real runs. A row marked *pending* has not been run against WhatsApp yet; it is not a claim that the feature fails.

## Protocol watch

WhatsApp changes its protocol without notice. Three checks guard against silent breakage:

| Check | What it catches | Where |
| --- | --- | --- |
| Payload snapshots | A builder change that alters the payload a feature sends (field added, removed or retyped) | `npm test` (`test/protocol-compat.test.mjs`); record a deliberate change with `npm run protocol:update` |
| Dropped fields | A field the bundled WAProto does not know, which protobuf would silently discard | Same suite |
| Version drift | A newer WhatsApp Web version than the one bundled in `src/Defaults` | `npm run protocol:drift`; weekly in the **Protocol watch** workflow |
| Stanza attributes | Attributes WhatsApp expects beside a payload (for example `edit="7"` when a sender releases a keep) | Same suite |

When drift is reported, run the live check against the new version before updating `src/Defaults` and the snapshots.

## Standard messages

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| Text, mentions, mention all | `text`, `mentions`, `mentionAll` | Yes | pending | All |
| Image, video, audio, voice note, sticker, document | `image`, `video`, `audio`, `sticker`, `document` | Yes | pending | All |
| Location, contact, reaction | `location`, `contacts`, `react` | Yes | pending | All |
| Poll | `poll` | Yes | pending | All |
| Edit, delete, pin | `edit`, `delete`, `pin` | Yes | pending | All |
| Disappearing messages | `disappearingMessagesInChat`, `ephemeral` | Yes | pending | All |
| Keep in Chat | `keepInChat`, `undo` | Yes | pending | Chats with disappearing messages only. Sent with `decrypt-fail="hide"`; releasing a keep on one's own message adds `edit="7"`, as WhatsApp Web does |
| View once (v1, v2, v2 extension) | `viewOnce`, `viewOnceV2`, `viewOnceV2Extension` | Yes | pending | Mobile clients open view-once media; Web and Desktop show a placeholder |
| Spoiler | `spoiler` | Yes | pending | Recent clients; older ones show the content as unsupported |
| AI icon | `ai` | Yes | pending | Private chats only |

## Interactive messages

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| Native flow buttons (quick reply, URL, copy, call) | `interactiveButtons`, `interactiveMessage` | Yes | pending | Rendering of interactive messages from non-business accounts varies by client and region |
| List (single select) | `interactiveMessage` | Yes | pending | Same as native flow buttons |
| Carousel | `interactiveMessage.carouselMessage` | Yes | pending | Mobile clients |
| Interactive as template | `interactiveAsTemplate` | Yes | pending | Same as native flow buttons |
| Album | `album` | Yes | pending | All |
| Event | `event` | Yes | pending | All |
| Sticker pack | `makeStickerPack` | Yes | pending | Recent mobile clients |
| Group status | `groupStatus` | Yes | pending | Recent clients |
| AI rich responses (tables, code, lists, links) | `AIRich`, rich content | Yes | pending | Recent clients |
| Replies to interactive messages | `flowReply`, `buttonReply`, `listReply`, `parseFlowReply` | Yes | pending | Read on every client; sending replies is for tests and bot-to-bot flows |

## Commerce and payments

| Feature | API | Payload | Live | Renders on |
| --- | --- | --- | --- | --- |
| Product | `productMessage` | Yes | pending | All; the product must exist in the sender's catalog for checkout |
| Payment request | `requestPaymentMessage`, `requestPaymentFrom` | Yes | pending | Accounts with WhatsApp payments active (UPI India, PIX Brazil) |
| Payment invitation | `paymentInvite`, `paymentInviteServiceType` | Yes | pending | Same as payment request |
| Invoice | `invoice`, `invoiceNote` | Yes | pending | Same as payment request; other clients show an unsupported-message placeholder |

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
| Node.js 20 | Supported; SQLite auth state needs `better-sqlite3` |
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

1. Pair two dedicated test accounts (sender and receiver) into encrypted single-file sessions: `NEO_PAIR_FILE=./sender.json NEO_PAIR_PHONE=2126xxxxxxxx npm run live:pair`.
2. Run `npm run test:live` with `NEO_LIVE_SESSION` and `NEO_LIVE_RECEIVER_SESSION` (or the **Live WhatsApp check** workflow, which keeps the JSON report as an artifact).
3. Each feature is reported as `received` (the receiver got the expected message type), `delivered`, `server ack`, `sent` or `fail`.
4. Replace *pending* with the date, the WhatsApp Web version and the status, for example `2026-12-07, 2.3000.x, received`.
