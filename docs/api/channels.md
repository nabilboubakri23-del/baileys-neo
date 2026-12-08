# Channels

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

WhatsApp Channels (newsletters): creating and managing a channel, following, reacting, reading posts and live counts. Every API on this page is covered by `test/channels-api.test.mjs`. Errors are Boom errors; the status codes are listed in the README under [Errors](../../README.md#errors).

Channel jids end in `@newsletter`. Every method that takes one throws 400 for another jid. Most methods are GraphQL (MEX) queries: an error the server returns is thrown as `GraphQL server error: …` with the server's code as status when it is an HTTP code (403 not an admin, 404 unknown channel) and 400 otherwise; an answer without the expected data is 422.

- [Creating and reading](#creating-and-reading): `newsletterCreate`, `newsletterMetadata`, `newsletterSubscribers`, `newsletterFetchAllSubscribe`
- [Following](#following): `newsletterFollow`, `newsletterUnfollow`, `newsletterMute`, `newsletterUnmute`
- [Editing](#editing): `newsletterUpdate`, `newsletterUpdateName`, `newsletterUpdateDescription`, `newsletterUpdatePicture`, `newsletterRemovePicture`
- [Posts](#posts): `newsletterReactMessage`, `newsletterFetchMessages`, `subscribeNewsletterUpdates`, `encodeNewsletterMessage`
- [Administration](#administration): `newsletterAdminCount`, `newsletterChangeOwner`, `newsletterDemote`, `newsletterDelete`

## Creating and reading

### `newsletterCreate(name, description?)`

Creates a channel owned by you. Returns:

| Field | Meaning |
| --- | --- |
| `id` | The channel jid |
| `name`, `description` | As created |
| `creation_time` | Seconds since 1970 |
| `invite` | Invite code; the link is `https://whatsapp.com/channel/` + code |
| `subscribers` | Follower count (`0` for a new channel) |
| `verification` | `'VERIFIED'` or `'UNVERIFIED'` |
| `picture` | `{ id, directPath }`, or `undefined` while the channel has none |
| `mute_state` | `'ON'` or `'OFF'` |

Throws 400 for an empty name; 422 for an answer without an id.

### `newsletterMetadata(type, key)`

`type` is `'jid'` with the channel jid, or `'invite'` with the invite code or the whole `whatsapp.com/channel/…` link (`'id'` is read as `'jid'`). Returns the channel's metadata as the server sends it (`id`, `thread_metadata`, `viewer_metadata`), or `null`.

### `newsletterSubscribers(jid)` and `newsletterFetchAllSubscribe()`

`newsletterSubscribers` returns `{ subscribers }`. `newsletterFetchAllSubscribe` returns the channels this account follows.

## Following

`newsletterFollow(jid)`, `newsletterUnfollow(jid)`, `newsletterMute(jid)` and `newsletterUnmute(jid)` each return the server's answer for the channel. A muted channel sends no notifications.

## Editing

These need the owner or an admin role.

| Method | Effect |
| --- | --- |
| `newsletterUpdate(jid, updates)` | Applies `{ name?, description?, picture? }` in one request |
| `newsletterUpdateName(jid, name)` | Renames; 400 for an empty name |
| `newsletterUpdateDescription(jid, description)` | Sets the description; an empty string clears it |
| `newsletterUpdatePicture(jid, image)` | Sets the picture from a buffer, stream or `{ url }`, cropped to 640 × 640 JPEG |
| `newsletterRemovePicture(jid)` | Removes the picture |

## Posts

Post to a channel with `sendMessage(channelJid, content)`: text, images, videos, audio, polls and the rest. Channel posts are not end-to-end encrypted; `encodeNewsletterMessage(message)` returns the plain protobuf bytes the socket sends for them.

### `newsletterReactMessage(jid, serverId, emoji?)`

Reacts to a post. `serverId` is the post's `server_id` (from `newsletterFetchMessages` or a received post); leave `emoji` out to remove your reaction. Throws 400 without a `serverId`.

### `newsletterFetchMessages(jid, count, since?, after?)`

Fetches up to `count` posts: those after the time `since` (seconds), or after the post `after` (a `server_id`). Returns the server's `message_updates` node; each `<message>` child carries `server_id` and the post. Throws 400 for a count that is not a positive whole number.

### `subscribeNewsletterUpdates(jid)`

Asks for live view and reaction counts of the channel for a while. Returns `{ duration }` (seconds, as a string) or `null`. The counts arrive as the `newsletter.view` and `newsletter.reaction` events.

## Administration

| Method | Returns |
| --- | --- |
| `newsletterAdminCount(jid)` | The number of admins |
| `newsletterChangeOwner(jid, userJid)` | Nothing; makes an admin the owner |
| `newsletterDemote(jid, userJid)` | Nothing; removes an admin |
| `newsletterDelete(jid)` | Nothing; deletes the channel for good |

`userJid` must be a phone number or LID user jid (400 otherwise).

## Events

| Event | Payload |
| --- | --- |
| `newsletter.reaction` | `{ id, server_id, reaction: { code, count } }` |
| `newsletter.view` | `{ id, server_id, count }` |
| `newsletter-settings.update` | `{ id, update }` |
| `newsletter-participants.update` | `{ id, author, user, action, new_role }` |
