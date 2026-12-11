# Feature Inventory

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Every public function and constant of Baileys-Neo, by category. The Phase 2 baseline (2026-12-08, v2.17.0) had 57 of 340 APIs complete; Phase 2 reviewed every category and all 340 were complete; Phase 3.2 added the single send step and the message type registry, Phase 3.4 the LID / phone number pair helpers, Phase 3.5 the Node.js version check, Phase 3.8 `Rich` (352), and Rift, the library's error system (355; v3 adds code families, server codes, `operation` and `field`, `toResponse`, `wrap`, `assert` and `fromJSON` as members of `Rift`). `test/feature-inventory.test.mjs` fails when an export is added without being listed, when a listed name no longer exists, or when an API of a category is missing from its reference page or its tests.

## When a feature is complete

A feature is complete only when all of these hold. Having a function is not enough.

| Criterion | Meaning |
| --- | --- |
| Documented | The category's reference page in [`docs/api/`](api/README.md) explains what it does, its parameters, what it returns, and the errors it throws. |
| Tested | `npm test` exercises its normal behaviour and its errors. |
| Errors defined | Failures are Rift errors with the codes in [Errors](api/errors.md); nothing fails silently. |
| Live | Where the result shows on a phone, the live check records it in COMPATIBILITY.md. |

Every category has a reference page and a test suite, named under its heading. A new API is complete only when it is added to both. Message types sent through `sendMessage` (text, media, polls, buttons, payments and the rest) are tracked payload by payload in [COMPATIBILITY.md](../COMPATIBILITY.md).

## Summary

| Category | Scope | APIs | Complete | Partial | Gap |
| --- | --- | --- | --- | --- | --- |
| Connection | Socket lifecycle, pairing, reconnection and session events | 27 | 27 | 0 | 0 |
| Authentication | Auth states, credentials, encryption at rest, migration | 13 | 13 | 0 | 0 |
| Messaging | Sending, receiving, receipts, presence, polls, edits, Keep in Chat, message types | 51 | 51 | 0 | 0 |
| Rich | Building every message type | 1 | 1 | 0 | 0 |
| Errors | Rift: codes, retry advice, account, disconnect reason, colored output | 3 | 3 | 0 | 0 |
| Interactive | Native flow, lists, carousels, flow replies, AI rich responses, payments | 62 | 62 | 0 | 0 |
| Media | Upload, download, thumbnails, stickers (packs, sound and premium), albums, FFmpeg, link previews | 49 | 49 | 0 | 0 |
| Groups | Groups and communities, LID / phone number pairs | 45 | 45 | 0 | 0 |
| AI Groups | Groups that host an AI bot participant: create, metadata, add and remove bots | 14 | 14 | 0 | 0 |
| Interop | WhatsApp's bridge to third-party messaging services: integrators, opt-in, resolution, privacy | 19 | 19 | 0 | 0 |
| Usernames | Usernames: check, claim, delete, pin and look up through USync | 13 | 13 | 0 | 0 |
| iOS interactive compatibility | Readable fallbacks for interactive buttons on iPhone-paired accounts | 8 | 8 | 0 | 0 |
| Group and channel status | Stories posted into a group or to a channel, and incoming channel statuses | 6 | 6 | 0 | 0 |
| Chat wallpaper and themes | Per-chat colour themes and wallpapers (presets, colour, picture, reset) | 6 | 6 | 0 | 0 |
| HD dual upload and image polls | HD dual upload of pictures and videos, and polls with image options | 4 | 4 | 0 | 0 |
| View-once | Recovery of view-once media from its keys or a copy from the sender | 5 | 5 | 0 | 0 |
| Pairing | Linking an auth state by code or QR in one call, with timeout, cancellation and cleanup | 3 | 3 | 0 | 0 |
| Payments | Payment requests, payments, declines, cancels and invites, with builders and events | 12 | 12 | 0 | 0 |
| History sync | Bounded, ordered history-sync chunk queue with retries and dedupe | 5 | 5 | 0 | 0 |
| Reporting | Reporting spam, contacts, groups, statuses, channels and events | 12 | 12 | 0 | 0 |
| Channels | Newsletters (channels) and status | 21 | 21 | 0 | 0 |
| Account and chats | Profile, privacy, blocklist, chat modifications, labels, contacts, app state | 37 | 37 | 0 | 0 |
| Advanced | Message compatibility layer, inspector, business catalog, raw queries | 27 | 27 | 0 | 0 |
| Database | SQLite session storage and the in-memory store | 2 | 2 | 0 | 0 |
| Plugins | Plugin host, permissions, lifecycle | 7 | 7 | 0 | 0 |
| Monitoring | Socket health, logging, stream and server error codes | 12 | 12 | 0 | 0 |
| Compatibility | Server properties, platform ids, protocol limits, Node.js version | 10 | 10 | 0 | 0 |
| **Total** | | **474** | **474** | **0** | **0** |

A further 164 exports are internal (see [Internal exports](#internal-exports)).

## Phase 2 order

Categories were taken one at a time, in order of impact on a bot built on the library. Each step was one pull request: a reference page in [`docs/api/`](api/README.md) for every API in the category (parameters, return value, errors), tests for behaviour and errors, live check rows where a phone shows the result, and fixes for whatever the review finds. No new features unless the review finds a missing one that the category needs.

| Step | Category | Result |
| --- | --- | --- |
| 1 | Connection | Done: [reference](api/connection.md) and `test/connection-api.test.mjs` |
| 2 | Messaging | Done: [reference](api/messaging.md) and `test/messaging-api.test.mjs` |
| 3 | Groups | Done: [reference](api/groups.md) and `test/groups-api.test.mjs` |
| 4 | Account and chats | Done: [reference](api/account.md) and `test/account-api.test.mjs` |
| 5 | Channels | Done: [reference](api/channels.md) and `test/channels-api.test.mjs` |
| 6 | Media | Done: [reference](api/media.md) and `test/media-api.test.mjs` |
| 7 | Authentication | Done: [reference](api/auth.md) and `test/auth-api.test.mjs` |
| 8 | Database | Done: [reference](api/database.md) and `test/database-api.test.mjs` |
| 9 | Interactive | Done: [reference](api/interactive.md) and `test/interactive-api.test.mjs` |
| 10 | Plugins | Done: [reference](api/plugins.md) and `test/plugins-api.test.mjs` |
| 11 | Monitoring | Done: [reference](api/monitoring.md) and `test/monitoring-api.test.mjs` |
| 12 | Advanced | Done: [reference](api/advanced.md) and `test/advanced-api.test.mjs` |
| 13 | Compatibility | Done: [reference](api/compatibility.md) and `test/compatibility-api.test.mjs` |

## Connection

Socket lifecycle, pairing, reconnection and session events.

Reference: [Connection](api/connection.md). Tests: `test/connection-api.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `makeWASocket` | entry | Yes | Yes | Yes | Complete |
| `connect` | sock | Yes | Yes | Yes | Complete |
| `destroy` | sock | Yes | Yes | No | Complete |
| `disconnect` | sock | Yes | Yes | No | Complete |
| `end` | sock | Yes | Yes | Yes | Complete |
| `ev` | sock | Yes | Yes | Yes | Complete |
| `findUserId` | sock | Yes | Yes | No | Complete |
| `resolveIdentity` | sock | Yes | Yes | No | Complete |
| `findUserByUsername` | sock | Yes | Yes | No | Complete |
| `fetchContactUsernames` | sock | Yes | Yes | No | Complete |
| `getStatus` | sock | Yes | Yes | No | Complete |
| `logout` | sock | Yes | Yes | No | Complete |
| `onUnexpectedError` | sock | Yes | Yes | No | Complete |
| `onWhatsApp` | sock | Yes | Yes | No | Complete |
| `registerConnectionEndHandler` | sock | Yes | Yes | No | Complete |
| `registerSocketEndHandler` | sock | Yes | Yes | No | Complete |
| `requestPairingCode` | sock | Yes | Yes | No | Complete |
| `waitForConnectionUpdate` | sock | Yes | Yes | No | Complete |
| `waitForMessage` | sock | Yes | Yes | No | Complete |
| `waitForSocketOpen` | sock | Yes | Yes | No | Complete |
| `ws` | sock | Yes | Yes | No | Complete |
| `bindWaitForConnectionUpdate` | Utils | Yes | Yes | No | Complete |
| `bindWaitForEvent` | Utils | Yes | Yes | No | Complete |
| `Browsers` | Utils | Yes | Yes | Yes | Complete |
| `defaultReconnectPolicy` | Utils | Yes | Yes | No | Complete |
| `fetchLatestBaileysVersion` | Utils | Yes | Yes | No | Complete |
| `fetchLatestWaWebVersion` | Utils | Yes | Yes | No | Complete |

## Authentication

Auth states, credentials, encryption at rest, migration.

Reference: [Authentication](api/auth.md). Tests: `test/auth-api.test.mjs`, `test/single-file-auth-state.test.mjs`, `test/security-compat.test.mjs`, `test/session-cleanup.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `authState` | sock | Yes | Yes | No | Complete |
| `AuthDecryptError` | Utils | Yes | Yes | No | Complete |
| `AuthFileCorruptError` | Utils | Yes | Yes | No | Complete |
| `BufferJSON` | Utils | Yes | Yes | No | Complete |
| `cleanSessionFolder` | Utils | Yes | Yes | No | Complete |
| `createAuthCipher` | Utils | Yes | Yes | No | Complete |
| `generateAuthKey` | Utils | Yes | Yes | No | Complete |
| `initAuthCreds` | Utils | Yes | Yes | No | Complete |
| `isEncryptedAuthValue` | Utils | Yes | Yes | No | Complete |
| `makeCacheableSignalKeyStore` | Utils | Yes | Yes | No | Complete |
| `migrateAuthState` | Utils | Yes | Yes | No | Complete |
| `resolveAuthCipher` | Utils | Yes | Yes | No | Complete |
| `startSessionCleanup` | Utils | Yes | Yes | No | Complete |
| `useMultiFileAuthState` | Utils | Yes | Yes | No | Complete |
| `useSingleFileAuthState` | Utils | Yes | Yes | Yes | Complete |

## Messaging

Sending, receiving, receipts, presence, polls, edits, Keep in Chat.

Reference: [Messaging](api/messaging.md). Tests: `test/messaging-api.test.mjs`, `test/message-pipeline.test.mjs`, `test/outbound-scheduler.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `fetchMessageHistory` | sock | Yes | Yes | No | Complete |
| `presenceSubscribe` | sock | Yes | Yes | No | Complete |
| `readMessages` | sock | Yes | Yes | No | Complete |
| `rejectCall` | sock | Yes | Yes | No | Complete |
| `relayMessage` | sock | Yes | Yes | No | Complete |
| `requestPlaceholderResend` | sock | Yes | Yes | No | Complete |
| `sendMessage` | sock | Yes | Yes | Yes | Complete |
| `sendPreparedMessage` | sock | Yes | Yes | No | Complete |
| `sendPresenceUpdate` | sock | Yes | Yes | No | Complete |
| `sendReceipt` | sock | Yes | Yes | No | Complete |
| `sendReceipts` | sock | Yes | Yes | No | Complete |
| `sendStatusMentions` | sock | Yes | Yes | No | Complete |
| `applyMessageFlags` | Utils | Yes | Yes | No | Complete |
| `buildKeepInChatMessage` | Utils | Yes | Yes | No | Complete |
| `cleanMessage` | Utils | Yes | Yes | No | Complete |
| `createOutboundSendScheduler` | Utils | Yes | Yes | No | Complete |
| `decryptEventResponse` | Utils | Yes | Yes | No | Complete |
| `decryptPollVote` | Utils | Yes | Yes | No | Complete |
| `detectMessageTypes` | Utils | Yes | Yes | No | Complete |
| `extractMessageContent` | Utils | Yes | Yes | No | Complete |
| `generateForwardMessageContent` | Utils | Yes | Yes | No | Complete |
| `generateMessageID` | Utils | Yes | Yes | No | Complete |
| `generateMessageIDV2` | Utils | Yes | Yes | No | Complete |
| `generateWAMessage` | Utils | Yes | Yes | No | Complete |
| `generateWAMessageContent` | Utils | Yes | Yes | No | Complete |
| `generateWAMessageFromContent` | Utils | Yes | Yes | No | Complete |
| `getAggregateResponsesInEventMessage` | Utils | Yes | Yes | No | Complete |
| `getAggregateVotesInPollMessage` | Utils | Yes | Yes | No | Complete |
| `getContentType` | Utils | Yes | Yes | Yes | Complete |
| `getKeepInChatEditAttribute` | Utils | Yes | Yes | No | Complete |
| `getMessageTypeEntry` | Utils | Yes | Yes | No | Complete |
| `hasMessageFlags` | Utils | Yes | Yes | No | Complete |
| `isKeptInChat` | Utils | Yes | Yes | No | Complete |
| `isRealMessage` | Utils | Yes | Yes | No | Complete |
| `keepInChatUpdate` | Utils | Yes | Yes | No | Complete |
| `KeepType` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_ALIASES` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_EDIT_WINDOW_SECONDS` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_ENTRY_POINTS` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_FLAGS` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_MODIFIERS` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_TYPES` | Utils | Yes | Yes | No | Complete |
| `MESSAGE_WRAPPERS` | Utils | Yes | Yes | No | Complete |
| `normalizeMessageAliases` | Utils | Yes | Yes | No | Complete |
| `normalizeMessageContent` | Utils | Yes | Yes | No | Complete |
| `parseKeepInChat` | Utils | Yes | Yes | No | Complete |
| `unwrapMessage` | Utils | Yes | Yes | No | Complete |
| `updateMessageWithEventResponse` | Utils | Yes | Yes | No | Complete |
| `updateMessageWithPollUpdate` | Utils | Yes | Yes | No | Complete |
| `updateMessageWithReaction` | Utils | Yes | Yes | No | Complete |
| `updateMessageWithReceipt` | Utils | Yes | Yes | No | Complete |

## Rich

The one way to build a message: every type, sent with `sendMessage`.

Reference: [Rich](api/rich.md). Tests: `test/rich.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `Rich` | Rich | Yes | Yes | No | Complete |

## Errors

Rift, the library's error system: a stable code, retry advice, the account and session, the disconnect reason, colored output.

Reference: [Errors](api/errors.md). Tests: `test/rift.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `Rift` | Rift | Yes | Yes | No | Complete |
| `RIFT_CODES` | Rift | Yes | Yes | No | Complete |
| `RIFT_CATEGORY_COLORS` | Rift | Yes | Yes | No | Complete |

## Interactive

Native flow, lists, carousels, flow replies, AI rich responses, payments.

Reference: [Interactive Messages](api/interactive.md). Tests: `test/interactive-api.test.mjs`, `test/commerce-replies.test.mjs`, `test/interactive-biz.test.mjs`, `test/message-compat.test.mjs`, `test/media-image.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `messageBuilders` | sock | Yes | Yes | No | Complete |
| `sendCodeBlock` | sock | Yes | Yes | Yes | Complete |
| `sendCodeBlockV2` | sock | Yes | Yes | No | Complete |
| `sendLatex` | sock | Yes | Yes | No | Complete |
| `sendLatexImage` | sock | Yes | Yes | No | Complete |
| `sendLatexInlineImage` | sock | Yes | Yes | No | Complete |
| `sendLink` | sock | Yes | Yes | No | Complete |
| `sendLinkV2` | sock | Yes | Yes | No | Complete |
| `sendList` | sock | Yes | Yes | No | Complete |
| `sendRichMessage` | sock | Yes | Yes | No | Complete |
| `sendTable` | sock | Yes | Yes | Yes | Complete |
| `sendTableV2` | sock | Yes | Yes | No | Complete |
| `sendUnifiedResponse` | sock | Yes | Yes | No | Complete |
| `AIRich` | Builders | Yes | Yes | No | Complete |
| `BaseBuilder` | Builders | Yes | Yes | No | Complete |
| `buildBotForwardedMessage` | Utils | Yes | Yes | No | Complete |
| `BUILDER_VERSION` | Builders | Yes | Yes | No | Complete |
| `buildFlowReply` | Utils | Yes | Yes | No | Complete |
| `buildInvoiceMessage` | Utils | Yes | Yes | No | Complete |
| `buildPaymentInviteMessage` | Utils | Yes | Yes | No | Complete |
| `buildRichContextInfo` | Utils | Yes | Yes | No | Complete |
| `Button` | Builders | Yes | Yes | No | Complete |
| `ButtonV2` | Builders | Yes | Yes | No | Complete |
| `captureUnifiedResponse` | Utils | Yes | Yes | No | Complete |
| `Carousel` | Builders | Yes | Yes | No | Complete |
| `CodeHighlightType` | Utils | Yes | Yes | No | Complete |
| `createFlowReplyRouter` | Utils | Yes | Yes | No | Complete |
| `decodeUnifiedResponse` | Utils | Yes | Yes | No | Complete |
| `extractIE` | Builders | Yes | Yes | No | Complete |
| `FLOW_REPLY_KINDS` | Utils | Yes | Yes | No | Complete |
| `generateCodeBlockContent` | Utils | Yes | Yes | No | Complete |
| `generateCodeBlockContentV2` | Utils | Yes | Yes | No | Complete |
| `generateHtmlContent` | Utils | Yes | Yes | No | Complete |
| `generateLatexContent` | Utils | Yes | Yes | No | Complete |
| `generateLatexImageContent` | Utils | Yes | Yes | No | Complete |
| `generateLatexInlineImageContent` | Utils | Yes | Yes | No | Complete |
| `generateLinkContent` | Utils | Yes | Yes | No | Complete |
| `generateLinkContentV2` | Utils | Yes | Yes | No | Complete |
| `generateListContent` | Utils | Yes | Yes | No | Complete |
| `generateRichMessageContent` | Utils | Yes | Yes | No | Complete |
| `generateTableContent` | Utils | Yes | Yes | No | Complete |
| `generateTableContentV2` | Utils | Yes | Yes | No | Complete |
| `generateUnifiedResponseContent` | Utils | Yes | Yes | No | Complete |
| `getCarouselCardsWithoutMedia` | Utils | Yes | Yes | No | Complete |
| `getFlowReplyId` | Utils | Yes | Yes | No | Complete |
| `getInteractiveBizType` | Utils | Yes | Yes | No | Complete |
| `getInvoiceAttachment` | Utils | Yes | Yes | No | Complete |
| `getPaymentSupport` | Utils | Yes | Yes | No | Complete |
| `InvoiceAttachmentType` | Utils | Yes | Yes | No | Complete |
| `isFlowReply` | Utils | Yes | Yes | No | Complete |
| `NATIVE_FLOW_BUTTON_MAP` | Utils | Yes | Yes | No | Complete |
| `parseFlowReply` | Utils | Yes | Yes | No | Complete |
| `parsePaymentMessage` | Utils | Yes | Yes | No | Complete |
| `PAYMENT_SERVICES` | Utils | Yes | Yes | No | Complete |
| `PaymentInviteType` | Utils | Yes | Yes | No | Complete |
| `PaymentServiceType` | Utils | Yes | Yes | No | Complete |
| `resolveInvoiceAttachmentType` | Utils | Yes | Yes | No | Complete |
| `RichSubMessageType` | Utils | Yes | Yes | No | Complete |
| `tokenizeCode` | Utils | Yes | Yes | No | Complete |
| `tokenizeCodeV2` | Utils | Yes | Yes | No | Complete |
| `toNativeFlowButton` | Utils | Yes | Yes | No | Complete |
| `toNativeFlowButtons` | Utils | Yes | Yes | No | Complete |
| `toTableMetadataV2` | Utils | Yes | Yes | No | Complete |

## Media

Upload, download, thumbnails, stickers (packs, sound and premium), albums, FFmpeg, link previews.

Reference: [Media](api/media.md). Tests: `test/media-api.test.mjs`, `test/media-engine.test.mjs`, `test/media-image.test.mjs`, `test/ffmpeg.test.mjs`, `test/library-fixes.test.mjs`, `test/sound-sticker.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `getMediaHost` | sock | Yes | Yes | No | Complete |
| `getMediaUrl` | sock | Yes | Yes | No | Complete |
| `refreshMediaConn` | sock | Yes | Yes | No | Complete |
| `updateMediaMessage` | sock | Yes | Yes | No | Complete |
| `waUploadToServer` | sock | Yes | Yes | No | Complete |
| `ALBUM_MEDIA_TYPES` | Utils | Yes | Yes | No | Complete |
| `assertMediaContent` | Utils | Yes | Yes | No | Complete |
| `assertPublicHttpUrl` | Utils | Yes | Yes | No | Complete |
| `buildSoundStickerContent` | Utils | Yes | Yes | No | Complete |
| `createMediaEngine` | Utils | Yes | Yes | No | Complete |
| `createMediaEngineFromSocket` | Utils | Yes | Yes | No | Complete |
| `DEFAULT_MAX_ALBUM_ITEMS` | Utils | Yes | Yes | No | Complete |
| `describeMediaSource` | Utils | Yes | Yes | No | Complete |
| `detectMediaType` | Utils | Yes | Yes | No | Complete |
| `detectMessageMediaType` | Utils | Yes | Yes | No | Complete |
| `downloadContentFromMessage` | Utils | Yes | Yes | No | Complete |
| `downloadMediaMessage` | Utils | Yes | Yes | No | Complete |
| `extensionForMediaMessage` | Utils | Yes | Yes | No | Complete |
| `extractImageThumb` | Utils | Yes | Yes | No | Complete |
| `extractUrlFromText` | Utils | Yes | Yes | No | Complete |
| `extractVideoThumb` | Utils | Yes | Yes | No | Complete |
| `extractSoundStickerSpec` | Utils | Yes | Yes | No | Complete |
| `FFMPEG_TIMEOUT_MS` | Utils | Yes | Yes | No | Complete |
| `generateLinkPreviewIfRequired` | Utils | Yes | Yes | No | Complete |
| `generateProfilePicture` | Utils | Yes | Yes | No | Complete |
| `generateThumbnail` | Utils | Yes | Yes | No | Complete |
| `getAudioDuration` | Utils | Yes | Yes | No | Complete |
| `getAudioWaveform` | Utils | Yes | Yes | No | Complete |
| `getImageProcessingLibrary` | Utils | Yes | Yes | No | Complete |
| `getImageProcessingLibraryName` | Utils | Yes | Yes | No | Complete |
| `getSoundStickerAudio` | Utils | Yes | Yes | No | Complete |
| `getUrlInfo` | Utils | Yes | Yes | No | Complete |
| `getWAUploadToServer` | Utils | Yes | Yes | No | Complete |
| `IMAGE_PROCESSING_LIBRARIES` | Utils | Yes | Yes | No | Complete |
| `isAnimatedWebP` | Utils | Yes | Yes | No | Complete |
| `isPremiumSticker` | Utils | Yes | Yes | No | Complete |
| `isWebP` | Utils | Yes | Yes | No | Complete |
| `isWhatsAppMediaHost` | Utils | Yes | Yes | No | Complete |
| `isSoundSticker` | Utils | Yes | Yes | No | Complete |
| `makeStickerPack` | Utils | Yes | Yes | No | Complete |
| `MEDIA_ENGINE_TYPES` | Utils | Yes | Yes | No | Complete |
| `normalizeMediaContent` | Utils | Yes | Yes | No | Complete |
| `prepareStickerPackMessage` | Utils | Yes | Yes | No | Complete |
| `prepareWAMessageMedia` | Utils | Yes | Yes | No | Complete |
| `runFFmpeg` | Utils | Yes | Yes | No | Complete |
| `setImageProcessingLibrary` | Utils | Yes | Yes | No | Complete |
| `SOUND_STICKER_MAX_SECONDS` | Utils | Yes | Yes | No | Complete |
| `STICKER_PACK_MAX_STICKERS` | Utils | Yes | Yes | No | Complete |
| `toMediaSource` | Utils | Yes | Yes | No | Complete |

## Groups

Groups and communities.

Reference: [Groups and Communities](api/groups.md). Tests: `test/groups-api.test.mjs`, `test/lid-pn.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `communityAcceptInvite` | sock | Yes | Yes | No | Complete |
| `communityAcceptInviteV4` | sock | Yes | Yes | No | Complete |
| `communityCreate` | sock | Yes | Yes | No | Complete |
| `communityCreateGroup` | sock | Yes | Yes | No | Complete |
| `communityFetchAllParticipating` | sock | Yes | Yes | No | Complete |
| `communityFetchLinkedGroups` | sock | Yes | Yes | No | Complete |
| `communityGetInviteInfo` | sock | Yes | Yes | No | Complete |
| `communityInviteCode` | sock | Yes | Yes | No | Complete |
| `communityJoinApprovalMode` | sock | Yes | Yes | No | Complete |
| `communityLeave` | sock | Yes | Yes | No | Complete |
| `communityLinkGroup` | sock | Yes | Yes | No | Complete |
| `communityMemberAddMode` | sock | Yes | Yes | No | Complete |
| `communityMetadata` | sock | Yes | Yes | No | Complete |
| `communityParticipantsUpdate` | sock | Yes | Yes | No | Complete |
| `communityRequestParticipantsList` | sock | Yes | Yes | No | Complete |
| `communityRequestParticipantsUpdate` | sock | Yes | Yes | No | Complete |
| `communityRevokeInvite` | sock | Yes | Yes | No | Complete |
| `communityRevokeInviteV4` | sock | Yes | Yes | No | Complete |
| `communitySettingUpdate` | sock | Yes | Yes | No | Complete |
| `communityToggleEphemeral` | sock | Yes | Yes | No | Complete |
| `communityUnlinkGroup` | sock | Yes | Yes | No | Complete |
| `communityUpdateDescription` | sock | Yes | Yes | No | Complete |
| `communityUpdateSubject` | sock | Yes | Yes | No | Complete |
| `groupAcceptInvite` | sock | Yes | Yes | No | Complete |
| `groupAcceptInviteV4` | sock | Yes | Yes | No | Complete |
| `groupCreate` | sock | Yes | Yes | No | Complete |
| `groupFetchAllParticipating` | sock | Yes | Yes | No | Complete |
| `groupGetInviteInfo` | sock | Yes | Yes | No | Complete |
| `groupInviteCode` | sock | Yes | Yes | No | Complete |
| `groupJoinApprovalMode` | sock | Yes | Yes | No | Complete |
| `groupLeave` | sock | Yes | Yes | No | Complete |
| `groupMemberAddMode` | sock | Yes | Yes | No | Complete |
| `groupMetadata` | sock | Yes | Yes | No | Complete |
| `groupParticipantsUpdate` | sock | Yes | Yes | No | Complete |
| `groupRequestParticipantsList` | sock | Yes | Yes | No | Complete |
| `groupRequestParticipantsUpdate` | sock | Yes | Yes | No | Complete |
| `groupRevokeInvite` | sock | Yes | Yes | No | Complete |
| `groupRevokeInviteV4` | sock | Yes | Yes | No | Complete |
| `groupSettingUpdate` | sock | Yes | Yes | No | Complete |
| `groupToggleEphemeral` | sock | Yes | Yes | No | Complete |
| `groupUpdateDescription` | sock | Yes | Yes | No | Complete |
| `groupUpdateSubject` | sock | Yes | Yes | No | Complete |
| `collectLidPnPairs` | Utils | Yes | Yes | No | Complete |
| `getGroupMetadataLidPnPairs` | Utils | Yes | Yes | No | Complete |
| `getGroupNotificationLidPnPairs` | Utils | Yes | Yes | No | Complete |

## AI Groups

AI groups are WhatsApp groups that host an AI bot participant (Meta AI today). The layer sits above Groups and Communities, so every socket has these methods, and each sends the same w:g2 stanza the group methods send with the bot jid in the participant list.

Reference: [AI Groups](api/ai-groups.md). Tests: `test/ai-groups.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `aiGroupMetadata` | sock | Yes | Yes | No | Complete |
| `aiGroupCreate` | sock | Yes | Yes | No | Complete |
| `aiGroupAddBot` | sock | Yes | Yes | No | Complete |
| `aiGroupRemoveBot` | sock | Yes | Yes | No | Complete |
| `aiGroupLeave` | sock | Yes | Yes | No | Complete |
| `aiGroupParticipantsUpdate` | sock | Yes | Yes | No | Complete |
| `aiGroupUpdateSubject` | sock | Yes | Yes | No | Complete |
| `aiGroupInviteCode` | sock | Yes | Yes | No | Complete |
| `aiGroupRevokeInvite` | sock | Yes | Yes | No | Complete |
| `aiGroupAcceptInvite` | sock | Yes | Yes | No | Complete |
| `aiGroupSettingUpdate` | sock | Yes | Yes | No | Complete |
| `aiGroupToggleEphemeral` | sock | Yes | Yes | No | Complete |
| `aiGroupHasBot` | sock | Yes | Yes | No | Complete |
| `aiGroupListBots` | sock | Yes | Yes | No | Complete |

## Interop

Interop is WhatsApp's bridge to third-party messaging services. The layer sits above AI Groups, so every socket exposes the integrator list, the opt-in and opt-out calls, external user resolution, reachability settings and the privacy calls. Each method sends an `iq` in the `w:interop`, `tos`, `spam` or `privacy` namespace, except `initInterop`, which runs the setup steps in order and reports what happened instead of throwing.

Reference: [Interop](api/interop.md). Tests: `test/interop.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `fetchIntegrators` | sock | Yes | Yes | No | Complete |
| `listOptedInIntegrators` | sock | Yes | Yes | No | Complete |
| `optInIntegrators` | sock | Yes | Yes | No | Complete |
| `optOutIntegrators` | sock | Yes | Yes | No | Complete |
| `acceptInteropTOS` | sock | Yes | Yes | No | Complete |
| `initInterop` | sock | Yes | Yes | No | Complete |
| `resolveInteropUsers` | sock | Yes | Yes | No | Complete |
| `resolveInteropUser` | sock | Yes | Yes | No | Complete |
| `resolveIntegratorId` | sock | Yes | Yes | No | Complete |
| `getReachabilitySettings` | sock | Yes | Yes | No | Complete |
| `setReachabilitySettings` | sock | Yes | Yes | No | Complete |
| `blockInteropUser` | sock | Yes | Yes | No | Complete |
| `unblockInteropUser` | sock | Yes | Yes | No | Complete |
| `reportInteropSpam` | sock | Yes | Yes | No | Complete |
| `trustInteropContact` | sock | Yes | Yes | No | Complete |
| `INTEGRATOR_BIRDYCHAT` | sock | Yes | Yes | No | Complete |
| `INTEGRATOR_HAIKET` | sock | Yes | Yes | No | Complete |
| `INTEROP_BATCH_MAX` | sock | Yes | Yes | No | Complete |
| `KNOWN_INTEGRATORS` | sock | Yes | Yes | No | Complete |

## Usernames

WhatsApp usernames are claimed per account and resolved through USync. The layer sits above AI Groups and adds the check, claim, delete and pin calls on top of the `findUserByUsername` and `fetchContactUsernames` that already ship with the Chats layer. Every call goes through the `w:mex` GraphQL transport except the USync lookups.

Reference: [Usernames](api/usernames.md). Tests: `test/usernames.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `checkUsername` | sock | Yes | Yes | No | Complete |
| `checkUsernameMulti` | sock | Yes | Yes | No | Complete |
| `setUsername` | sock | Yes | Yes | No | Complete |
| `deleteUsername` | sock | Yes | Yes | No | Complete |
| `getMyUsername` | sock | Yes | Yes | No | Complete |
| `getUsernameRecommendations` | sock | Yes | Yes | No | Complete |
| `setUsernamePin` | sock | Yes | Yes | No | Complete |
| `claimUsername` | sock | Yes | Yes | No | Complete |
| `normalizeUsername` | sock | Yes | Yes | No | Complete |
| `setUsernameQueryIds` | sock | Yes | Yes | No | Complete |
| `USERNAME_QUERY_IDS` | sock | Yes | Yes | No | Complete |
| `USERNAME_CHECK_RESULT` | sock | Yes | Yes | No | Complete |
| `USERNAME_SOURCE` | sock | Yes | Yes | No | Complete |

## iOS interactive compatibility

Interactive buttons do not always render when the account is paired from an iPhone. This layer reads the paired device from the credentials and, on iOS, sends a readable text menu that lists every option instead of a payload that would show nothing. It sits above AI Groups.

Reference: [iOS interactive compatibility](api/ios-compat.md). Tests: `test/ios-compat.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `sendInteractive` | sock | Yes | Yes | No | Complete |
| `sendInteractiveButtons` | sock | Yes | Yes | No | Complete |
| `inappsignup` | sock | Yes | Yes | No | Complete |
| `inapp_signup` | sock | Yes | Yes | No | Complete |
| `formatInteractiveAsText` | sock | Yes | Yes | No | Complete |
| `isIOSDevice` | sock | Yes | Yes | No | Complete |
| `getPairedPlatform` | sock | Yes | Yes | No | Complete |
| `IOS_PLATFORMS` | sock | Yes | Yes | No | Complete |

## Group and channel status

A group status is a story posted into a group; a channel status is a story posted to a newsletter. This layer builds both stanzas the way the official client does and decodes incoming channel status stanzas. It sits above AI Groups.

Reference: [Group and channel status](api/group-status.md). Tests: `test/group-status.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `sendGroupStatus` | sock | Yes | Yes | No | Complete |
| `sendGroupMusicStatus` | sock | Yes | Yes | No | Complete |
| `sendGroupStatusBatch` | sock | Yes | Yes | No | Complete |
| `deleteGroupStatus` | sock | Yes | Yes | No | Complete |
| `sendChannelStatus` | sock | Yes | Yes | No | Complete |
| `decodeChannelStatus` | sock | Yes | Yes | No | Complete |

## Chat wallpaper and themes

A chat theme is the colour scheme of one conversation; a wallpaper is its background picture. This layer sends the `CHAT_THEME_SETTING` protocol message the official client uses, for the built-in presets, a solid colour, an uploaded picture or a reset, and it can apply the same change across many chats. It sits above Group and channel status.

Reference: [Chat wallpaper and themes](api/chat-theme.md). Tests: `test/chat-theme.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `setChatTheme` | sock | Yes | Yes | No | Complete |
| `setChatThemeColor` | sock | Yes | Yes | No | Complete |
| `clearChatTheme` | sock | Yes | Yes | No | Complete |
| `setChatWallpaper` | sock | Yes | Yes | No | Complete |
| `applyChatThemeBatch` | sock | Yes | Yes | No | Complete |
| `CHAT_THEMES` | sock | Yes | Yes | No | Complete |

Exports: `CHAT_THEMES`, `CHAT_THEME_SET`, `toArgb`, `makeChatThemeSocket`.

## HD dual upload and image polls

An HD message is the same picture or video sent twice, the second copy linked to the first with the
official HD association, so the receiver shows the sharp one. An image poll is a poll whose options
carry pictures, linked back to the poll with the `MEDIA_POLL` association. These helpers do both in
one call, compute the option image hashes the protocol expects, and emit an event per send.

Reference: [HD dual upload and image polls](api/hd-poll.md). Tests: `test/hd-poll-helpers.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `sendHDMedia` | utils | Yes | Yes | No | Complete |
| `sendImagePoll` | utils | Yes | Yes | No | Complete |
| `buildImagePollContent` | utils | Yes | Yes | No | Complete |
| `hashPollOptionImage` | utils | Yes | Yes | No | Complete |
## View-once recovery

Every view-once picture, video, round video and voice note downloaded when its keys are present,
and recovered from a copy the sender shared when they are not. A copy counts only from the same
sender (by LID or phone number), in the same chat, of the same type, and of the same file when its
SHA-256 is known. Memory is bounded; every outcome is an event, every failure a Rift.

Reference: [View-once recovery](api/view-once.md). Tests: `test/view-once.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `handleViewOnce` | utils | Yes | Yes | No | Complete |
| `downloadViewOnceMessage` | utils | Yes | Yes | No | Complete |
| `getViewOnceMedia` | utils | Yes | Yes | No | Complete |
| `isViewOnceMessage` | utils | Yes | Yes | No | Complete |
| `VIEW_ONCE_MEDIA_TYPES` | utils | Yes | Yes | No | Complete |

## Pairing

Linking a new auth state to an account in one call, by pairing code or QR code, through the restart
WhatsApp asks for after pairing (the socket's own reconnect, or a new socket from a factory). Every
argument is checked first, one pairing runs per socket and per number, and a timeout, an abort or a
close ends it with one Rift; listeners, timers and locks are always released.

Reference: [Pairing](api/pairing.md). Tests: `test/start-pairing.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `startPairing` | utils | Yes | Yes | No | Complete |
| `isPairingActive` | utils | Yes | Yes | No | Complete |
| `normalizePhoneNumber` | utils | Yes | Yes | No | Complete |

## Payments

Request a payment, pay a request, decline or cancel one, and invite a contact to WhatsApp payments.
Amounts are integers in thousandths checked against the ISO 4217 minor unit of the currency; every
check is a Rift with its operation and field, every send an event, and the payloads come from
builders that work without a socket. The layer is the top one, above Chat wallpaper and themes.

Reference: [Payments](api/payments.md). Tests: `test/payments.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `requestPayment` | sock | Yes | Yes | No | Complete |
| `sendPayment` | sock | Yes | Yes | No | Complete |
| `declinePaymentRequest` | sock | Yes | Yes | No | Complete |
| `cancelPaymentRequest` | sock | Yes | Yes | No | Complete |
| `sendPaymentInvite` | sock | Yes | Yes | No | Complete |
| `buildRequestPaymentMessage` | utils | Yes | Yes | No | Complete |
| `buildSendPaymentMessage` | utils | Yes | Yes | No | Complete |
| `buildDeclinePaymentRequestMessage` | utils | Yes | Yes | No | Complete |
| `buildCancelPaymentRequestMessage` | utils | Yes | Yes | No | Complete |
| `getCurrencyDecimals` | utils | Yes | Yes | No | Complete |
| `ISO_4217_CURRENCIES` | utils | Yes | Yes | No | Complete |
| `PAYMENT_LIMITS` | utils | Yes | Yes | No | Complete |

Exports: `bindPaymentSuite`, `makePaymentSocket` (from `src/Socket/payments.js`).

## History-sync chunk queue

Every history-sync notification goes through one bounded queue: deduped by message id and file,
held at most `maxQueued` at a time with backpressure, downloaded `concurrency` at a time with
retries and backoff for retryable errors only, and applied one at a time in `chunkOrder` for the
ordered sync types. The `messaging-history.set` payload is unchanged; every step is a
`messaging-history.chunk` event, every failure a Rift.

Reference: [History-sync chunk queue](api/history-chunk-queue.md). Tests: `test/history-chunk-queue.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `makeHistoryChunkQueue` | utils | Yes | Yes | No | Complete |
| `isRetryableHistoryError` | utils | Yes | Yes | No | Complete |
| `HISTORY_CHUNK_STATUSES` | utils | Yes | Yes | No | Complete |
| `DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS` | utils | Yes | Yes | No | Complete |
| `historySyncQueue` | sock | Yes | Yes | No | Complete |

## Reporting

Reporting a chat the way the official app does: a spam stanza per message, the server's report id
read back, every spam flow, and wrappers for a contact, a group, a status, a channel, a channel
status and an event. Reporting never blocks on its own; `reportAndBlock` does both. The layer sits
above Group and channel status and below Chat wallpaper and themes.

Reference: [Reporting](api/report.md). Tests: `test/report.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `reportSpam` | sock | Yes | Yes | No | Complete |
| `reportTarget` | sock | Yes | Yes | No | Complete |
| `reportContact` | sock | Yes | Yes | No | Complete |
| `reportGroup` | sock | Yes | Yes | No | Complete |
| `reportStatus` | sock | Yes | Yes | No | Complete |
| `reportNewsletter` | sock | Yes | Yes | No | Complete |
| `reportChannelStatus` | sock | Yes | Yes | No | Complete |
| `reportEvent` | sock | Yes | Yes | No | Complete |
| `reportAndBlock` | sock | Yes | Yes | No | Complete |
| `reportSmart` | sock | Yes | Yes | No | Complete |
| `SPAM_FLOWS` | sock | Yes | Yes | No | Complete |
| `SPAM_REPORT_REASONS` | sock | Yes | Yes | No | Complete |

## Channels

Newsletters (channels) and status.

Reference: [Channels](api/channels.md). Tests: `test/channels-api.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `newsletterAdminCount` | sock | Yes | Yes | No | Complete |
| `newsletterChangeOwner` | sock | Yes | Yes | No | Complete |
| `newsletterCreate` | sock | Yes | Yes | No | Complete |
| `newsletterDelete` | sock | Yes | Yes | No | Complete |
| `newsletterDemote` | sock | Yes | Yes | No | Complete |
| `newsletterFetchAllSubscribe` | sock | Yes | Yes | No | Complete |
| `newsletterFetchMessages` | sock | Yes | Yes | No | Complete |
| `newsletterFollow` | sock | Yes | Yes | No | Complete |
| `newsletterMetadata` | sock | Yes | Yes | No | Complete |
| `newsletterMute` | sock | Yes | Yes | No | Complete |
| `newsletterReactMessage` | sock | Yes | Yes | No | Complete |
| `newsletterRemovePicture` | sock | Yes | Yes | No | Complete |
| `newsletterSubscribers` | sock | Yes | Yes | No | Complete |
| `newsletterUnfollow` | sock | Yes | Yes | No | Complete |
| `newsletterUnmute` | sock | Yes | Yes | No | Complete |
| `newsletterUpdate` | sock | Yes | Yes | No | Complete |
| `newsletterUpdateDescription` | sock | Yes | Yes | No | Complete |
| `newsletterUpdateName` | sock | Yes | Yes | No | Complete |
| `newsletterUpdatePicture` | sock | Yes | Yes | No | Complete |
| `subscribeNewsletterUpdates` | sock | Yes | Yes | No | Complete |
| `encodeNewsletterMessage` | Utils | Yes | Yes | No | Complete |

## Account and chats

Profile, privacy, blocklist, chat modifications, labels, contacts, app state.

Reference: [Account and Chats](api/account.md). Tests: `test/account-api.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `addChatLabel` | sock | Yes | Yes | No | Complete |
| `addLabel` | sock | Yes | Yes | No | Complete |
| `addMessageLabel` | sock | Yes | Yes | No | Complete |
| `addOrEditContact` | sock | Yes | Yes | No | Complete |
| `addOrEditQuickReply` | sock | Yes | Yes | No | Complete |
| `chatModify` | sock | Yes | Yes | No | Complete |
| `fetchBlocklist` | sock | Yes | Yes | No | Complete |
| `fetchDisappearingDuration` | sock | Yes | Yes | No | Complete |
| `fetchPrivacySettings` | sock | Yes | Yes | No | Complete |
| `fetchStatus` | sock | Yes | Yes | No | Complete |
| `getBusinessProfile` | sock | Yes | Yes | No | Complete |
| `profilePictureUrl` | sock | Yes | Yes | No | Complete |
| `removeChatLabel` | sock | Yes | Yes | No | Complete |
| `removeContact` | sock | Yes | Yes | No | Complete |
| `removeMessageLabel` | sock | Yes | Yes | No | Complete |
| `removeProfilePicture` | sock | Yes | Yes | No | Complete |
| `removeQuickReply` | sock | Yes | Yes | No | Complete |
| `resyncAppState` | sock | Yes | Yes | No | Complete |
| `star` | sock | Yes | Yes | No | Complete |
| `updateBlockStatus` | sock | Yes | Yes | No | Complete |
| `updateCallPrivacy` | sock | Yes | Yes | No | Complete |
| `updateDefaultDisappearingMode` | sock | Yes | Yes | No | Complete |
| `updateDisableLinkPreviewsPrivacy` | sock | Yes | Yes | No | Complete |
| `updateGroupsAddPrivacy` | sock | Yes | Yes | No | Complete |
| `updateLastSeenPrivacy` | sock | Yes | Yes | No | Complete |
| `updateMemberLabel` | sock | Yes | Yes | No | Complete |
| `updateMessagesPrivacy` | sock | Yes | Yes | No | Complete |
| `updateOnlinePrivacy` | sock | Yes | Yes | No | Complete |
| `updateProfileName` | sock | Yes | Yes | No | Complete |
| `updateProfilePicture` | sock | Yes | Yes | No | Complete |
| `updateProfilePicturePrivacy` | sock | Yes | Yes | No | Complete |
| `updateProfileStatus` | sock | Yes | Yes | No | Complete |
| `updateReadReceiptsPrivacy` | sock | Yes | Yes | No | Complete |
| `updateStatusPrivacy` | sock | Yes | Yes | No | Complete |
| `getChatId` | Utils | Yes | Yes | No | Complete |
| `getMessageLabelNodes` | Utils | Yes | Yes | No | Complete |
| `LTHashMismatchError` | Utils | Yes | Yes | No | Complete |

## Advanced

Message compatibility layer, inspector, business catalog, raw queries.

Reference: [Advanced](api/advanced.md). Tests: `test/advanced-api.test.mjs`, `test/message-compat.test.mjs`, `test/message-inspector.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `createCallLink` | sock | Yes | Yes | No | Complete |
| `executeUSyncQuery` | sock | Yes | Yes | No | Complete |
| `getBotListV2` | sock | Yes | Yes | No | Complete |
| `getCatalog` | sock | Yes | Yes | No | Complete |
| `getCollections` | sock | Yes | Yes | No | Complete |
| `getOrderDetails` | sock | Yes | Yes | No | Complete |
| `messageCompat` | sock | Yes | Yes | No | Complete |
| `productCreate` | sock | Yes | Yes | No | Complete |
| `productDelete` | sock | Yes | Yes | No | Complete |
| `productUpdate` | sock | Yes | Yes | No | Complete |
| `query` | sock | Yes | Yes | No | Complete |
| `removeCoverPhoto` | sock | Yes | Yes | No | Complete |
| `sendAdvancedMessage` | sock | Yes | Yes | No | Complete |
| `sendNode` | sock | Yes | Yes | No | Complete |
| `sendPeerDataOperationMessage` | sock | Yes | Yes | No | Complete |
| `sendRawMessage` | sock | Yes | Yes | No | Complete |
| `updateBussinesProfile` | sock | Yes | Yes | No | Complete |
| `updateCoverPhoto` | sock | Yes | Yes | No | Complete |
| `ADVANCED_MESSAGE_TYPES` | Utils | Yes | Yes | No | Complete |
| `buildAdvancedMessage` | Utils | Yes | Yes | No | Complete |
| `createMessageCompat` | Utils | Yes | Yes | No | Complete |
| `formatInspection` | Utils | Yes | Yes | No | Complete |
| `inspectContextInfo` | Utils | Yes | Yes | No | Complete |
| `inspectMedia` | Utils | Yes | Yes | No | Complete |
| `inspectMessage` | Utils | Yes | Yes | Yes | Complete |
| `LT_HASH_ANTI_TAMPERING` | Utils | Yes | Yes | No | Complete |
| `parseAdvancedMessage` | Utils | Yes | Yes | No | Complete |

## Database

SQLite session storage and the in-memory store.

Reference: [Database](api/database.md). Tests: `test/database-api.test.mjs`, `test/sqlite-auth-state.test.mjs`, `test/in-memory-store.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `makeInMemoryStore` | Store | Yes | Yes | No | Complete |
| `useSqliteAuthState` | Utils | Yes | Yes | No | Complete |

## Plugins

Plugin host, permissions, lifecycle.

Reference: [Plugins](api/plugins.md). Tests: `test/plugins-api.test.mjs`, `test/plugins.test.mjs`, `test/security-compat.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `plugins` | entry | Yes | Yes | No | Complete |
| `createPluginHost` | Utils | Yes | Yes | No | Complete |
| `definePlugin` | Utils | Yes | Yes | No | Complete |
| `getRegisteredPlugins` | Utils | Yes | Yes | No | Complete |
| `PLUGIN_PERMISSIONS` | Utils | Yes | Yes | No | Complete |
| `registerPlugin` | Utils | Yes | Yes | No | Complete |
| `unregisterPlugin` | Utils | Yes | Yes | No | Complete |

## Monitoring

Socket health, logging, stream and server error codes.

Reference: [Monitoring](api/monitoring.md). Tests: `test/monitoring-api.test.mjs`, `test/logger.test.mjs`, `test/socket-health.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `logger` | sock | Yes | Yes | Yes | Complete |
| `ACCOUNT_RESTRICTED_TEXT` | Utils | Yes | Yes | No | Complete |
| `createConsoleLogger` | Utils | Yes | Yes | No | Complete |
| `createWinstonLogger` | Utils | Yes | Yes | No | Complete |
| `createSocketHealthMonitor` | Utils | Yes | Yes | No | Complete |
| `DEFAULT_SOCKET_HEALTH_OPTIONS` | Utils | Yes | Yes | No | Complete |
| `getCodeFromWSError` | Utils | Yes | Yes | No | Complete |
| `getErrorCodeFromStreamError` | Utils | Yes | Yes | No | Complete |
| `NACK_REASONS` | Utils | Yes | Yes | No | Complete |
| `SERVER_ERROR_CODES` | Utils | Yes | Yes | No | Complete |
| `SOCKET_HEALTH_ISSUES` | Utils | Yes | Yes | No | Complete |
| `SOCKET_HEALTH_STATUSES` | Utils | Yes | Yes | No | Complete |

## Compatibility

Server properties, platform ids, protocol limits.

Reference: [Compatibility](api/compatibility.md). Tests: `test/compatibility-api.test.mjs`, `test/packaging.test.mjs`.

| API | Where | Documented | Tested | Live | Status |
| --- | --- | --- | --- | --- | --- |
| `fetchAccountReachoutTimelock` | sock | Yes | Yes | No | Complete |
| `fetchNewChatMessageCap` | sock | Yes | Yes | No | Complete |
| `serverProps` | sock | Yes | Yes | No | Complete |
| `CompanionWebClientType` | Utils | Yes | Yes | No | Complete |
| `getCompanionPlatformId` | Utils | Yes | Yes | No | Complete |
| `getCompanionWebClientType` | Utils | Yes | Yes | No | Complete |
| `getPlatformId` | Utils | Yes | Yes | No | Complete |
| `MIN_NODE_MAJOR` | Utils | Yes | Yes | No | Complete |
| `assertSupportedNode` | Utils | Yes | Yes | No | Complete |
| `isWABusinessPlatform` | Utils | Yes | Yes | No | Complete |

## Internal exports

Exported for code written against upstream Baileys: protocol, Signal, Noise, app-state sync and crypto internals. They are not part of the supported API, are not documented individually, and may move behind a subpath in 3.0.0. The protocol modules re-exported from the main entry (`Types`, `Defaults`, `WABinary`, `WAM`, `WAUSync`) are type definitions and wire-format tools in the same position.

`__testOnly_ivForCounter`, `addTransactionCapability`, `aesDecrypt`, `aesDecryptCTR`, `aesDecryptGCM`, `aesDecryptWithIV`, `aesEncrypt`, `aesEncryptCTR`, `aesEncryptGCM`, `aesEncrypWithIV`, `aggregateMessageKeysNotFromMe`, `appPatch`, `appStatePatchMutex`, `assertMeId`, `assertSessions`, `BASH_KEYWORDS`, `buildAckStanza`, `buildAddonJidCandidates`, `buildPairingQRData`, `bytesToCrockford`, `chatModificationToAppPatch`, `cleanDirtyBits`, `configureSuccessfulPairing`, `createParticipantNodes`, `createSignalIdentity`, `Curve`, `debouncedTimeout`, `decodeMediaRetryNode`, `decodeMessageNode`, `decodePatches`, `decodeSyncdMutations`, `decodeSyncdPatch`, `decodeSyncdSnapshot`, `DECRYPTION_RETRY_CONFIG`, `decryptMediaRetryData`, `decryptMessageAddon`, `decryptMessageNode`, `DEF_MEDIA_HOST`, `delay`, `delayCancellable`, `derivePairingCodeKey`, `devicesMutex`, `digestKeyBundle`, `downloadAndProcessHistorySyncNotification`, `downloadEncryptedContent`, `downloadExternalBlob`, `downloadExternalPatch`, `downloadHistory`, `encodeBase64EncodedStringForUpload`, `encodeBigEndian`, `encodeSignedDeviceIdentity`, `encodeSyncdPatch`, `encodeWAMessage`, `encryptedStream`, `encryptMediaRetryRequest`, `ensureLTHashStateVersion`, `extractAddressingContext`, `extractDeviceJids`, `extractE2ESessionFromRetryReceipt`, `extractSyncdPatches`, `generateLoginNode`, `generateMdTagPrefix`, `generateMessageTag`, `generateOrGetPreKeys`, `generateParticipantHashV2`, `generateRegistrationId`, `generateRegistrationNode`, `generateSignalPubKey`, `get`, `getCallStatusFromNode`, `getDecryptionJid`, `getDevice`, `getHistoryMsg`, `getHttpStream`, `getKeyAuthor`, `getMediaKeys`, `getMessageAddonEnvelope`, `getMessageAddonKind`, `getMessageSecret`, `getNextPreKeys`, `getNextPreKeysNode`, `getPreKeys`, `getRawMediaUploadData`, `getStatusCodeForMediaRetry`, `getStatusFromReceiptType`, `getStream`, `getUrlFromDirectPath`, `getUSyncDevices`, `GO_KEYWORDS`, `handleIdentityChange`, `hasNonNullishProperty`, `hkdf`, `hkdfInfoKey`, `hmacSign`, `isAppStateSyncIrrecoverable`, `isMissingKeyError`, `isStringNullOrEmpty`, `issuePrivacyTokens`, `JS_KEYWORDS`, `KeyedDB`, `LANGUAGE_KEYWORDS`, `LUA_KEYWORDS`, `makeAddonParentLookup`, `makeEventBuffer`, `makeLtHashGenerator`, `makeNoiseHandler`, `makeOrderedDictionary`, `MAX_SYNC_ATTEMPTS`, `md5`, `mediaMessageSHA256B64`, `messageMutex`, `messageRetryManager`, `MessageRetryManager`, `messageSecretCrypto`, `MISSING_KEYS_ERROR_TEXT`, `newLTHashState`, `NO_MESSAGE_FOUND_ERROR_TEXT`, `nodeMessageSecretCrypto`, `notificationMutex`, `ObjectRepository`, `parseAndInjectE2ESessions`, `placeholderResendCache`, `prepareDisappearingMessageSettingContent`, `processHistoryMessage`, `processSyncAction`, `promiseTimeout`, `PYTHON_KEYWORDS`, `receiptMutex`, `RetryReason`, `rotateSignedPreKey`, `runDetached`, `SECRET_ENC_TYPE`, `sendMessageAck`, `sendRetryRequest`, `sendUnifiedSession`, `sendWAMBuffer`, `sha256`, `shouldIncrementChatUnread`, `signalRepository`, `signedKeyPair`, `toBuffer`, `toMessageSecretBytes`, `toNumber`, `toReadable`, `trimUndefined`, `type`, `unixTimestampSeconds`, `unpadRandomMax16`, `unwrapDeviceSentMessage`, `updateServerTimeOffset`, `uploadPreKeys`, `uploadPreKeysToServerIfRequired`, `uploadWithNodeHttp`, `upsertMessage`, `userDevicesCache`, `verifyNoiseCertificateChain`, `waChatKey`, `waLabelAssociationKey`, `wamBuffer`, `waMessageID`, `wasmMessageSecretCrypto`, `writeRandomPadMax16`, `xmppPreKey`, `xmppSignedPreKey`
