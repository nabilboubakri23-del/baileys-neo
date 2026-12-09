# Errors: Rift

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Every error Baileys-Neo raises is a **Rift**: one error system for the whole library, built for WhatsApp. A Rift says what broke, where, whether trying again can help, and what to do about it. It prints as a colored block in a terminal and as plain JSON in logs. Tests: `test/rift.test.mjs`, `test/library-hardening.test.mjs`.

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
| `category` | string | `connection`, `auth`, `session`, `protocol`, `message`, `media`, `validation`, `plugin`, `dependency`, `rate-limit`, `operation` or `internal`. |
| `retryable` | boolean | Whether trying the same thing again can succeed. Matches the default reconnect policy for every `DisconnectReason`. |
| `retryAfter` | number? | How long to wait first, in ms, when known (`RESTART_REQUIRED`: 0, `RATE_LIMITED`: 60000). |
| `hint` | string? | What to do: `pair again`, `fix the argument named in the message`, `reconnect with backoff` ... |
| `jid` | string? | The account it happened to (the socket's own number, without the device, on connection errors). |
| `sessionId` | string? | The socket's `sessionId` option, for processes running several sessions. |
| `disconnectReason` | string? | Why WhatsApp ended the connection, as a `DisconnectReason` name. |
| `data` | any | Details: the server node, the field, the server's own code. `null` when there are none. |
| `cause` | any | The error that led to it. |
| `isOperational` | boolean | `true` for expected conditions (network, account, input); `false` for `INTERNAL` and `UNKNOWN`, which point at a bug. |
| `timestamp` | number | When it happened (ms since the epoch). |

## API

| API | Returns | Meaning |
| --- | --- | --- |
| `new Rift(code, message?, options?)` | `Rift` | `new Rift('INVALID_ARGUMENT', 'poll: "values" must be an array', { data })`. The catalog fills the status, category, retry advice and hint; options override them. Your own upper snake case codes work too. |
| `error.is(...codes)` | boolean | `error.is('LOGGED_OUT', 'SESSION_CLOSED')`. |
| `error.format({ colors?, stack?, cause? })` | string | The block for the terminal, colored by category (red for auth, yellow for connection, magenta for session ...) and retry advice (green yes, red no). Colors default to on in a terminal or with `FORCE_COLOR`, off with `NO_COLOR`; without colors the text is identical. |
| `console.log(error)` | | Shows `format()` with the stack, colored when the console is. |
| `error.toString()` | string | One line: `Rift [CODE status] message (jid=..., session=..., reason=..., retryable=...)`. |
| `error.toJSON({ stack? })` | object | Plain data for logs and APIs: no stack unless asked, the cause summarized. `JSON.stringify(error)` uses it. |
| `error.withContext({ jid, sessionId, disconnect })` | `this` | Adds what is missing. |
| `Rift.from(value, context?)` | `Rift` | Any thrown value as a Rift, never throwing: a Rift is kept, a catalog `code` or a status (`statusCode`, `status`, Boom's `output.statusCode`) is read, Node.js network errors become `CONNECTION_LOST`, anything else `INTERNAL` or `UNKNOWN` with it as the cause. |
| `Rift.disconnect(statusCode, message?, options?)` | `Rift` | The error for a connection WhatsApp ended: the precise code for the status (`440` is `CONNECTION_REPLACED`), its `disconnectReason` and retry advice. |
| `Rift.shouldReconnect(value)` | boolean | Whether reconnecting after this error can help. |
| `Rift.isRift(value)` | boolean | Type guard. |
| `Rift.CODES`, `RIFT_CODES` | object | The frozen catalog. |
| `Rift.CATEGORY_COLORS`, `RIFT_CATEGORY_COLORS` | object | The color of each category. |

The socket option `sessionId` (a string) is carried by every connection error of that socket.

## Catalog

| Code | Status | Category | Retryable | Hint |
| --- | --- | --- | --- | --- |
| `CONNECTION_CLOSED` | 428 | connection | yes | reconnect |
| `CONNECTION_LOST` | 408 | connection | yes | reconnect |
| `CONNECTION_FAILED` | 500 | connection | yes | reconnect with backoff |
| `CONNECTION_REPLACED` | 440 | connection | no | close the other client before reconnecting |
| `RESTART_REQUIRED` | 515 | connection | yes (at once) | reconnect now |
| `SERVICE_UNAVAILABLE` | 503 | connection | yes | reconnect with backoff |
| `NOT_AUTHENTICATED` | 428 | connection | yes | wait for connection "open" before calling |
| `SOCKET_DESTROYED` | 428 | connection | no | create a new socket |
| `LOGGED_OUT` | 401 | auth | no | delete the auth state and pair again |
| `SESSION_CLOSED` | 401 | auth | no | pair again |
| `FORBIDDEN` | 403 | auth | no | check that the account is not banned or restricted |
| `MULTIDEVICE_MISMATCH` | 411 | auth | no | pair again |
| `QR_EXPIRED` | 408 | auth | no | call connect() again for new QR codes |
| `ALREADY_PAIRED` | 409 | auth | no | log out or use a new auth state to pair again |
| `PAIRING_FAILED` | 422 | auth | no | pair again |
| `BAD_SESSION` | 500 | session | yes | reconnect; pair again if it keeps happening |
| `AUTH_STATE_CORRUPT` | 422 | session | no | restore the auth files from a backup or pair again |
| `AUTH_STATE_CONFLICT` | 409 | session | no | delete it or choose another location |
| `DECRYPTION_FAILED` | 422 | session | no | check the encryption key |
| `ENCRYPTION_FAILED` | 500 | session | no | check the recipient sessions; report it if it persists |
| `SIGNAL_SESSION_MISSING` | 404 | session | yes | nothing; WhatsApp asks the sender to retry |
| `SIGNAL_INVALID_MESSAGE` | 422 | session | no | nothing; the message cannot be decrypted |
| `APP_STATE_KEY_MISSING` | 404 | session | yes | wait for the key to arrive from the phone |
| `APP_STATE_MISMATCH` | 422 | session | yes | resync the collection from a snapshot |
| `APP_STATE_SYNC_FAILED` | 502 | session | yes | resync later |
| `BINARY_DECODE_FAILED` | 422 | protocol | no | report it with the data field |
| `INVALID_STANZA` | 422 | protocol | no | report it with the data field |
| `UNEXPECTED_RESPONSE` | 422 | protocol | no | report it with the data field |
| `SERVER_ERROR` | 500 | protocol | no | read data for the server code |
| `MESSAGE_REJECTED` | 502 | message | no | check the recipient and the content |
| `ACK_TIMEOUT` | 408 | message | yes | resend |
| `MEDIA_UPLOAD_FAILED` | 502 | media | yes | retry the upload |
| `MEDIA_UPLOAD_TIMEOUT` | 504 | media | yes | retry the upload |
| `MEDIA_DOWNLOAD_FAILED` | 502 | media | yes | retry, or request a re-upload |
| `MEDIA_REUPLOAD_FAILED` | 404 | media | no | the media is gone from the sender device |
| `MEDIA_TOO_LARGE` | 413 | media | no | send a smaller file |
| `MEDIA_PROCESSING_FAILED` | 500 | media | no | check the file; data holds the details |
| `LINK_PREVIEW_BLOCKED` | 403 | media | no | only public addresses are fetched |
| `LINK_PREVIEW_FAILED` | 502 | media | yes | send the message without a preview |
| `INVALID_ARGUMENT` | 400 | validation | no | fix the argument named in the message |
| `PLUGIN_CONFLICT` | 409 | plugin | no | rename, replace or remove the other plugin |
| `PLUGIN_NOT_READY` | 428 | plugin | yes | wait for the plugin to start |
| `PLUGIN_PERMISSION_DENIED` | 403 | plugin | no | grant the permission or change the policy |
| `PLUGIN_DEPENDENCY_FAILED` | 424 | plugin | no | fix the dependency first |
| `PLUGIN_TIMEOUT` | 408 | plugin | no | make the hook faster or raise its timeout |
| `DEPENDENCY_MISSING` | 501 | dependency | no | install the package named in the message |
| `NOT_SUPPORTED` | 501 | dependency | no | use another API |
| `UPGRADE_REQUIRED` | 426 | dependency | no | upgrade Node.js |
| `TIMED_OUT` | 408 | operation | yes | retry |
| `CANCELLED` | 499 | operation | no | nothing; the operation was cancelled |
| `CONFLICT` | 409 | operation | no | wait for the other operation to finish |
| `NOT_FOUND` | 404 | operation | no | check the id or key |
| `NOT_CONFIGURED` | 428 | operation | no | configure it first, as the message says |
| `HTTP_ERROR` | 502 | operation | yes | retry later |
| `RATE_LIMITED` | 429 | rate-limit | yes (60 s) | slow down and retry later |
| `INTERNAL` | 500 | internal | no | report it with the cause |
| `UNKNOWN` | 500 | internal | no | report it with the cause |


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
| a Boom from your own code | `Rift.from(error)` reads it |
