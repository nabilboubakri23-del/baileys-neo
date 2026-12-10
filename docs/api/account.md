# Account and Chats

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Your profile, privacy, blocklist, and the chat settings WhatsApp keeps in sync across your devices (archive, pin, mute, star, contacts, labels, quick replies). Every API on this page is covered by `test/account-api.test.mjs`. Errors are Rift errors with a stable code and retry advice; see [Errors](errors.md).

- [Privacy](#privacy): `fetchPrivacySettings`, the eight `update…Privacy` methods, `updateDefaultDisappearingMode`, `updateDisableLinkPreviewsPrivacy`
- [Profile](#profile): `profilePictureUrl`, `updateProfilePicture`, `removeProfilePicture`, `updateProfileName`, `updateProfileStatus`, `fetchStatus`, `fetchDisappearingDuration`
- [Blocklist and business](#blocklist-and-business): `fetchBlocklist`, `updateBlockStatus`, `getBusinessProfile`
- [Chat modifications](#chat-modifications): `chatModify`, `star`, `addOrEditContact`, `removeContact`, `resyncAppState`
- [Labels and quick replies](#labels-and-quick-replies): `addLabel`, `addChatLabel`, `removeChatLabel`, `addMessageLabel`, `removeMessageLabel`, `addOrEditQuickReply`, `removeQuickReply`, `updateMemberLabel`
- [Utilities](#utilities): `getChatId`, `getMessageLabelNodes`, `LTHashMismatchError`

## Privacy

### `fetchPrivacySettings(force?)`

Returns `{ [category]: value }`, for example `{ last: 'contacts', readreceipts: 'all' }`. The result is cached for the connection; `force` queries again. Throws 502 when the answer has no settings.

### Privacy setters

Each sets one category and updates the cached settings. A value outside the list throws 400.

| Method | Category | Values |
| --- | --- | --- |
| `updateLastSeenPrivacy(value)` | `last` | `'all'`, `'contacts'`, `'contact_blacklist'`, `'none'` |
| `updateOnlinePrivacy(value)` | `online` | `'all'`, `'match_last_seen'` |
| `updateProfilePicturePrivacy(value)` | `profile` | `'all'`, `'contacts'`, `'contact_blacklist'`, `'none'` |
| `updateStatusPrivacy(value)` | `status` | `'all'`, `'contacts'`, `'contact_blacklist'`, `'none'` |
| `updateReadReceiptsPrivacy(value)` | `readreceipts` | `'all'`, `'none'` |
| `updateGroupsAddPrivacy(value)` | `groupadd` | `'all'`, `'contacts'`, `'contact_blacklist'` |
| `updateCallPrivacy(value)` | `calladd` | `'all'`, `'known'` |
| `updateMessagesPrivacy(value)` | `messages` | `'all'`, `'contacts'` |

`contact_blacklist` means "my contacts except…"; the excluded contacts are chosen on the phone.

### `updateDefaultDisappearingMode(seconds)`

The timer new chats start with: `86400`, `604800`, `7776000`, or `0` for off. Throws 400 for another type.

### `updateDisableLinkPreviewsPrivacy(disabled)`

`true` stops WhatsApp from fetching link previews for messages you receive. Synced through app state (see [Chat modifications](#chat-modifications)).

## Profile

| Method | Returns | Errors |
| --- | --- | --- |
| `profilePictureUrl(jid, type?, timeoutMs?)` | The picture URL, or `undefined` when there is none. `type` is `'preview'` (default, small) or `'image'` (full size) | 400 for a bad jid or type; 401 or 404 from the server when the picture is hidden or missing |
| `updateProfilePicture(jid, image, dimensions?)` | Nothing. `jid` is your own jid or a group you administer; `image` a buffer, stream or `{ url }`; cropped to 640 × 640 JPEG by default | 400 without a jid, 428 when not paired |
| `removeProfilePicture(jid)` | Nothing | As above |
| `updateProfileName(name)` | Nothing; your push name, synced through app state | 400 for an empty name |
| `updateProfileStatus(text)` | Nothing; your "about" text | 400 when not a string |
| `fetchStatus(...jids)` | `[{ id, status: { status, setAt } }]` | 400 for a value that is not a jid |
| `fetchDisappearingDuration(...jids)` | `[{ id, disappearing_mode: { duration, setAt } }]` | As above |

Both fetch methods return `[]` when called without jids or when the server sends nothing.

## Linked Identity

Resolve a phone number, PN/LID JID, contact object, WhatsApp mention, quoted sender, or message author through one socket method:

```js
const identity = await sock.resolveIdentity(message) // message author

// A command that replies to a message resolves the quoted sender:
const quoted = await sock.resolveIdentity(commandMessage)

// Resolve an explicit @mention from the command message:
const mentioned = await sock.resolveIdentity('@212600000000', commandMessage)

// Resolve a WhatsApp username, or fetch usernames for known JIDs:
const byUsername = await sock.resolveIdentity('@some_handle')
const usernameMatches = await sock.findUserByUsername('some_handle')
const usernames = await sock.fetchContactUsernames(identity.jid)

console.log(identity.id)          // primary JID used by the message (PN or LID)
console.log(identity.phoneNumber) // e.g. 212600000000@s.whatsapp.net, when known
console.log(identity.lid)          // e.g. 100000000000@lid
console.log(identity.username)    // only when WhatsApp attached it to the target
console.log(identity.mention)     // @212600000000, only when a phone number is known
console.log(identity.mentionJid)  // JID for sendMessage({ mentions: [...] })
console.log(identity.name)        // contact name or matching message pushName, when available

await sock.sendMessage(groupJid, {
  text: 'Hello',
  mentions: identity.mentionJid ? [identity.mentionJid] : []
})
```

The result also includes `jid` (an alias of `id`), `notify`, `verifiedName`, `imgUrl`, `status`, `isContact` (when a username lookup provides it), `source`, and `resolved`. Missing fields remain `undefined`. `findUserId(input, context)` remains available as a backward-compatible helper that returns only `{ phoneNumber, lid }`.

Identity resolution uses WhatsApp-provided identifiers, contact/message metadata, alternate JIDs, and the socket's persistent LID/PN mapping store. The mapping store provides a three-day LRU cache, persistent bidirectional records, batched lookups, in-flight request coalescing, device-ID preservation, Hosted PN/LID support, and PN-to-LID USync lookup. `resolveIdentity('@username')` can resolve a WhatsApp username through the USync contact protocol when WhatsApp returns a match; `findUserByUsername(username, pin?)` exposes that lookup directly, while `fetchContactUsernames(...jids)` retrieves usernames for known JIDs in one request. The result includes `isContact` when the username lookup provides that signal. A LID is opaque: its digits are not a phone number, and WhatsApp does not provide a general reverse network lookup for an unknown LID. If the mapping has not been learned from WhatsApp traffic, history, group metadata, or another supported mapping source, `phoneNumber` remains unavailable. Display names and profile fields are returned only when supplied by message/contact metadata; the resolver never fabricates identity data.

## Blocklist and business

| Method | Returns | Errors |
| --- | --- | --- |
| `fetchBlocklist()` | The blocked jids (LIDs on current accounts) | |
| `updateBlockStatus(jid, action)` | Nothing. `action` is `'block'` or `'unblock'`. The phone number and LID forms are both accepted; blocking needs both, taken from the stored LID mapping | 400 for another action, a jid that is not a user, or a user whose LID or number is not known yet |
| `getBusinessProfile(jid)` | `{ wid, description, website, email, address, category, business_hours }`, or `undefined` for an account that is not a business | 400 for a bad jid |

## Chat modifications

WhatsApp keeps chat state in encrypted "app state" collections shared by all your devices. Each change below is encoded as a patch, sent, and, with `emitOwnEvents` (default), applied locally through the same events a change from another device produces.

### `chatModify(modification, jid)`

| Modification | Effect | Event |
| --- | --- | --- |
| `{ archive: true \| false, lastMessages }` | Archive or unarchive | `chats.update` (`archived`) |
| `{ pin: true \| false }` | Pin or unpin | `chats.update` (`pinned`) |
| `{ mute: untilMs \| null }` | Mute until a time in ms, or unmute | `chats.update` (`muteEndTime`) |
| `{ markRead: true \| false, lastMessages }` | Mark read or unread | `chats.update` (`unreadCount`) |
| `{ clear: true, lastMessages }` | Clear the chat | |
| `{ delete: true, lastMessages }` | Delete the chat | `chats.delete` |
| `{ deleteForMe: { key, timestamp, deleteMedia } }` | Delete one message for you | `messages.delete` |

`lastMessages` is the chat's newest messages, newest first: `[{ key, messageTimestamp }]`. Each key needs `remoteJid`, `id` and `fromMe`, and a `participant` in a group.

| Status | When |
| --- | --- |
| 400 | No app state key yet (sent by the phone after pairing), an unsupported modification, or an incomplete `lastMessages` key |
| 409 | The collection could not be synchronised before the change |
| 428 | The connection closed during the change |
| 502 | The server rejected the patch |

```js
await sock.chatModify({ archive: true, lastMessages: [{ key: message.key, messageTimestamp: message.messageTimestamp }] }, jid)
```

### `star(jid, messages, star)`

Stars or unstars each message in `messages` (`[{ id, fromMe }]`), one patch per message; emits `messages.update` with `starred`. Throws 400 for an empty list.

### `addOrEditContact(jid, contact)` and `removeContact(jid)`

Saves a contact (`{ fullName, firstName, lidJid? }`) to your address book on every device, or removes it. Emits `contacts.upsert`.

### `resyncAppState(collections, isInitialSync)`

Downloads the named collections (`'critical_block'`, `'critical_unblock_low'`, `'regular_high'`, `'regular'`, `'regular_low'`) and applies every change through the usual events. The socket runs it by itself after connecting; call it to recover after an `LTHashMismatchError`.

## Labels and quick replies

Labels and quick replies are WhatsApp Business features, synced through app state.

| Method | Effect | Event |
| --- | --- | --- |
| `addLabel(jid, { id, name, color, predefinedId?, deleted? })` | Creates or edits a label; `deleted: true` deletes it | `labels.edit` |
| `addChatLabel(jid, labelId)`, `removeChatLabel(jid, labelId)` | Labels a chat | `labels.association` |
| `addMessageLabel(jid, messageId, labelId)`, `removeMessageLabel(jid, messageId, labelId)` | Labels a message | `labels.association` |
| `addOrEditQuickReply({ shortcut, message, timestamp? })` | Creates or edits a quick reply; `timestamp` identifies it | |
| `removeQuickReply(timestamp)` | Deletes a quick reply | |

`addLabel` throws 400 without an `id`, `removeQuickReply` without a timestamp.

### `updateMemberLabel(groupJid, label)`

Sets the label shown next to your name in a group, at most 30 characters; an empty string removes it. Throws 400 for a jid that is not a group or a label that is not a string.

## Utilities

| Name | Meaning |
| --- | --- |
| `getChatId(key)` | The chat a message belongs to: its `remoteJid`, or the sender for a broadcast list message. Throws 400 for a key without `remoteJid`, or a broadcast key without `participant` |
| `getMessageLabelNodes(jid, content, message, { hasBizNode? })` | The stanza nodes for the `ai` and `secureMetaServiceLabel` send options. Throws 400 for `ai` outside a private chat |
| `LTHashMismatchError` | Thrown (422) when an app state collection fails its integrity check; carries `patchName` and `version`. Recover with `resyncAppState([patchName])` |
