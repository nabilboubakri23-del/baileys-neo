# Errors: Rift

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Every error Baileys-Neo raises is a **Rift**: one error system for the whole library, built for WhatsApp. A Rift says what broke, which call and argument, whether trying again can help (and whether the library already does), and what to do about it. It prints as a colored block in a terminal and as plain JSON in logs. Tests: `test/rift.test.mjs`, `test/library-hardening.test.mjs`.

```js
import makeWASocket, { Rift } from 'baileys-neo'

const sock = makeWASocket({ auth: state, sessionId: 'bot-1' })

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection !== 'close') return
    const error = lastDisconnect.error
    console.error(error)
    if (error.retryable) setTimeout(start, error.retryAfter ?? 1000)
    else if (error.is('LOGGED_OUT', 'SESSION_CLOSED')) removeAuthState()
})
```

```text
✖ Rift LOGGED_OUT · 401 · auth
  Stream Errored (conflict)
  jid      212600000000@s.whatsapp.net
  session  bot-1
  reason   loggedOut
  retry    no · delete the auth state and pair again
  at ...
```

## Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `code` | string | Stable, upper snake case: what went wrong (the catalog below). Codes never change meaning. |
| `message` | string | What happened, in words. |
| `statusCode` | number | The status; connection errors keep their `DisconnectReason` numbers. |
| `category` | string | `connection`, `auth`, `session`, `protocol`, `server`, `message`, `media`, `validation`, `plugin`, `dependency`, `rate-limit`, `operation` or `internal`. |
| `retryable` | boolean | Whether trying the same thing again later can succeed. Matches the default reconnect policy for every `DisconnectReason`. |
| `retryAfter` | number? | How long to wait first, in ms, when known (`RESTART_REQUIRED`: 0, `RATE_LIMITED`: 60000). |
| `handledBy` | `'library'`? | Set when Baileys-Neo already recovers on its own, so the caller has nothing to do (`SIGNAL_SESSION_MISSING`, `APP_STATE_*`). |
| `hint` | string? | What to do: `pair again`, `fix the argument named by error.field`, `reconnect with backoff` ... |
| `operation` | string? | The call that failed: `sendMessage`, `groupParticipantsUpdate`, `poll`, `definePlugin` ... Always set by the thrower, and every error the library raises names one (tested): the public function, a socket member, or `receive:<what>` (`receive:call`, `receive:offline`, `receive:frame`) for problems in what WhatsApp sent. Rift never guesses it from the message. |
| `field` | string? | The argument that was wrong, on validation errors: `options`, `jid`, `buttons` ... |
| `jid` | string? | The account it happened to (the socket's own number, without the device, on connection errors). |
| `sessionId` | string? | The socket's `sessionId` option, for processes running several sessions. |
| `disconnectReason` | string? | Why WhatsApp ended the connection, as a `DisconnectReason` name. |
| `data` | any | Details. Server errors keep `{ serverCode, text }`. `null` when there are none. |
| `cause` | any | The error that led to it. |
| `isOperational` | boolean | `true` for expected conditions (network, account, input); `false` for `INTERNAL` and `UNKNOWN`, which point at a bug. |
| `timestamp` | number | When it happened (ms since the epoch). |

## API

| API | Returns | Meaning |
| --- | --- | --- |
| `new Rift(code, message?, options?)` | `Rift` | `new Rift('INVALID_ARGUMENT', 'poll: "values" must be an array', { data })`. The catalog fills the status, category, retry advice and hint; options override them. Your own upper snake case codes work too. |
| `error.is(...codes)` | boolean | `error.is('LOGGED_OUT', 'SESSION_CLOSED')`. True for a code and every code that refines it: an `INVALID_JID` is also `is('INVALID_ARGUMENT')`. |
| `error.format({ colors?, stack?, cause? })` | string | The block for the terminal, colored by category (red for auth, yellow for connection, magenta for session ...) and retry advice (green yes, red no). Colors default to on in a terminal or with `FORCE_COLOR`, off with `NO_COLOR`; without colors the text is identical. |
| `console.log(error)` | | Shows `format()` with the stack, colored when the console is. |
| `error.toString()` | string | One line: `Rift [CODE status] message (jid=..., session=..., reason=..., retryable=...)`. |
| `error.toJSON({ stack?, redact? })` | object | Plain data for logs and APIs: no stack unless asked, the cause summarized. `data` is redacted by default: secret keys (`privKey`, `mediaKey`, `token`, `password` ...) become `[redacted]`, Buffers `[binary N bytes]`, cycles `[circular]`; `redact: false` keeps it exactly. `format()` and `console.log` redact the same way. `JSON.stringify(error)` uses it. |
| `error.toResponse({ expose? })` | `{ statusCode, headers, payload }` | An HTTP answer for a bot's own API or dashboard: a valid HTTP status, `Retry-After` when the wait is known, and a payload with `code`, `message`, `retryable`, `field`, `operation`. As with Boom, a 5xx or a bug never leaks its message or `data` (a 5xx sends the catalog's plain message, a bug `An internal server error occurred`); `expose: true` sends everything. |
| `error.withContext({ jid, sessionId, disconnect })` | `this` | Adds what is missing. |
| `Rift.from(value, context?)` | `Rift` | Any thrown value as a Rift, never throwing: a Rift is kept, a catalog `code` or a status (`statusCode`, `status`, Boom's `output.statusCode`) is read, Node.js network errors become `CONNECTION_LOST`, anything else `INTERNAL` or `UNKNOWN` with it as the cause. |
| `Rift.disconnect(statusCode, message?, options?)` | `Rift` | The error for a connection WhatsApp ended: the precise code for the status (`440` is `CONNECTION_REPLACED`), its `disconnectReason` and retry advice. |
| `Rift.shouldReconnect(value)` | boolean | Whether reconnecting after this error can help. |
| `Rift.server(errorNode, options?)` | `Rift` | The error for an `<error code text/>` WhatsApp answered with: 400 `SERVER_BAD_REQUEST`, 401 `NOT_AUTHORIZED`, 403 `NOT_ALLOWED`, 404 `ITEM_NOT_FOUND`, 406 `NOT_ACCEPTABLE`, 409 `SERVER_CONFLICT`, 429 `RATE_LIMITED`, 503 `SERVER_UNAVAILABLE`, else `SERVER_ERROR`. `data` keeps `serverCode` and `text`. |
| `Rift.wrap(value, code, message?, options?)` | `Rift` | Boom's `boomify`: any thrown value under a code you choose, with it as the `cause` and its stack kept. A Rift is kept as it is unless `override: true`. |
| `Rift.assert(condition, code, message?, options?)` | | Throws the Rift when the condition is falsy; the stack starts at the caller. A TypeScript assertion. |
| `Rift.fromJSON(json)` | `Rift` | A Rift again from `toJSON()`, for errors sent between worker threads or processes; a full round trip. |
| `Rift.isRift(value, ...codes)` | boolean | Type guard; with codes, also checks `is(...codes)`. |
| `Rift.CODES`, `RIFT_CODES` | object | The frozen catalog. |
| `Rift.CATEGORY_COLORS`, `RIFT_CATEGORY_COLORS` | object | The color of each category. |

The socket option `sessionId` (a string) is carried by every connection error of that socket.

## Catalog

| Code | Status | Category | Retry | Refines | Hint |
| --- | --- | --- | --- | --- | --- |
| `CONNECTION_CLOSED` | 428 | connection | yes |  | reconnect |
| `CONNECTION_LOST` | 408 | connection | yes |  | reconnect |
| `CONNECTION_FAILED` | 500 | connection | yes |  | reconnect with backoff |
| `CONNECTION_REPLACED` | 440 | connection | no |  | close the other client before reconnecting |
| `RESTART_REQUIRED` | 515 | connection | yes (at once) |  | reconnect now |
| `SERVICE_UNAVAILABLE` | 503 | connection | yes |  | reconnect with backoff |
| `HANDSHAKE_FAILED` | 502 | connection | yes |  | reconnect; if it repeats, something on the network is altering the connection |
| `NOT_AUTHENTICATED` | 428 | connection | yes |  | wait for connection "open" before calling |
| `SOCKET_DESTROYED` | 428 | connection | no |  | create a new socket |
| `LOGGED_OUT` | 401 | auth | no |  | delete the auth state and pair again |
| `SESSION_CLOSED` | 401 | auth | no |  | pair again |
| `FORBIDDEN` | 403 | auth | no |  | check that the account is not banned or restricted |
| `MULTIDEVICE_MISMATCH` | 411 | auth | no |  | pair again |
| `QR_EXPIRED` | 408 | auth | no |  | call connect() again for new QR codes |
| `ALREADY_PAIRED` | 409 | auth | no |  | log out or use a new auth state to pair again |
| `PAIRING_FAILED` | 422 | auth | no |  | pair again |
| `BAD_SESSION` | 500 | session | yes |  | reconnect; pair again if it keeps happening |
| `AUTH_STATE_CORRUPT` | 422 | session | no |  | restore the auth files from a backup or pair again |
| `AUTH_STATE_CONFLICT` | 409 | session | no |  | delete it or choose another location |
| `DECRYPTION_FAILED` | 422 | session | no |  | check the encryption key |
| `ENCRYPTION_FAILED` | 500 | session | no |  | check the recipient sessions; report it if it persists |
| `SIGNAL_SESSION_MISSING` | 404 | session | library |  | nothing; the library asks the sender to retry |
| `SIGNAL_INVALID_MESSAGE` | 422 | session | library |  | nothing; the message cannot be decrypted |
| `APP_STATE_KEY_MISSING` | 404 | session | library |  | nothing; the library resyncs when the key arrives from the phone |
| `APP_STATE_MISMATCH` | 422 | session | library |  | nothing; the library resyncs the collection from a snapshot |
| `APP_STATE_SYNC_FAILED` | 502 | session | library |  | nothing; the library resyncs on the next sync |
| `BINARY_DECODE_FAILED` | 422 | protocol | no |  | report it with the data field |
| `INVALID_STANZA` | 422 | protocol | no |  | report it with the data field |
| `UNEXPECTED_RESPONSE` | 422 | protocol | no |  | report it with the data field |
| `SERVER_ERROR` | 500 | server | no |  | read data.serverCode and data.text |
| `SERVER_BAD_REQUEST` | 400 | server | no | `SERVER_ERROR` | check the arguments; data.text says what WhatsApp disliked |
| `NOT_AUTHORIZED` | 401 | server | no | `SERVER_ERROR` | the account lacks the right; in a group, it must be an admin |
| `NOT_ALLOWED` | 403 | server | no | `SERVER_ERROR` | the account cannot do this here: not a participant, a locked setting, or a restriction |
| `ITEM_NOT_FOUND` | 404 | server | no | `SERVER_ERROR` | check the jid or id; the group, channel or item may be gone |
| `NOT_ACCEPTABLE` | 406 | server | no | `SERVER_ERROR` | the value is out of range or the feature is off for this chat |
| `SERVER_CONFLICT` | 409 | server | no | `SERVER_ERROR` | it is already done: already a member, already exists |
| `SERVER_UNAVAILABLE` | 503 | server | yes (5 s) | `SERVER_ERROR` | retry with backoff |
| `MESSAGE_REJECTED` | 502 | message | no |  | check the recipient and the content |
| `ACK_TIMEOUT` | 408 | message | yes |  | resend |
| `MEDIA_UPLOAD_FAILED` | 502 | media | yes |  | retry the upload |
| `MEDIA_UPLOAD_TIMEOUT` | 504 | media | yes |  | retry the upload |
| `MEDIA_DOWNLOAD_FAILED` | 502 | media | yes |  | retry, or request a re-upload |
| `MEDIA_INTEGRITY_FAILED` | 422 | media | yes | `MEDIA_DOWNLOAD_FAILED` | download it again; if it repeats, request a re-upload |
| `MEDIA_URL_REJECTED` | 403 | media | no | `MEDIA_DOWNLOAD_FAILED` | nothing to fix; the message points outside WhatsApp media servers and was not fetched |
| `VIEW_ONCE_UNRECOVERABLE` | 404 | media | no | `MEDIA_DOWNLOAD_FAILED` | it arrived without keys and no copy from the sender matched; ask the sender to send it again |
| `MEDIA_REUPLOAD_FAILED` | 404 | media | no |  | the media is gone from the sender device |
| `MEDIA_TOO_LARGE` | 413 | media | no |  | send a smaller file |
| `MEDIA_PROCESSING_FAILED` | 500 | media | no |  | check the file; data holds the details |
| `LINK_PREVIEW_BLOCKED` | 403 | media | no |  | only public addresses are fetched |
| `LINK_PREVIEW_FAILED` | 502 | media | yes |  | send the message without a preview |
| `INVALID_ARGUMENT` | 400 | validation | no |  | fix the argument named by error.field |
| `INVALID_JID` | 400 | validation | no | `INVALID_ARGUMENT` | pass a full jid: 212600000000@s.whatsapp.net, ...@lid, ...@g.us or ...@newsletter |
| `PLUGIN_CONFLICT` | 409 | plugin | no |  | rename, replace or remove the other plugin |
| `PLUGIN_NOT_READY` | 428 | plugin | yes |  | wait for the plugin to start |
| `PLUGIN_PERMISSION_DENIED` | 403 | plugin | no |  | grant the permission or change the policy |
| `PLUGIN_DEPENDENCY_FAILED` | 424 | plugin | no |  | fix the dependency first |
| `PLUGIN_TIMEOUT` | 408 | plugin | no |  | make the hook faster or raise its timeout |
| `DEPENDENCY_MISSING` | 501 | dependency | no |  | install the package named in the message |
| `NOT_SUPPORTED` | 501 | dependency | no |  | use another API |
| `UPGRADE_REQUIRED` | 426 | dependency | no |  | upgrade Node.js |
| `TIMED_OUT` | 408 | operation | yes |  | retry |
| `CANCELLED` | 499 | operation | no |  | nothing; the operation was cancelled |
| `CONFLICT` | 409 | operation | no |  | wait for the other operation to finish |
| `NOT_FOUND` | 404 | operation | no |  | check the id or key |
| `NOT_CONFIGURED` | 428 | operation | no |  | configure it first, as the message says |
| `HTTP_ERROR` | 502 | operation | yes |  | retry later |
| `SCHEDULER_QUEUE_FULL` | 429 | rate-limit | yes |  | wait for queued messages to drain |
| `RATE_LIMITED` | 429 | rate-limit | yes (60 s) |  | slow down and retry later |
| `INTERNAL` | 500 | internal | no |  | report it with the cause |
| `UNKNOWN` | 500 | internal | no |  | report it with the cause |

**Retry** says whether trying again later can succeed. `library` means Baileys-Neo already recovers on its own (it asks the sender to retry, resyncs app state) and the caller has nothing to do. **Refines** names the broader code: `error.is('INVALID_ARGUMENT')` is true for an `INVALID_JID`, and `error.is('SERVER_ERROR')` for every server code.

`AuthDecryptError` (`DECRYPTION_FAILED`), `AuthFileCorruptError` (`AUTH_STATE_CORRUPT`) and `LTHashMismatchError` (`APP_STATE_MISMATCH`) extend Rift and keep their names and fields.

## Upgrading from Boom

v3 removes Boom. `@hapi/boom` is no longer a dependency, and errors no longer have `isBoom`, `output`, `reformat`, `typeof` or `isServer`.

| v2 (Boom) | v3 (Rift) |
| --- | --- |
| `error.output.statusCode` | `error.statusCode` |
| `error.output.statusCode === DisconnectReason.loggedOut` | `error.is('LOGGED_OUT')`, or `!error.retryable` to stop reconnecting |
| `error.isBoom` | `error instanceof Rift` |
| `error.output.payload` | `error.toJSON()` |
| `(lastDisconnect.error as Boom)` | `lastDisconnect.error` (typed `Rift`) |
| `new Boom(message, { statusCode: 400 })` | `new Rift('INVALID_ARGUMENT', message)` |
| `Boom.boomify(error, { statusCode })` | `Rift.wrap(error, 'CODE')` |
| `Boom.notFound()`, `Boom.badRequest()` ... | `new Rift('NOT_FOUND')`, `new Rift('INVALID_ARGUMENT', message)` |
| `error.output.payload` sent to a client | `error.toResponse()` (5xx and bugs stay private, like Boom) |
| server `error.output.statusCode === 404` | `error.is('ITEM_NOT_FOUND')`; any server error: `error.is('SERVER_ERROR')` |
| a Boom from your own code | `Rift.from(error)` reads it |

## Rift and Boom, side by side

| | Boom | Rift |
| --- | --- | --- |
| Stable code per error | no, a status only | 70 codes, typed |
| WhatsApp disconnect reasons | `Unknown` for 440, 515 | precise code, `disconnectReason`, retry advice tested against the reconnect policy |
| Which call and argument | no | `operation`, `field` |
| Server errors | status only | `ITEM_NOT_FOUND`, `NOT_ALLOWED`, `NOT_AUTHORIZED` ... in a family |
| Retry advice | no | `retryable`, `retryAfter`, `handledBy`, `hint` |
| Account and session | no | `jid`, `sessionId` |
| Safe client answer | `output.payload`, 5xx hidden | `toResponse()`, 5xx and bugs hidden, `Retry-After` |
| Wrap a foreign error | `boomify` (mutates it) | `wrap` (keeps it as the cause) |
| Read any thrown value | no | `Rift.from`, never throws |
| Across threads | no | `toJSON` / `fromJSON` round trip |
| Logs | `data` printed as is | secrets and binaries redacted by default |
| Terminal | plain | colored block, `NO_COLOR` aware |
| Dependency | `@hapi/boom` + `@hapi/hoek` | none |
