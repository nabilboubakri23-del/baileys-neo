# Messaging

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Sending, receiving, receipts, presence, polls, events, edits and Keep in Chat. Every API on this page is covered by `test/messaging-api.test.mjs`, `test/message-pipeline.test.mjs` or its dedicated suite. Errors are Rift errors with a stable code and retry advice; see [Errors](errors.md). A socket method that needs a paired session throws 428 (`Not authenticated`) without one.

- [Sending](#sending): `sendMessage`, `createOutboundSendScheduler`, `sendPreparedMessage`, `relayMessage`, `sendStatusMentions`
- [Message types](#message-types): `MESSAGE_TYPES`, `MESSAGE_MODIFIERS`, `MESSAGE_ENTRY_POINTS`, `detectMessageTypes`, `getMessageTypeEntry`
- [Receipts](#receipts): `sendReceipt`, `sendReceipts`, `readMessages`
- [Presence and calls](#presence-and-calls): `sendPresenceUpdate`, `presenceSubscribe`, `rejectCall`
- [History and placeholders](#history-and-placeholders): `fetchMessageHistory`, `requestPlaceholderResend`
- [Building messages](#building-messages): `generateWAMessageContent`, `generateWAMessage`, `generateWAMessageFromContent`, `generateForwardMessageContent`, `generateMessageID`, `generateMessageIDV2`
- [Reading messages](#reading-messages): `getContentType`, `normalizeMessageContent`, `extractMessageContent`, `unwrapMessage`, `MESSAGE_WRAPPERS`, `cleanMessage`, `isRealMessage`
- [Flags and aliases](#flags-and-aliases): `MESSAGE_FLAGS`, `hasMessageFlags`, `applyMessageFlags`, `MESSAGE_ALIASES`, `normalizeMessageAliases`, `MESSAGE_EDIT_WINDOW_SECONDS`
- [Keep in Chat](#keep-in-chat): `KeepType`, `buildKeepInChatMessage`, `parseKeepInChat`, `keepInChatUpdate`, `isKeptInChat`, `getKeepInChatEditAttribute`
- [Updating stored messages](#updating-stored-messages): `updateMessageWithReceipt`, `updateMessageWithReaction`, `updateMessageWithPollUpdate`, `updateMessageWithEventResponse`
- [Polls and events](#polls-and-events): `decryptPollVote`, `getAggregateVotesInPollMessage`, `decryptEventResponse`, `getAggregateResponsesInEventMessage`

## Sending

### `sendMessage(jid, content, options?)`

Builds, encrypts and sends a message. `content` takes one of the shapes in the README under [Standard Messages](../../README.md#standard-messages) and [Advanced Messages](../../README.md#advanced-messages) (text, media, location, contact, reaction, poll, event, edit, delete, forward, Keep in Chat and the rest).

| Option | Meaning |
| --- | --- |
| `quoted` | The message to reply to |
| `messageId` | Use this id instead of a generated one |
| `ephemeralExpiration` | Disappearing timer in seconds for this message |
| `timestamp` | Message time (default now) |
| `mediaUploadTimeoutMs` | Time allowed for a media upload |
| `useCachedGroupMetadata` | Use `cachedGroupMetadata` for a group (default `true`) |
| `statusJidList` | Recipients when `jid` is `status@broadcast` |

Returns the sent `WAMessage` (its `key.id` is the stanza id). Throws 400 for content it cannot build, 428 when the socket is not open, and the media errors (502, 504) for an upload that fails.

A content object that names two message types (for example `text` and `location`) sends the first one in the order of [Messages](../MESSAGES.md) and logs a warning.

### `createOutboundSendScheduler(sock, options?)`

Creates an optional bounded queue around `sock.sendMessage`. The direct socket API is unchanged. Sends to each individual `jid` remain FIFO; sends to other chats may run at the same time, up to `maxConcurrent`.

| Option | Default | Meaning |
| --- | ---: | --- |
| `maxConcurrent` | `4` | In-flight sends across different chats; valid range 1–256 |
| `minIntervalMs` | `0` | Minimum spacing between starting any two messages, across all chats |
| `maxQueueSize` | `1000` | Maximum waiting messages; in-flight sends do not count |
| `onEvent` | — | Optional metrics callback; callback failures are contained |

The returned scheduler provides `send(jid, content, options?)`, `configure(patch)`, `pause()`, `resume()`, `drain()`, `close({ drain? })` and `snapshot()`. `configure()` changes concurrency, spacing or capacity at runtime without discarding work. `pause()` stops new starts but lets current sends finish. `close({ drain: true })` sends waiting work before closing; the default `close()` rejects only waiting items with `CANCELLED`, lets in-flight work finish, and stops accepting new sends. A full waiting queue rejects immediately with `SCHEDULER_QUEUE_FULL` (429) instead of silently dropping a message.

```js
const sender = createOutboundSendScheduler(sock, { maxConcurrent: 3, minIntervalMs: 40, maxQueueSize: 500 })
await sender.send(jid, { text: 'Hello' })
sender.configure({ maxConcurrent: 5, minIntervalMs: 20 })
await sender.close({ drain: true })
```

This controls local queueing and throughput, not network latency or WhatsApp's server-side limits. Use conservative settings; raising concurrency too far can increase server rejections. Batch-recipient sends are not accepted by the scheduler because its ordering guarantee is per one chat.

### `sendPreparedMessage(jid, message, options?)`

Sends a message that is already built through the same step the Neo handlers, the AI rich helpers, the builders and `sendAdvancedMessage` use: the label nodes, the own-message event (`emitOwnEvents`) and a `WAMessage` result. `message` is a `proto.IMessage` (wrapped into a `WAMessage` here) or a `WAMessage` (relayed as it is).

| Option | Meaning |
| --- | --- |
| `messageId` | Id for a `proto.IMessage` (generated otherwise) |
| `quoted` | Message to quote, for a `proto.IMessage` |
| `content` | The `sendMessage` content it came from; its labels (`ai`, `secureMetaServiceLabel`) become stanza nodes |
| `additionalNodes`, `additionalAttributes`, `statusJidList`, ... | Passed to `relayMessage` |

Returns the sent `WAMessage`. Throws 400 when `message` is not an object.

```js
const msg = await sock.sendPreparedMessage(jid, { conversation: 'Built elsewhere' })
```

### `relayMessage(jid, message, options?)`

Sends an already built `proto.IMessage` as it is. Options: `messageId`, `participant` (resend to one device), `additionalAttributes` and `additionalNodes` for the stanza, `useUserDevicesCache`, `useCachedGroupMetadata`, `statusJidList`. Returns the message id. Use it to resend a captured message or a payload built with the helpers below.

### `sendStatusMentions(content, jids, options?)`

Posts `content` (text, image, video or audio) as a status visible to the mentioned users, the members of the mentioned groups and you, then sends each mentioned chat the mention notice. `options.delayMs` (default 2000) spaces the notices out. Text statuses take `font`, `textColor` and `backgroundColor`; a random value is used for each one left out.

| Status | When |
| --- | --- |
| 400 | `content` is missing, or `jids` is not a non-empty array of jids |
| 428 | Not paired |

A failed notice to one chat is logged and the others are still sent.

## Message types

The registry of every message `sendMessage` sends, in the order it checks them. The full table, generated from it, is [Messages](../MESSAGES.md).

| Name | Meaning |
| --- | --- |
| `MESSAGE_TYPES` | Every type: `type`, the content `key` that selects it, its `group` (`neo`, `content`, `reply`, `media`), the message it `builds` and the other entry points (`also`) |
| `MESSAGE_MODIFIERS` | Fields that change how a type is sent (`viewOnce`, `ephemeral`, `mentions`, `edit`, flags, labels ...) |
| `MESSAGE_ENTRY_POINTS` | The entry points other than `sendMessage` |
| `detectMessageTypes(content)` | The types a content object names, in check order; `[]` for none |
| `getMessageTypeEntry(type)` | The registry entry for a type name, or `undefined` |

```js
detectMessageTypes({ text: 'hi', poll: { name: 'Lunch?', values: ['Yes', 'No'] } }) // ['text', 'poll']: text is sent
```

## Receipts

| Method | Sends | Errors |
| --- | --- | --- |
| `sendReceipt(jid, participant, ids, type?)` | One receipt for `ids` in `jid` (`participant` for a group sender). `type`: none for delivery, `'read'`, `'read-self'`, `'played'`, `'sender'`, `'inactive'`, `'hist_sync'` | 400 without ids or jid |
| `sendReceipts(keys, type?)` | Receipts for message keys from several chats: one stanza per chat and sender; your own messages are skipped | As above |
| `readMessages(keys)` | Read receipts: `'read'`, or `'read-self'` when the account hides read receipts, so senders see no blue ticks | 502 when the privacy settings cannot be read |

```js
sock.ev.on('messages.upsert', async ({ messages }) => {
  await sock.readMessages(messages.map((message) => message.key))
})
```

## Presence and calls

### `sendPresenceUpdate(type, jid?)`

| Type | Effect |
| --- | --- |
| `'available'`, `'unavailable'` | The account's own presence; emits `connection.update` with `isOnline`. Ignored with a warning when the account has no name yet |
| `'composing'`, `'recording'`, `'paused'` | A chat state shown in `jid` (typing, recording audio, stopped) |

Throws 400 for another type or a chat state without a jid, 428 when not paired.

### `presenceSubscribe(jid)`

Asks for presence updates of a contact; they arrive through `presence.update`. Throws 400 for a value that is not a jid.

### `rejectCall(callId, from)`

Rejects an incoming call. Take both values from the `call` event (`call.id`, `call.from`). Throws 400 when either is missing.

## History and placeholders

### `fetchMessageHistory(count, oldestKey, oldestTimestampMs)`

Asks the phone for `count` messages older than `oldestKey` in that chat. Returns the request id; the messages arrive later through `messaging-history.set`. Throws 400 for a count that is not a positive whole number or a key without `remoteJid` and `id`.

### `requestPlaceholderResend(key, data?)`

Asks the phone to resend a message that arrived as "Waiting for this message". Waits 2 s first, in case the message arrives on its own.

| Returns | When |
| --- | --- |
| The request id | The request was sent |
| `'RESOLVED'` | The message arrived during the wait |
| `undefined` | The key has no id, or a request for this message is already running |

Requests are de-duplicated through `placeholderResendCache` (socket option).

## Building messages

| Function | Returns |
| --- | --- |
| `generateWAMessageContent(content, options)` | The `proto.Message` for `sendMessage` content. `options.upload` is required for media |
| `generateWAMessage(jid, content, options)` | A full `WAMessage` (key, content, timestamp, `PENDING` status) ready for `relayMessage`. `options.userJid` is required |
| `generateWAMessageFromContent(jid, message, options)` | A `WAMessage` around a built `proto.IMessage`. Options: `userJid`, `userLid`, `quoted`, `ephemeralExpiration`, `messageId`, `timestamp`. Quoting your own message names you by the id it was sent as, else by `userLid` in a LID chat, else by `userJid` |
| `generateForwardMessageContent(message, force?)` | The content to forward `message`, with its forwarding score raised by one (not for your own message unless `force`) |
| `generateMessageID()` | A 40-character id (`3EB0` and 36 hex digits) |
| `generateMessageIDV2(userJid?)` | The 22-character id WhatsApp Web uses (`3EB0` and 18 hex digits) |

A plain `conversation` that is quoted or given a disappearing timer is sent as `extendedTextMessage`, which can carry that context. A forward never reuses the original message secret. `generateForwardMessageContent` throws 400 for a message without content.

```js
const message = generateWAMessageFromContent(jid, { conversation: 'Reply' }, { userJid: sock.user.id, quoted })
await sock.relayMessage(jid, message.message, { messageId: message.key.id })
```

## Reading messages

| Function | Returns |
| --- | --- |
| `getContentType(message)` | The content key (`'conversation'`, `'imageMessage'` ...), skipping `messageContextInfo` and sender key data; `undefined` for no content |
| `normalizeMessageContent(message)` | The content inside ephemeral, view once, document with caption and other wrappers |
| `extractMessageContent(message)` | As above, and the visible content of a buttons or template message (its media, location or text) |
| `unwrapMessage(message)` | `{ content, wrappers, path }`: the content and each wrapper removed, by name and path |
| `MESSAGE_WRAPPERS` | The wrapper names `unwrapMessage` removes |
| `cleanMessage(message, meId, meLid)` | Nothing; in place, strips devices from the key's jids and turns the target keys of reactions, poll votes, keeps and other addons to your point of view |
| `isRealMessage(message)` | `false` for protocol messages, reactions, poll votes, keeps and other content that is not shown as a message |

## Flags and aliases

| Name | Meaning |
| --- | --- |
| `MESSAGE_FLAGS` | Content flags: `spoiler`, `groupStatus`, `isLottie`, `viewOnceV2`, `viewOnceV2Extension`, `interactiveAsTemplate` |
| `hasMessageFlags(content)` | Whether the content sets at least one flag |
| `applyMessageFlags(message, content)` | The message with its flags applied (context flags, then wrappers from the inside out). Throws 400 for a flag the message type cannot carry or for `viewOnceV2` with `viewOnceV2Extension` |
| `MESSAGE_ALIASES` | Content names other forks use: `keep`, `paymentInviteServiceType`, `invoiceNote`, `requestPaymentFrom` |
| `normalizeMessageAliases(content)` | The content in the Baileys-Neo shape, for example `{ keep, type: 2 }` becomes `{ keepInChat, undo: true }` |
| `MESSAGE_EDIT_WINDOW_SECONDS` | `1200`: how long after sending a message can be edited |

## Keep in Chat

In a chat with disappearing messages, a kept message stays after the timer runs out.

| Function | Returns |
| --- | --- |
| `KeepType` | `UNKNOWN` 0, `KEEP_FOR_ALL` 1, `UNDO_KEEP_FOR_ALL` 2 |
| `buildKeepInChatMessage(key, { undo?, timestampMs? })` | `{ keepInChatMessage }`; throws 400 for a key without `id` and `remoteJid` |
| `parseKeepInChat(content)` | `{ key, keepType, kept, timestampMs }`, or `undefined` for other content |
| `keepInChatUpdate(message, content?)` | The `messages.update` entry a received keep applies to its target, or `undefined` |
| `isKeptInChat(message)` | Whether `message.keepInChat` marks it kept |
| `getKeepInChatEditAttribute(content)` | `'7'` when releasing a keep on your own message, otherwise `undefined` |

`sendMessage(jid, { keepInChat: key })` keeps a message and `{ keepInChat: key, undo: true }` releases it.

## Updating stored messages

Apply `messages.update` and `message-receipt.update` events to messages you keep. Each changes `message` in place and keeps one entry per user.

| Function | Applies |
| --- | --- |
| `updateMessageWithReceipt(message, receipt)` | A `userReceipt` entry, merged with the user's earlier one |
| `updateMessageWithReaction(message, reaction)` | A reaction, replacing the sender's earlier one; an empty text means removed |
| `updateMessageWithPollUpdate(message, update)` | A poll vote, replacing the voter's earlier one; an empty vote withdraws it |
| `updateMessageWithEventResponse(message, update)` | An event response, replacing the responder's earlier one |

## Polls and events

Votes and responses are encrypted with the poll's or event's message secret. Baileys-Neo decrypts received ones and emits them through `messages.update`; the functions below are for votes you hold yourself.

| Function | Returns |
| --- | --- |
| `decryptPollVote({ encPayload, encIv }, { pollCreatorJid, pollMsgId, pollEncKey, voterJid })` | The `PollVoteMessage` (selected option hashes). Throws when the payload does not decrypt with this key |
| `getAggregateVotesInPollMessage({ message, pollUpdates }, meId?)` | `[{ name, voters }]` per option, in option order; votes for an unknown option are listed under `'Unknown'` |
| `decryptEventResponse({ encPayload, encIv }, { eventCreatorJid, eventMsgId, eventEncKey, responderJid })` | The `EventResponseMessage` |
| `getAggregateResponsesInEventMessage({ eventResponses }, meId?)` | `[{ response, responders }]` for `GOING`, `NOT_GOING` and `MAYBE` |

Your own votes and responses are listed under `meId` (default `'me'`). Responses are read in any stored shape: as emitted by `messages.update`, as the protobuf `EventResponse`, or with the type by name.

```js
sock.ev.on('messages.update', async (updates) => {
  for (const { key, update } of updates) {
    if (!update.pollUpdates) continue
    const poll = await loadMessage(key) // your own storage
    for (const vote of update.pollUpdates) updateMessageWithPollUpdate(poll, vote)
    console.log(getAggregateVotesInPollMessage(poll, sock.user.id))
  }
})
```
