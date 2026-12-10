# View-once recovery

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0. Based on the view-once handler of
[xhclintohn/Baileys](https://github.com/xhclintohn/Baileys) (toxic-baileys, MIT), redesigned by NABIL (NEO).

A view-once picture, video, round video or voice note sometimes reaches a linked device without its
media keys, so it cannot be downloaded. When the sender also shares the same media as an ordinary
message, that copy carries keys. `handleViewOnce` downloads every view-once it can, and for the rest
waits a short time for such a copy and recovers the media from it.

| Export | Kind |
| --- | --- |
| `handleViewOnce` | helper, returns a handler |
| `downloadViewOnceMessage` | helper |
| `getViewOnceMedia` | helper |
| `isViewOnceMessage` | helper |
| `VIEW_ONCE_MEDIA_TYPES` | constant |

## How a copy is chosen

A copy counts only when all of these hold, so the handler never delivers the wrong file:

1. **Same sender.** The sender is known by every id the message carries (`participant`,
   `participantAlt`, `remoteJid`, `remoteJidAlt`, without devices) and by the LID mapping store, so a
   copy sent from a LID and a view-once addressed by phone number still meet.
2. **Same chat.** The same group, or the private chat with that sender (`sameChatOnly`, default on).
3. **Same media type.** An image never stands in for a video, a video never for a round video.
4. **Close in time.** Within `windowMs` of each other.
5. **Same file, when known.** When the view-once carries its SHA-256, only a copy with that SHA-256
   counts, and the result is `verified: true`. Without it, the newest matching copy is used and the
   result is `verified: false`.

## `handleViewOnce(sock, options?)`

Listens on `messages.upsert`, one message at a time in arrival order.

| Option | Default | Meaning |
| --- | --- | --- |
| `onViewOnce(result)` | none | Called for every recovered view-once |
| `onError(error, message)` | logs a warning | Called with a Rift for every view-once not recovered |
| `download(message)` | `downloadMediaMessage` | Replaces the downloader (a proxy, a cache) |
| `waitMs` | `5000` | How long a view-once without keys waits for a copy |
| `windowMs` | `300000` | How far apart a copy and its view-once may arrive |
| `cacheTtlMs` | `600000` | How long a copy is remembered |
| `maxCopiesPerSender` | `10` | Copies remembered per sender |
| `maxCacheBytes` | `67108864` | Bytes of downloaded copies kept in memory; the oldest go first |
| `sameChatOnly` | `true` | Only a copy from the same chat counts |
| `includeOwn` | `false` | Handle messages sent from this account too |

The result: `{ key, chatJid, sender, type, buffer, mimetype, caption, via, verified, copyKey, message }`,
where `via` is `direct` or `sender-copy`.

The handler:

| Method | Returns |
| --- | --- |
| `recover(message)` | Recovers one view-once now from its keys or a copy already seen; a `VIEW_ONCE_UNRECOVERABLE` Rift otherwise |
| `listPending()` | `[{ key, type, expiresAt }]` for view-once messages still waiting |
| `getStats()` | `{ direct, senderCopy, verified, failed, copiesSeen, evicted, pending, cachedCopies, cacheBytes }` |
| `clearCache()` | Forgets every copy seen so far |
| `idle()` | Resolves once every message received so far has been handled |
| `stop()` | Stops listening and frees the cache; waiting view-once messages are dropped without an error |

Events: `view-once.recovered` (the result), `view-once.pending` (`{ key, type, expiresAt }`) and
`view-once.failed` (`{ key, error }`). A listener or callback that throws is logged and never stops
the handler.

```js
import { handleViewOnce } from 'baileys-neo'

const viewOnce = handleViewOnce(sock, {
	onViewOnce: async ({ chatJid, type, buffer, verified }) => {
		await sock.sendMessage(chatJid, { [type === 'audio' ? 'audio' : type === 'image' ? 'image' : 'video']: buffer })
	},
	onError: (error) => console.log(error.format())
})
```

Errors: `INVALID_ARGUMENT` with `field` set to `sock`, `options` or the option name;
`VIEW_ONCE_UNRECOVERABLE` (in the `MEDIA_DOWNLOAD_FAILED` family) when no copy matched before the
wait ended; `MEDIA_DOWNLOAD_FAILED` with the original error as `cause` when a download failed.

## `downloadViewOnceMessage(sock, message)`

Downloads a view-once whose keys are present and resolves to a `Buffer`; resolves to `null` when the
message is not view-once media or has no keys. A failed download is `MEDIA_DOWNLOAD_FAILED`.

## `getViewOnceMedia(content)` and `isViewOnceMessage(content)`

Read `viewOnceMessage`, `viewOnceMessageV2`, `viewOnceMessageV2Extension` (also inside a
disappearing message) and the `viewOnce` flag on the media. `getViewOnceMedia` returns
`{ field, type, media, keys }` or `null`; `keys` says whether it can be downloaded directly.

## `VIEW_ONCE_MEDIA_TYPES`

`{ imageMessage: 'image', videoMessage: 'video', ptvMessage: 'ptv', audioMessage: 'audio' }`.
