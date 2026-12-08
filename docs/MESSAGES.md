# Messages

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Generated from `src/Utils/message-types.js` by `node scripts/generate-message-docs.mjs`; do not edit by hand.

## How a message is sent

Two relay steps, with the same label nodes, own-message event (`emitOwnEvents`) and `WAMessage` result: core content keeps its relay inside `sendMessage`, which adds the edit, delete, pin, poll and event stanza attributes; everything else ends in `sendPreparedMessage`.

| Entry point | Builds with | Relays through |
| --- | --- | --- |
| `sendMessage` core content | `generateWAMessageContent` | its own relay (stanza attributes) → `relayMessage` |
| `sendMessage` Neo content | the Neo handler | `sendPreparedMessage` → `relayMessage` |
| `sendAdvancedMessage` | the spec builder | `sendMessage`, or `sendPreparedMessage` for AI rich |
| AI rich helpers (`sendTable`, `sendList`, ...) | `generate*Content` | `sendPreparedMessage` → `relayMessage` |
| `Button`, `ButtonV2`, `Carousel`, `AIRich` | the builder | `sendPreparedMessage` → `relayMessage` |
| status (`sendMessage([jids])`, `sendStatusMentions`) | `generateWAMessage` | `sendPreparedMessage` → `relayMessage` |

## Message types

`sendMessage` checks these in order and sends the first one the content names. Content that names two types logs a warning (Neo handlers read the other fields themselves, so they do not).

| # | Type | Content key | Kind | Becomes | Also reached by |
| --- | --- | --- | --- | --- | --- |
| 1 | requestPayment | `requestPaymentMessage` | Neo handler (checked first) | requestPaymentMessage | requestPaymentFrom alias |
| 2 | productCard | `productMessage` | Neo handler (checked first) | interactiveMessage.header.productMessage |  |
| 3 | nativeFlowButtons | `interactiveButtons` | Neo handler (checked first) | interactiveMessage.nativeFlowMessage | sendAdvancedMessage interactive / list; Button builder |
| 4 | carousel | `interactiveMessage.carouselMessage` | Neo handler (checked first) | interactiveMessage.carouselMessage | sendAdvancedMessage carousel; Carousel builder |
| 5 | interactive | `interactiveMessage` | Neo handler (checked first) | interactiveMessage |  |
| 6 | albumArray | `album[]` | Neo handler (checked first) | albumMessage + one message per item | sendAdvancedMessage album |
| 7 | eventMessage | `eventMessage` | Neo handler (checked first) | eventMessage (view once) |  |
| 8 | pollResult | `pollResultMessage` | Neo handler (checked first) | pollResultSnapshotMessage |  |
| 9 | groupStory | `groupStatusMessage` | Neo handler (checked first) | groupStatusMessageV2 |  |
| 10 | text | `text` | Core content | extendedTextMessage | sendAdvancedMessage text |
| 11 | contacts | `contacts` | Core content | contactMessage / contactsArrayMessage | sendAdvancedMessage contact |
| 12 | location | `location` | Core content | locationMessage | sendAdvancedMessage location |
| 13 | reaction | `react` | Core content | reactionMessage | sendAdvancedMessage reaction |
| 14 | delete | `delete` | Core content | protocolMessage REVOKE |  |
| 15 | forward | `forward` | Core content | the forwarded message |  |
| 16 | disappearingMessages | `disappearingMessagesInChat` | Core content | protocolMessage EPHEMERAL_SETTING (groups: a group setting) |  |
| 17 | groupInvite | `groupInvite` | Core content | groupInviteMessage |  |
| 18 | keepInChat | `keepInChat` | Core content | keepInChatMessage | keep alias |
| 19 | paymentInvite | `paymentInvite` | Core content | paymentInviteMessage | paymentInviteServiceType alias |
| 20 | invoice | `invoice` | Core content | invoiceMessage | invoiceNote alias |
| 21 | flowReply | `flowReply` | Reply | interactiveResponseMessage / buttonsResponseMessage / listResponseMessage |  |
| 22 | pin | `pin` | Core content | pinInChatMessage |  |
| 23 | buttonReply | `buttonReply` | Reply | buttonsResponseMessage / templateButtonReplyMessage |  |
| 24 | ptv | `ptv` | Core content | ptvMessage |  |
| 25 | product | `product` | Core content | productMessage |  |
| 26 | listReply | `listReply` | Reply | listResponseMessage |  |
| 27 | event | `event` | Core content | eventMessage |  |
| 28 | poll | `poll` | Core content | pollCreationMessage (V1 to V3) | sendAdvancedMessage poll |
| 29 | stickerPack | `stickerPack` | Core content | stickerPackMessage |  |
| 30 | album | `album` | Core content | albumMessage |  |
| 31 | sharePhoneNumber | `sharePhoneNumber` | Core content | protocolMessage SHARE_PHONE_NUMBER |  |
| 32 | requestPhoneNumber | `requestPhoneNumber` | Core content | requestPhoneNumberMessage |  |
| 33 | limitSharing | `limitSharing` | Core content | protocolMessage LIMIT_SHARING |  |
| 34 | image | `image` | Media | imageMessage | sendAdvancedMessage image |
| 35 | video | `video` | Media | videoMessage | sendAdvancedMessage video |
| 36 | audio | `audio` | Media | audioMessage (ptt: voice note) | sendAdvancedMessage audio / voice |
| 37 | document | `document` | Media | documentMessage | sendAdvancedMessage document |
| 38 | sticker | `sticker` | Media | stickerMessage | sendAdvancedMessage sticker |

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
