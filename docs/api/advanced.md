# Advanced

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Business catalog and profile, call links, bots, USync queries, raw stanzas, the message compatibility layer, the message inspector and the LT hash. The APIs on this page are covered by `test/advanced-api.test.mjs`, `test/message-compat.test.mjs` and `test/message-inspector.test.mjs`. Errors are Boom errors; every method checks its arguments (400) and server errors keep the server's code. Status codes are listed in the README under [Errors](../../README.md#errors).

## Business

These need a WhatsApp Business account.

| API | Returns | Notes |
| --- | --- | --- |
| `getCatalog({ jid?, limit?, cursor? })` | `{ products, nextPageCursor }` | `jid` defaults to your own account; `limit` defaults to 10; pass `nextPageCursor` as `cursor` for the next page |
| `getCollections(jid?, limit?)` | `{ collections: [{ id, name, products, status }] }` | `limit` defaults to 51 |
| `getOrderDetails(orderId, token)` | `{ price: { total, currency }, products: [{ id, name, imageUrl, price, currency, quantity }] }` | Both values come from the received order message |
| `productCreate({ name, description?, price?, currency?, retailerId?, images?, isHidden?, originCountryCode? })` | The created product | Images that are not on WhatsApp yet are uploaded first; the object passed in is not changed |
| `productUpdate(productId, fields)` | The updated product | Only the fields given change; images are optional |
| `productDelete(productIds)` | `{ deleted }` | |
| `updateBussinesProfile({ address?, email?, description?, websites?, hours? })` | The server's answer | `hours` is `{ timezone, days: [{ day, mode, openTimeInMinutes?, closeTimeInMinutes? }] }`; `mode` is `'open_24h'`, `'appointment_only'` or `'specific_hours'` |
| `updateCoverPhoto(photo)` | The cover photo id | `photo` is a buffer, stream or `{ url }` |
| `removeCoverPhoto(id)` | The server's answer | `id` from `updateCoverPhoto` |

A product is `{ id, name, description, price, currency, retailerId, url, imageUrls, reviewStatus, availability, isHidden }`. `getBusinessProfile` is in [Account and Chats](account.md).

## Calls, bots and USync

| API | Meaning |
| --- | --- |
| `createCallLink(type, event?, timeoutMs?)` | A call link token for an `'audio'` or `'video'` call; `event.startTime` (seconds) schedules it. 400 for another type |
| `getBotListV2()` | The AI bots available to the account: `[{ jid, personaId }]` |
| `executeUSyncQuery(query)` | Runs a `USyncQuery` (device lists, contacts, status, disappearing mode, LIDs …) and returns `{ list, sideList }`. 400 for a query without a protocol |

```js
import { USyncQuery, USyncUser } from 'baileys-neo'

const { list } = await sock.executeUSyncQuery(new USyncQuery().withStatusProtocol().withUser(new USyncUser().withId(jid)))
```

## Raw stanzas

For protocol work the library does not wrap. A plugin needs the `transport` permission for these.

| API | Meaning |
| --- | --- |
| `query(node, timeoutMs?)` | Sends a stanza and resolves with its answer; adds an `id` when missing. Throws the server's error (with its code), 408 after the time-out, 428 when the connection closes |
| `sendNode(node)` | Sends a stanza without waiting for an answer |
| `sendRawMessage(bytes)` | Encrypts and sends already encoded bytes; 428 when the socket is not open |
| `sendPeerDataOperationMessage(request)` | Sends a request to your own phone (history on demand, placeholder resend …); returns the message id. 428 when not paired |

## Message compatibility layer

`sendAdvancedMessage(jid, spec, options?)` sends every message type from one `{ type, … }` shape; `messageCompat` is the layer bound to the socket. Deprecated: it warns once (`NEO_DEP_COMPAT`) and is removed in v3; build the content with [`Rich`](rich.md) and send it with `sendMessage`. See the README under [Message Compatibility Layer](../../README.md#message-compatibility-layer-deprecated).

| API | Meaning |
| --- | --- |
| `ADVANCED_MESSAGE_TYPES` | Every type name the layer accepts, aliases included |
| `buildAdvancedMessage(spec, { types? })` | The plan without sending: `{ type, kind: 'content', content }` for `sendMessage`, or `{ type, kind: 'rich', build }` for AI rich messages. 400 for an unknown type or invalid fields |
| `createMessageCompat(sock, { types? })` | A layer for any object with `sendMessage` and `relayMessage`: `send`, `build`, `registerType(name, build)`. 400 without them |
| `parseAdvancedMessage(message)` | A received message read back into the same shape |

## Message inspector

See the README under [Advanced Message Inspector](../../README.md#advanced-message-inspector).

| API | Meaning |
| --- | --- |
| `inspectMessage(message, options?)` | A full report: category, wrappers, sender and chat, context, media, interactive and protocol details, warnings |
| `formatInspection(report)` | The report as readable text |
| `inspectContextInfo(contextInfo)` | The context alone: `quoted`, `mentions`, `forwarded`, expiration, ad reply, bot info; `undefined` without one |
| `inspectMedia(type, content)` | The media fields that are set (mimetype, size, dimensions, duration, `directPath`) and `hasMediaKey`, which says whether it can be downloaded |

## LT hash

`LT_HASH_ANTI_TAMPERING` is the summation hash WhatsApp uses to check app state collections: `subtractThenAdd(hash, removed, added)` returns the hash after removing and adding value MACs, in any order. Baileys-Neo uses it to verify every app state patch; a mismatch is reported as `LTHashMismatchError` ([Account and Chats](account.md#utilities)).
