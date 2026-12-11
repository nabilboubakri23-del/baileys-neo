# History-sync chunk queue

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0. Based on `src/Utils/history-chunk-queue.ts` of
[xhclintohn/Baileys](https://github.com/xhclintohn/Baileys) (toxic-baileys, MIT), redesigned by NABIL (NEO).

After pairing, the phone sends the account's history as a run of history-sync notifications. Each
one points at a compressed, encrypted file (the first one may carry its data inline) that has to be
downloaded, decoded and emitted as `messaging-history.set`. Handled one by one as they arrive:

- several notifications can download at once and finish out of order;
- every decoded chunk stays in memory until it is emitted, so a burst means a memory spike;
- a redelivered notification is downloaded and emitted twice;
- one failed download (a CDN hiccup) loses that chunk for good.

Every socket now puts history-sync chunks through a queue that fixes all four. The
`messaging-history.set` payload is the same as before: same fields, same `isLatest`, `chunkOrder`
and `peerDataRequestSessionId`.

| Export | Kind |
| --- | --- |
| `makeHistoryChunkQueue` | helper, returns a queue |
| `isRetryableHistoryError` | helper |
| `HISTORY_CHUNK_STATUSES` | constant |
| `DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS` | constant |
| `sock.historySyncQueue` | the socket's queue, or `null` when turned off |

## What the queue does

1. **Dedupe.** A chunk already applied, or already in the queue, is not processed again: it is
   recognised by its message id and by its file (`fileEncSha256`, `fileSha256`, or a hash of the inline
   payload), so the same file under another message id counts too. A redelivery while the first copy
   is still held shares its result. The last `rememberCompleted` applied chunks are remembered, each by
   its message id and its file. A chunk that failed is not remembered, so a redelivery tries it again.
2. **Backpressure.** At most `maxQueued` chunks are held at once (queued, downloading, waiting or
   applying). `enqueue` waits for room; waiting producers are admitted first come, first served.
3. **Download.** At most `concurrency` downloads run at once. A download that fails with a retryable
   error is tried again after `retryDelayMs`, doubled each time up to `maxRetryDelayMs` (or the error's
   `retryAfter` when longer), at most `maxRetries` times. `downloadTimeoutMs` bounds one attempt.
4. **Apply.** One chunk at a time. Chunks of the ordered sync types (INITIAL_BOOTSTRAP, FULL, RECENT
   by default) are applied in `chunkOrder` among the chunks of that type the queue holds, so a chunk
   that finished downloading early waits for the ones before it. Other types (PUSH_NAME, ON_DEMAND ...)
   apply as soon as they are downloaded. A missing `chunkOrder` is logged and counted in `gaps`; the
   queue never waits for a chunk it has not received. A downloaded chunk waits for an earlier chunk
   that is still downloading or retrying at most `maxOrderWaitMs` (60 s by default); then it applies
   anyway, counted in `orderTimeouts`, so a download that hangs cannot hold back the rest. The apply
   step is never retried: it emits events, and emitting twice would duplicate history.

## Socket option `historySyncQueue`

```js
const sock = makeWASocket({
    auth,
    historySyncQueue: { concurrency: 2, maxQueued: 8, background: true }
})
sock.ev.on('messaging-history.chunk', ({ id, syncType, chunkOrder, progress, status, error }) => {
    if (status === 'failed') console.warn('history chunk lost', chunkOrder, error.code)
})
```

| Value | Meaning |
| --- | --- |
| `{}` (default) | The queue with its defaults. Message processing waits until each chunk is applied, as before, so downloads run one at a time; dedupe, retries and events apply. |
| `{ background: true, ... }` | Message processing goes on once a chunk is admitted (after waiting for room), so up to `concurrency` downloads run while the order of `messaging-history.set` among history chunks is kept. `messaging-history.set` then comes later than the other events of the same message (and possibly after later messages), not before them. A chunk that fails is reported by the `messaging-history.chunk` event and logged, not thrown. |
| `false` | No queue: each notification is downloaded inline as in earlier versions. |

The options are those of `makeHistoryChunkQueue` below, without `download` and `logger` (the socket
supplies them). An invalid value throws `INVALID_ARGUMENT` from `makeWASocket`, naming the option in
`error.field` (`historySyncQueue` when it is neither an object nor `false`, `background` when that is not
a boolean). With the default (not `background`), a chunk that fails for good makes message processing
throw its Rift, as the inline download threw before.

The queue stops with the socket, as `stop(reason, { finishInFlight: true })`: queued and retrying chunks
are cancelled, but a chunk already downloading or downloaded is still applied, since the phone already
got its receipt and will not send it again (the inline download behaved the same way).

`sock.historySyncQueue` gives the socket's queue: `getStats()`, `list()`, `idle()`, `stopped`, `stop()`.

## `makeHistoryChunkQueue(options)`

| Option | Default | Meaning |
| --- | --- | --- |
| `download(notification)` | required | Downloads and decodes one notification; the socket uses `downloadAndProcessHistorySyncNotification` |
| `concurrency` | `1` | Downloads at a time |
| `maxQueued` | `16` | Chunks held at once; `enqueue` waits for room |
| `maxRetries` | `2` | Retries of a download that failed with a retryable error |
| `retryDelayMs` | `1000` | First retry delay, doubled each retry |
| `maxRetryDelayMs` | `30000` | Longest retry delay |
| `downloadTimeoutMs` | `0` | Time limit of one attempt (`TIMED_OUT`, retryable); 0 for none |
| `rememberCompleted` | `500` | Applied chunks remembered to recognise redeliveries (by message id and file) |
| `maxOrderWaitMs` | `60000` | Longest wait of a downloaded ordered chunk for an earlier chunk still held; 0 waits without limit |
| `orderedSyncTypes` | `[0, 2, 3]` | `HistorySyncType` values applied in `chunkOrder` (INITIAL_BOOTSTRAP, FULL, RECENT) |
| `isRetryable(error)` | `isRetryableHistoryError` | Which download errors are retried |
| `onEvent(event)` | none | Called for every step of every chunk; a listener that throws is logged |
| `logger` | silent | Pino-style logger |

The queue:

| Method | Returns |
| --- | --- |
| `enqueue({ id?, notification, apply })` | Once admitted: `{ id, done }`; `done` resolves `{ id, status, syncType, chunkOrder, attempts }` with `status` `applied` or `duplicate`, and rejects with a Rift when the chunk fails or is cancelled |
| `push(chunk)` | `enqueue` then `done` |
| `list()` | `[{ id, syncType, chunkOrder, progress, state, attempt }]` for the chunks held now |
| `getStats()` | `{ queued, downloading, retrying, waiting, applying, held, waitingForRoom, enqueued, applied, duplicates, failed, cancelled, retries, gaps, orderTimeouts, maxHeld, remembered, lastAppliedOrder, stopped }` |
| `idle()` | Resolves once nothing is held, downloading or applying (a download dropped by `stop()` does not count) |
| `stopped` | Whether `stop()` was called |
| `stop(reason?, { finishInFlight? })` | Admits nothing more and starts no download; cancels every producer waiting for room and every chunk not yet downloading with `CANCELLED`, and clears retry timers. Downloads still running are dropped, unless `finishInFlight`: then chunks downloading or downloaded are applied (a failed one is not retried). An apply already running finishes |

`apply(data, { id, syncType, chunkOrder, progress, attempt })` receives what `download` returned.

## `isRetryableHistoryError(error)`

`true` for network errors (`CONNECTION_LOST`, and `fetch failed` or a stream error whose cause chain
holds a transient network code such as `ECONNRESET`, `UND_ERR_SOCKET`, `UND_ERR_CONNECT_TIMEOUT` or
`ERR_STREAM_PREMATURE_CLOSE`), `TIMED_OUT`, `RATE_LIMITED`, `HTTP_ERROR`, `SERVER_UNAVAILABLE`, and
`MEDIA_DOWNLOAD_FAILED` with a 5xx, 408 or 429 status. `false` for a
rejected address (`MEDIA_URL_REJECTED`), a failed integrity check, a 4xx such as an expired file (404,
410), a corrupt payload, and anything else not marked retryable. Any thrown value is accepted.

## Events

`messaging-history.chunk` (socket) and `onEvent` (queue) carry
`{ id, syncType, chunkOrder, progress, status, attempt, pending, error?, delayMs? }`:

| `status` | When |
| --- | --- |
| `queued` | Admitted |
| `downloading` | An attempt starts (`attempt` counts them) |
| `retrying` | An attempt failed with a retryable error; `error` and `delayMs` say why and how long |
| `waiting` | Downloaded, waiting for an earlier chunk of its sync type |
| `applying` | `apply` starts |
| `applied` | `apply` finished |
| `duplicate` | Recognised as a chunk already applied or held |
| `failed` | Download failed for good, or `apply` threw; `error` is a Rift |
| `cancelled` | Dropped by `stop()` |

`progress` is the phone's own percentage when it sent one; `pending` is how many chunks the queue holds.

## Errors

| Code | When |
| --- | --- |
| `INVALID_ARGUMENT` | A bad option (`operation: 'makeHistoryChunkQueue'`) or chunk (`operation: 'enqueueHistoryChunk'`); `field` names it |
| `MEDIA_DOWNLOAD_FAILED` (or the download's own Rift, such as `MEDIA_INTEGRITY_FAILED` or `TIMED_OUT`) | The download failed for good; a foreign error is the `cause` |
| `TIMED_OUT` | An attempt took longer than `downloadTimeoutMs` |
| `INTERNAL` (or `apply`'s own Rift) | `apply` threw (`operation: 'applyHistoryChunk'`) |
| `CANCELLED` | The queue was stopped (`operation: 'stopHistoryChunkQueue'`), or `enqueue` was called after it or was waiting for room when it stopped (`operation: 'enqueueHistoryChunk'`) |

## Compared with toxic

The toxic queue processes every chunk in one loop with no download concurrency, holds any number of
chunks, retries every stage (including the one that emits events, so a retry can emit a chunk twice),
remembers failed chunks so a redelivery is ignored, dedupes by message id only, and reports through
the logger. This one bounds what it holds with backpressure, downloads in parallel while keeping the
apply order, retries only downloads and only for errors that can succeed, dedupes by file as well,
lets a failed chunk come again, cancels cleanly on stop, and reports every step as a typed event with
Rift errors and stats.

Tests: `test/history-chunk-queue.test.mjs`.
