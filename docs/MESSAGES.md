# Messages

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Generated from `src/Utils/message-types.js` by `node scripts/generate-message-docs.mjs`; do not edit by hand.

## How a message is sent

Two relay steps, with the same label nodes, own-message event (`emitOwnEvents`) and `WAMessage` result: core content keeps its relay inside `sendMessage`, which adds the edit, delete, pin, poll and event stanza attributes; everything else ends in `sendPreparedMessage`.

| Entry point | Builds with | Relays through |
| --- | --- | --- |
| `sendMessage` core content | `generateWAMessageContent` | its own relay (stanza attributes) → `relayMessage` |
| `sendMessage` Neo content | the Neo handler | `sendPreparedMessage` → `relayMessage` |
| `Rich.*` content | the spec builder (validated types) | `sendMessage` |
| `sendAdvancedMessage` (deprecated) | the same spec builder | `sendMessage` |
| AI rich helpers (`sendTable`, `sendList`, ...) | `generate*Content` | `sendPreparedMessage` → `relayMessage` |
| `Button`, `ButtonV2`, `Carousel`, `AIRich` (deprecated) | the builder | `sendPreparedMessage` → `relayMessage` |
| status (`sendMessage([jids])`, `sendStatusMentions`) | `generateWAMessage` | `sendPreparedMessage` → `relayMessage` |

## Message types

`sendMessage` checks these in order and sends the first one the content names. Content that names two types logs a warning (Neo handlers read the other fields themselves, so they do not).

| # | Type | Content key | Kind | Rich | Becomes | Also reached by |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | requestPayment | `requestPaymentMessage` | Neo handler (checked first) | `Rich.requestPayment` | requestPaymentMessage | requestPaymentFrom alias |
| 2 | productCard | `productMessage` | Neo handler (checked first) | `Rich.productCard` | interactiveMessage.header.productMessage |  |
| 3 | nativeFlowButtons | `interactiveButtons` | Neo handler (checked first) | `Rich.buttons`, `Rich.list` | interactiveMessage.nativeFlowMessage | sendAdvancedMessage interactive / list; Button builder |
| 4 | carousel | `interactiveMessage.carouselMessage` | Neo handler (checked first) | `Rich.carousel` | interactiveMessage.carouselMessage | sendAdvancedMessage carousel; Carousel builder |
| 5 | interactive | `interactiveMessage` | Neo handler (checked first) | `Rich.interactive` | interactiveMessage |  |
| 6 | albumArray | `album[]` | Neo handler (checked first) | `Rich.album` | albumMessage + one message per item | sendAdvancedMessage album |
| 7 | eventMessage | `eventMessage` | Neo handler (checked first) | `Rich.eventMessage` | eventMessage (view once) |  |
| 8 | pollResult | `pollResultMessage` | Neo handler (checked first) | `Rich.pollResult` | pollResultSnapshotMessage |  |
| 9 | groupStory | `groupStatusMessage` | Neo handler (checked first) | `Rich.groupStory` | groupStatusMessageV2 |  |
| 10 | aiRich | `aiRich` | Neo handler (checked first) | `Rich.ai.*` | botForwardedMessage (AI rich response) | sendAdvancedMessage table / code; AI rich helpers |
| 11 | text | `text` | Core content | `Rich.text` | extendedTextMessage | sendAdvancedMessage text |
| 12 | contacts | `contacts` | Core content | `Rich.contact` | contactMessage / contactsArrayMessage | sendAdvancedMessage contact |
| 13 | location | `location` | Core content | `Rich.location` | locationMessage | sendAdvancedMessage location |
| 14 | reaction | `react` | Core content | `Rich.reaction` | reactionMessage | sendAdvancedMessage reaction |
| 15 | delete | `delete` | Core content | `Rich.delete` | protocolMessage REVOKE |  |
| 16 | forward | `forward` | Core content | `Rich.forward` | the forwarded message |  |
| 17 | disappearingMessages | `disappearingMessagesInChat` | Core content | `Rich.disappearing` | protocolMessage EPHEMERAL_SETTING (groups: a group setting) |  |
| 18 | groupInvite | `groupInvite` | Core content | `Rich.groupInvite` | groupInviteMessage |  |
| 19 | keepInChat | `keepInChat` | Core content | `Rich.keepInChat` | keepInChatMessage | keep alias |
| 20 | paymentInvite | `paymentInvite` | Core content | `Rich.paymentInvite` | paymentInviteMessage | paymentInviteServiceType alias |
| 21 | invoice | `invoice` | Core content | `Rich.invoice` | invoiceMessage | invoiceNote alias |
| 22 | flowReply | `flowReply` | Reply | `Rich.flowReply` | interactiveResponseMessage / buttonsResponseMessage / listResponseMessage |  |
| 23 | pin | `pin` | Core content | `Rich.pin` | pinInChatMessage |  |
| 24 | buttonReply | `buttonReply` | Reply | `Rich.buttonReply` | buttonsResponseMessage / templateButtonReplyMessage |  |
| 25 | ptv | `ptv` | Core content | `Rich.ptv` | ptvMessage |  |
| 26 | product | `product` | Core content | `Rich.product` | productMessage |  |
| 27 | listReply | `listReply` | Reply | `Rich.listReply` | listResponseMessage |  |
| 28 | event | `event` | Core content | `Rich.event` | eventMessage |  |
| 29 | poll | `poll` | Core content | `Rich.poll` | pollCreationMessage (V1 to V3) | sendAdvancedMessage poll |
| 30 | stickerPack | `stickerPack` | Core content | `Rich.stickerPack` | stickerPackMessage |  |
| 31 | album | `album` | Core content | `Rich.albumParent` | albumMessage |  |
| 32 | sharePhoneNumber | `sharePhoneNumber` | Core content | `Rich.sharePhoneNumber` | protocolMessage SHARE_PHONE_NUMBER |  |
| 33 | requestPhoneNumber | `requestPhoneNumber` | Core content | `Rich.requestPhoneNumber` | requestPhoneNumberMessage |  |
| 34 | limitSharing | `limitSharing` | Core content | `Rich.limitSharing` | protocolMessage LIMIT_SHARING |  |
| 35 | image | `image` | Media | `Rich.image` | imageMessage | sendAdvancedMessage image |
| 36 | video | `video` | Media | `Rich.video` | videoMessage | sendAdvancedMessage video |
| 37 | audio | `audio` | Media | `Rich.audio`, `Rich.voice` | audioMessage (ptt: voice note) | sendAdvancedMessage audio / voice |
| 38 | document | `document` | Media | `Rich.document` | documentMessage | sendAdvancedMessage document |
| 39 | sticker | `sticker` | Media | `Rich.sticker` | stickerMessage | sendAdvancedMessage sticker |

## Modifiers

Fields that change how any type is sent.

| Modifier | Content key | Effect |
| --- | --- | --- |
| viewOnce | `viewOnce` | viewOnceMessage wrapper |
| ephemeral | `ephemeral` | ephemeralMessage wrapper |
| mentions | `mentions` | contextInfo.mentionedJid |
| mentionAll | `mentionAll` | contextInfo.nonJidMentions |
| edit | `edit` | protocolMessage MESSAGE_EDIT |
| contextInfo | `contextInfo` | contextInfo of the message |
| albumParentKey | `albumParentKey` | messageContextInfo.messageAssociation |
| association | `association` | messageContextInfo.messageAssociation (HD, dual upload, media poll) |
| flags | `spoiler`, `groupStatus`, `isLottie`, `viewOnceV2`, `viewOnceV2Extension`, `interactiveAsTemplate` | wrappers and contextInfo flags (Utils/message-flags.js) |
| labels | `ai`, `secureMetaServiceLabel` | stanza nodes (Utils/message-labels.js) |

## Other entry points

| Entry point | Call | Sends |
| --- | --- | --- |
| sendAdvancedMessage | spec.type | sendMessage content, or an AI rich response |
| AI rich helpers | sendTable, sendTableV2, sendList, sendCodeBlock(V2), sendLink(V2), sendLatex, sendLatexImage, sendLatexInlineImage, sendRichMessage, sendUnifiedResponse | botForwardedMessage (AI rich response) |
| builders | Button, ButtonV2, Carousel, AIRich | interactiveMessage, buttonsMessage, carousel, AI rich response |
| status | sendMessage([jids], content), sendStatusMentions | status@broadcast message + statusMentionMessage per chat |
| sendPreparedMessage | a proto message or a WAMessage | relayed as given |

## Return values

Every entry point resolves to the sent `WAMessage`, with two exceptions kept for compatibility until v3: a group status (`groupStatusMessage`) and `AIRich.send` resolve to the message id. The AI rich helpers also keep `messageId` on the `WAMessage` they return (deprecated; use `key.id`).

## Verification

`test/message-pipeline.test.mjs` sends every entry point through the real Signal pipeline to a peer and compares what the peer decrypts, the stanza and the return value with `test/protocol/send-paths.json`.
