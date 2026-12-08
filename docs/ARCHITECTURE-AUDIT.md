# Architecture Audit: Phase 3

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Audited on 2026-12-08 against `main` at `76ba457` (v2.18.0), with the independence work of PR #35 (`independence/core-seam`, steps 1 to 5) taken into account. This audit changes no code. It records the state of the library, the problems found, and the phased plan that follows from them.

## Scope

1. Files and structure.
2. Every message-sending interface and how it builds its payload.
3. How `sendMessage`, `MessageBuilders`, `Builders` and `messageCompat` relate.
4. Every message type the library actually supports.
5. Every `any` in the TypeScript declarations, and why it is there.
6. The LID/PN TODOs, classified.
7. `package.json`, `exports`, dependencies and `WAProto`.
8. The test suite and the gaps it leaves.

## 1. Files and structure

| Area | Files | Lines | Role |
| --- | --- | --- | --- |
| `src/Socket` | 15 | 9,028 | Socket layers, composed bottom to top: `socket` → `chats` → `groups` → `messages-send` → `messages-recv` → `newsletter` → `business` → `communities` → `index`; plus `message-builders.js` and `Client/` (WebSocket). |
| `src/Utils` | 60 | 14,524 | Message generation, media, auth states, app state, plugins, compat layer, inspector, rich messages, health. |
| `src/WAM` | 4 | 23,017 | Analytics (WAM) definitions; `constants.js` alone is about 22,850 generated lines and 826 KB, 31% of `src/`. |
| `src/Core` | 9 | 1,943 | The only gateway to cryptographic and protocol primitives (PR #35). |
| `src/Signal` | 15 | 1,229 | Signal repository on `libsignal`, LID mapping, sender keys. |
| `src/Builders` | 1 | 1,056 | Fluent builders: `Button`, `ButtonV2`, `Carousel`, `AIRich`. |
| `src/Store`, `WABinary`, `WAUSync`, `Types`, `Defaults` | 48 | 2,329 | In-memory store, binary codec, USync, types, defaults. |

Totals: 148 JavaScript files (53,183 lines) with 148 hand-written `.d.ts` beside them (8,705 lines). The package packs to 576 KB (2.66 MB unpacked, 304 files). The root entry exports 415 names; `docs/FEATURES.md` documents 340 public and 164 internal ones. A live socket carries 199 members.

Findings:
- **S1.** The largest modules carry most of the risk: `messages-recv.js` (about 2,000 lines), `messages-send.js` (1,688), `socket.js`, `chats.js`, `Builders/index.js`, `Utils/messages.js`.
- **S2.** Each socket layer's `.d.ts` repeats the full return type of the layers beneath it (`socket.d.ts` through `index.d.ts`). One signature therefore exists in up to nine copies, and a fix must be made in every copy.
- **S3.** `src/WAM/constants.js` dominates the package size and is generated; it is used only by `sendWAMBuffer`.

## 2. Message-sending interfaces

| Interface | Where | Builds with | Sends with | Returns |
| --- | --- | --- | --- | --- |
| `sendMessage(jid, content, options)` | `Socket/messages-send.js` | `normalizeMessageAliases` → `MessageBuilders.detectType` (eight Neo types) or `generateWAMessage` → `generateWAMessageContent` | `relayMessage` (with label nodes, flags, edit/delete/pin attributes, ack waiting, newsletter rules) | `WAMessage` (the group status story returns its id, see M3) |
| `sendMessage([jids], content)` | same | `MessageBuilders.sendStatusWhatsApp` | `relayMessage` to `status@broadcast` and each chat | varies |
| `relayMessage(jid, message, options)` | `Socket/messages-send.js` | none: takes a finished `proto.Message` | Signal encryption and the stanza | message id |
| `sendAdvancedMessage(jid, spec)` / `sock.messageCompat` | `Utils/message-compat.js` | `buildAdvancedMessage` (21 spec types and aliases) | `sendMessage` for content, `relayMessage` for AI rich | `WAMessage` |
| `sendTable`, `sendTableV2`, `sendList`, `sendCodeBlock(V2)`, `sendLink(V2)`, `sendLatex`, `sendLatexImage`, `sendLatexInlineImage`, `sendRichMessage`, `sendUnifiedResponse` | `Socket/messages-send.js` over `Utils/rich-messages.js` | the `generate*Content` functions | `relayMessage` directly | `{ message, messageId }` |
| `new Button(sock)`, `ButtonV2`, `Carousel`, `AIRich` → `.send(jid)` | `Builders/index.js` | `generateWAMessageFromContent`, `prepareWAMessageMedia` | `client.relayMessage` directly | the relay result |
| `sendStatusMentions` | `Socket/messages-send.js` | `generateWAMessage` | `relayMessage` per chat | `WAMessage` |
| `sendRawMessage`, `sendNode`, `sendPeerDataOperationMessage`, `sendReceipt(s)`, `sendPresenceUpdate` | socket layers | protocol nodes | WebSocket | protocol results |
| Media engine `send`, plugin context | `Utils/media-engine.js`, `Utils/plugins.js` | wraps `sendMessage` | `sendMessage` | `WAMessage` |

## 3. How the message paths relate

```
                 sendAdvancedMessage(spec)            Builders (Button, ButtonV2, Carousel, AIRich)
                          │ buildAdvancedMessage                 │ generateWAMessageFromContent
                          ▼                                      │
 sendMessage(content) ◄── content ─┘                             │
   │ normalizeMessageAliases                                     │
   ├─ MessageBuilders.detectType ─┬─ PAYMENT, PRODUCT, INTERACTIVE(_BUTTONS), CAROUSEL
   │                              │     → generateWAMessageFromContent → applyMessageFlags → relay
   │                              └─ ALBUM, EVENT, POLL_RESULT, GROUP_STORY → handler relays itself
   └─ generateWAMessage → generateWAMessageContent (core Baileys content) → relay
                                                                 │
 send* rich helpers → generate*Content ──────────────────────────┤
                                                                 ▼
                                                           relayMessage → Signal → stanza
```

Findings:
- **M1. Four builders for one job.** Native flow buttons and carousels are built in `MessageBuilders` (inside `sendMessage`), in `Builders` (`Button`, `Carousel`), and in `message-compat` (`interactive`, `carousel`, `list`); AI rich content in `rich-messages` and in `Builders.AIRich`. They share helpers (`native-flow-buttons.js`, `interactive-biz.js`) but each assembles its own payload.
- **M2. Paths that skip `sendMessage` lose its rules.** The `Builders` classes, the rich `send*` helpers and four `MessageBuilders` handlers call `relayMessage` directly, so they skip message flags, label nodes, the pending-ack wait, the newsletter checks and the alias normalisation that `sendMessage` applies.
- **M3. Return shapes differ.** `sendMessage` returns a `WAMessage`, except for the group status story, which returns only the message id; rich helpers return `{ message, messageId }`; builders return the relay result; the compat layer always returns a `WAMessage`.
- **M4. Type detection is order-dependent.** `detectType` checks eight keys in a fixed order before the core content path; content carrying two of them takes the first silently.
- **M5. No single type registry.** The supported types are spread across `generateWAMessageContent` branches, `detectType`, the compat `BUILDERS` table, the builder classes and the rich helpers, so no list says what the library supports.

## 4. Message types the library supports

| Group | Types | Entry points |
| --- | --- | --- |
| Core content | text (with link preview), image, video, audio, voice note (`ptt`), PTV, document, sticker, location, contact(s), reaction, delete, forward, edit, pin, poll (with image options and announcement groups), event, group invite, product, sticker pack, album, share/request phone number, limit sharing, disappearing messages | `sendMessage` |
| Replies and business | button reply, list reply, flow reply, Keep in Chat (keep/undo), payment invitation, invoice, payment request | `sendMessage` (+ aliases `keep`, `paymentInviteServiceType`, `invoiceNote`, `requestPaymentFrom`) |
| Neo interactive | native flow buttons (`interactiveButtons`), `interactiveMessage`, carousel, album array, event message, poll result, group status story, status with mentions | `sendMessage` via `MessageBuilders` |
| Modifiers | viewOnce, ephemeral, mentions, mentionAll, contextInfo, externalAdReply, album parent, association (HD, dual upload, media poll), message flags `spoiler`, `groupStatus`, `isLottie`, `viewOnceV2`, `viewOnceV2Extension`, `interactiveAsTemplate`, `ai`, `secureMetaServiceLabel` | `sendMessage` options and content fields |
| AI rich responses | table (V1/V2), list, code block (V1/V2), link (V1/V2), LaTeX (text, image, inline image), rich sub-messages, unified response | `send*` helpers, `AIRich` builder |
| Compat specs | text, image, video, audio, document, sticker, interactive, list, carousel, poll, location, contact, reaction, album, table, code, raw (+ aliases buttons, contacts, react, voice) | `sendAdvancedMessage` |
| Builders | `Button`, `ButtonV2`, `Carousel`, `AIRich` | fluent API |

Payload snapshots (`test/protocol/snapshots.json`) cover 20 of these; `COMPATIBILITY.md` records live results for 13 and lists the rest as pending.

## 5. `any` in the declarations

124 occurrences, 65 distinct lines. Most come from a few roots repeated by S2:

| Root | Copies | Cause | Fix |
| --- | --- | --- | --- |
| `query(node) => Promise<any>` | 9 | untyped since upstream | `Promise<BinaryNode>` |
| `sendWAMBuffer() => Promise<any>` | 9 | same | `Promise<BinaryNode>` |
| `createBufferedFunction<A extends any[]>` | 9 | generic constraint | `unknown[]` (no change for callers) |
| `groupAcceptInviteV4`, `communityAcceptInviteV4` | 9 | result never typed | the group jid it returns |
| `issuePrivacyTokens`, `newsletterFetchMessages`, `updateBussinesProfile`, `removeCoverPhoto` | 16 | result never typed | the node or the parsed result |
| `Types`: `additionalData`, `update`, `messageStubParameters`, `Product.data` | 4 | upstream shapes | `unknown` or the real shape |
| Utils: inspector params, media-engine callbacks, plugin `TSock = any`, health monitor socket, generics `BufferJSON`, flow-reply `extra` | 22 | flexible inputs | `unknown`, the socket type, or narrow interfaces |

Finding **T1**: fixing about 20 roots removes all 124, but S2 must be solved first, or every fix is made nine times.

## 6. LID/PN TODOs

37 TODOs in `src` (excluding two false positives in `WAM/constants.js`), 15 of them about LID/PN or addressing.

| Class | Where | What is missing |
| --- | --- | --- |
| Missing mapping storage | `messages-recv.js` group notifications (`Store LID MAPPINGS`, `LIDMAPPING SUPPORT`, `HANDLE PARTICIPANT_PN`, `Support PN/LID`); `groups.js` `properly parse LID / PN DATA`; `messages-send.js` USync results (`LID MAP this stuff`) | The PN and LID that the server sends side by side are emitted but not always stored in the LID mapping. |
| Own LID when sending | `Utils/messages.js` (quoted `fromMe` participant, outgoing `participant` in groups and status) | The account's PN is used where a LID-addressed chat expects the LID. |
| Receipts and sender keys | `messages-recv.js` (receipts to LIDs), `messages-send.js` (sender key memory and group addressing mode) | Behaviour in LID-addressed groups is not settled upstream either. |
| Hosted devices and hashes | `decode-wa-message.js` (hosted IDs and devices), `messages-recv.js` (`WAJIDHASH`) | Protocol features not implemented. |
| Not LID/PN | 22 others (USync errors and backoff, history sync, caches, sharp-only images, stub types) | Upstream backlog. |

Finding **R1** (found while building the 3.1 harness; inherited from upstream): `relayMessage` computes the message reporting token over `encodeWAMessage(...)`, which already carries the random padding. The token parser then reads the padding as protobuf fields and gives up whenever they are not valid, so the `<reporting>` node is attached to only a fraction of messages (4 of 30 in a local run). The token belongs over the unpadded message. Fixing it changes the stanza, so it is done with a live check.

Finding **L1**: tests touch LID mapping in three places only; none covers group notifications or LID-addressed groups, so LID/PN work needs fixtures first.

## 7. Package, exports, dependencies and WAProto

| Item | State | Finding |
| --- | --- | --- |
| `engines` | `node >=20.0.0` | **P1.** Node.js 20 reached end of life on 2026-04-30. CI still runs 20, 22 and 24. |
| `preinstall` | runs `engine-requirements.js`, exits on Node < 20 | **P2.** Runs inside every consumer install and fails it; `engines` plus a runtime check is the convention (also noted in the Phase 1 audit). |
| `exports` | `.`, `./WAProto`, `./WAProto/index.js`, `./package.json`, `./src/*` | **P3.** `./src/*` makes every internal file public API. Narrowing it is a breaking change. |
| Root exports | 415 names | **P4.** 164 are documented as internal. |
| Dependencies | 12 runtime, all imported | **P5.** `@whiskeysockets/baileys-core` leaves after independence step 7; `libsignal` is the Signal dependency that step 6 reviews. |
| Peer dependencies | 6, all optional | **P6.** `sharp` is `*`. |
| `WAProto/` | a 4-line shim over `protococktail` | Kept for `baileys/WAProto` imports; removal is a breaking change for later. |
| `files` | `src`, `WAProto`, `engine-requirements.js`, `NOTICE.md`, `CHANGELOG.md` | `README.md` and `LICENSE` are added by npm. |
| Missing fields | `sideEffects`, `funding` | `sideEffects: false` is not safe yet (`Socket/index.js` registers global plugins); to be verified. |

## 8. Tests and gaps

34 suites run in `npm test` (377 checks), plus `test:types` (a compile-only consumer), the protocol snapshot suite, a mock server for socket-level API tests, and the live check (`npm run test:live`, needs paired accounts).

| Gap | Why it matters |
| --- | --- |
| **G1.** No Signal round trip (encrypt on one repository, decrypt on another, 1:1 and group) | Independence step 6 replaces this layer; it needs a safety net first. |
| **G2.** No receive pipeline test (incoming stanza → decrypt → `messages.upsert`) | The receive side is the largest module and has no end-to-end check. |
| **G3.** Payload snapshots for 20 types only | Message unification must not change any payload; every type needs a snapshot before it moves. |
| **G4.** Builders and rich helpers are tested for shape, not for parity with `sendMessage` | M2 cannot be fixed safely without it. |
| **G5.** LID/PN fixtures | L1. |
| **G6.** No performance or memory benchmark | No baseline for regressions (send path, decode, app state, store). |
| **G7.** No install test (GitHub tag, `npm pack` tarball) | `exports` or `files` mistakes reach users. |
| **G8.** No standalone consumer project | `test:types` compiles only; nothing runs the installed package as a user would. |
| **G9.** `npm test` is one long `&&` chain | One suite failing hides the rest; no per-suite timing. |
| **G10.** Upstream compatibility is not checked mechanically | No test compares the public API with `@whiskeysockets/baileys`. |

## Plan

Every phase follows the standing rules: a branch and a pull request, signed NABIL (NEO), `.d.ts` beside every source, every suite in `npm test`, a CHANGELOG entry, and no change to any payload sent to WhatsApp unless a phase says so. Breaking changes are prepared in 2.x behind deprecations and land only in v3.0.0, released on request.

| Phase | Content | Answers | Breaking |
| --- | --- | --- | --- |
| **3.0 Audit** | This document | all | no |
| **3.1 Safety net** | Payload snapshots for every message type (G3); parity tests for Builders, rich helpers and compat against `sendMessage` (G4); Signal round trip (G1); receive pipeline test (G2); suite runner with per-suite results (G9) | G1-G4, G9 | no |
| **3.2 Unified message system** | One type registry for every content kind (M5); `MessageBuilders` handlers, compat specs, `Builders` and rich helpers all produce content that goes through one send pipeline (M1, M2); one return shape, `WAMessage` (M3), with the old shapes kept and deprecated; explicit errors for ambiguous content (M4); `docs/MESSAGES.md` generated from the registry | M1-M5 | no (old shapes deprecated) |
| **3.3 Types** | Socket declarations from one source (S2); remove every `any` by its root (T1); `test:types` extended to the unified API | S2, T1 | no |
| **3.4 LID/PN and protocol fixes** | Fixtures first (G5), then mapping storage from group notifications, USync and group metadata; own LID when sending in LID chats; each TODO closed or documented as upstream; the reporting token over the unpadded message (R1), with a live check | L1, R1 | no |
| **3.5 Packaging** | `preinstall` replaced by a runtime check (P2); `sharp` range (P6); `exports` mapped to documented subpaths with `./src/*` deprecated (P3, P4); `engines` raised for v3 (P1); install test from a tarball and a GitHub tag in CI (G7) | P1-P6, G7 | in v3 only |
| **3.6 Stability** | Baileys compatibility check (G10), media matrix, LID/PN, performance and memory benchmarks with stored baselines (G6) | G6, G10 | no |
| **3.7 Standalone project** | A new consumer project that installs the package from GitHub and from the tarball, and runs every message type through a mock server and, on request, the live check (G8) | G8 | no |

The independence track (PR #35: step 6 Signal, step 7 removal of `@whiskeysockets/baileys-core`) continues alongside and uses the 3.1 Signal tests before step 6 starts.
