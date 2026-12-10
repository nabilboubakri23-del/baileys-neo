# Group and channel status

A group status is a story posted into a group, and a channel status is a story posted to a newsletter. This layer builds the stanzas the official client sends, emits an event for each one, and decodes the incoming ones.

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

```ts
await sock.sendGroupStatus(groupJid, { text: 'Tonight, 8pm' })
await sock.sendChannelStatus(channelJid, { image: { url: 'https://example.com/a.jpg' }, caption: 'New drop' })
```

## Group status

### `sendGroupStatus(jid, content, options?)`

Posts a group status. `content` is any message content this library builds (`text`, `image`, `video`, `audio`, `sticker`). Options are `statusSourceType` (one of `StatusSourceType`), `backgroundColor` and `font`.

The status goes out as `groupStatusMessageV2` with a fresh 32-byte `messageSecret`, a `posterStatusId`, `isGroupStatus`, the source type and a `groupStatus` attribution naming the poster. Media payloads also carry `mediaDomainInfo` with the E2EE media key domain and the media key. It returns the built `WAMessage` and emits `group-status.sent` with `{ jid, id, posterStatusId, sourceType, hasMedia }`.

### `sendGroupMusicStatus(jid, content, options?)`

Posts a video group status with embedded music metadata. `content` is `{ video, caption?, music }`, where `music` needs `songId`, `title` and `author` and may carry `artistAttribution`, `isExplicit`, `songStartTimeInMs`, `derivedContentStartTimeInMs`, `durationMs`, `artworkDirectPath`, `artworkUrl`, `artworkSha256` (also accepted as `sha`), `artworkEncSha256` and `artworkMediaKey` (also accepted as `mediaKey`). All of them land in the video's `embeddedMusic`; the music attribution rides along as a `MUSIC` status attribution carrying `authorName`, `songId` and `title`.

### `sendGroupStatusBatch(jids, content, options?)`

Posts the same content to several groups, one after another, and waits `options.delayMs` (750 by default) between them. It returns one `{ jid, ok, message, id }` per group, or `{ jid, ok: false, error }` when that group failed; one failure does not stop the batch.

### `deleteGroupStatus(jid, key)`

Deletes a group status the way the official client does: a `REVOKE` protocol message, encrypted with the group sender key and sent on the status channel. `key` needs an `id`. The addressing mode is read from the group metadata (LID by default). Emits `group-status.deleted` with `{ jid, id, statusId }`.

## Channel status

### `sendChannelStatus(jid, content, options?)`

Posts a status to a newsletter: a `status` stanza with the message encoded as `plaintext`. `options.type` defaults to `text`. It returns `{ id, channelJid, message }` and emits `channel-status.sent`.

### `decodeChannelStatus(node)`

Decodes an incoming status stanza from a newsletter into `{ id, channelJid, type, serverId, messageTimestamp, offline, text, backgroundArgb, font, message }`. Returns `undefined` for a stanza that is not from a newsletter or carries no plaintext.

Incoming newsletter statuses are also emitted as `channel-status.receive` from the socket's `CB:status` listener.

## Constants

`StatusSourceType` (`IMAGE` 0, `VIDEO` 1, `AUDIO` 3, `TEXT` 4), `StatusAttributionType` (`GROUP_STATUS` 1, `MUSIC` 2) and `MediaKeyDomainE2EE` (1) are exported from `src/Socket/group-status.js`.
