# Errors: Rift

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Every error Baileys-Neo raises is a **Rift**: an `Error` that says what broke in WhatsApp terms and what to do about it. It replaces Boom inside the library and stays readable by code written for Boom. Tests: `test/rift.test.mjs`, `test/library-hardening.test.mjs`.

```js
import { Rift } from 'baileys-neo'

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection !== 'close') return
    const error = Rift.from(lastDisconnect?.error)
    console.log(String(error))
    // Rift [LOGGED_OUT 401] Stream Errored (conflict) (jid=212600000000@s.whatsapp.net, session=bot-1, reason=loggedOut, retryable=false)
    if (error.retryable) setTimeout(start, error.retryAfter ?? 1000)
    else if (error.is('LOGGED_OUT', 'SESSION_CLOSED')) removeAuthState()
})
```

## Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `code` | string | Stable, upper snake case: `LOGGED_OUT`, `CONNECTION_CLOSED`, `BAD_REQUEST` ... (the catalog below). Codes never change meaning. |
| `message` | string | What happened, as before. |
| `statusCode` | number | The status code; connection errors keep their `DisconnectReason` numbers. |
| `category` | string | `connection`, `auth`, `session`, `message`, `media`, `protocol`, `validation`, `rate-limit` or `internal`. |
| `retryable` | boolean | Whether trying the same thing again can succeed (reconnect, resend). Matches the default reconnect policy for every `DisconnectReason`. |
| `retryAfter` | number? | How long to wait first, in ms, when known (`RESTART_REQUIRED`: 0, `RATE_LIMITED`: 60000). |
| `hint` | string? | What to do: `pair again`, `fix the input`, `reconnect with backoff` ... |
| `jid` | string? | The account it happened to (the socket's own number, without the device, on connection errors). |
| `sessionId` | string? | The socket's `sessionId` config option, for processes running several sessions. |
| `disconnectReason` | string? | Why WhatsApp ended the connection, as a `DisconnectReason` name (`loggedOut`, `connectionReplaced`, `restartRequired` ...). |
| `data` | unknown | Extra details: the server node, the field, the server's own code. `null` when there are none. |
| `cause` | any | The error that led to it. |
| `isOperational` | boolean | `true` for expected conditions (network, account, input); `false` for `INTERNAL` and `UNKNOWN`, which point at a bug. |
| `timestamp` | number | When it happened (ms since the epoch). |
| `isBoom` | true | Plain compatibility marker; use `Rift.isBoomError(err)` for the ecosystem adapter. |

## Methods

| API | Returns | Meaning |
| --- | --- | --- |
| `new Rift(code, options?)` | `Rift` | By catalog code: `new Rift('LOGGED_OUT', { jid })`. The catalog fills the message, status, retry advice and hint; any option overrides it. |
| `new Rift(message, { statusCode })` | `Rift` | Boom-style: the code comes from the status code (`400` is `BAD_REQUEST`). |
| `error.is(...codes)` | boolean | `error.is('LOGGED_OUT', 'SESSION_CLOSED')`. |
| `error.withContext({ jid, sessionId, disconnect })` | `this` | Adds what is missing; `disconnect: true` names the `DisconnectReason` and turns a generic code into the precise one (a 500 that ends a connection is `BAD_SESSION`). |
| `error.toJSON({ stack? })` | object | Plain data for logs and APIs: no stack unless asked, the cause summarized as `{ name, message, code }`. `JSON.stringify(error)` uses it. |
| `error.toString()` | string | `Rift [CODE status] message (jid=..., session=..., reason=..., retryable=...)`. |
| `error.toResponse()` | object | `{ statusCode, headers, payload }` for HTTP or RPC adapters; the payload includes `code`, `retryable`, and optional `field` / `operation`. |
| `Rift.from(value, context?)` | `Rift` | Any thrown value as a Rift: a Rift is kept (context added), a Boom or an error with a status code keeps it, Node.js network errors (`ECONNRESET`, `ETIMEDOUT` ...) become `CONNECTION_LOST`, anything else `INTERNAL` with it as the cause. Never throws. |
| `Rift.isRift(value)` | boolean | Type guard. |
| `Rift.isBoomError(value)` | boolean | Ecosystem adapter; true for Rift errors. |
| `Rift.shouldReconnect(value)` | boolean | Whether reconnecting after this error can help. |
| `Rift.CODES`, `RIFT_CODES` | object | The frozen catalog. |

The socket config option `sessionId` (a string) is carried by every connection error of that socket.

## Catalog

| Code | Status | Category | Retryable | Hint |
| --- | --- | --- | --- | --- |
| `CONNECTION_CLOSED` | 428 | connection | yes | reconnect |
| `CONNECTION_LOST` | 408 | connection | yes | reconnect |
| `TIMED_OUT` | 408 | connection | yes | retry |
| `CONNECTION_REPLACED` | 440 | connection | no | close the other client before reconnecting |
| `RESTART_REQUIRED` | 515 | connection | yes (at once) | reconnect now |
| `SERVICE_UNAVAILABLE` | 503 | connection | yes | reconnect with backoff |
| `BAD_GATEWAY` | 502 | connection | yes | retry with backoff |
| `LOGGED_OUT` | 401 | auth | no | delete the auth state and pair again |
| `SESSION_CLOSED` | 401 | auth | no | pair again |
| `FORBIDDEN` | 403 | auth | no | check that the account is not banned or restricted |
| `MULTIDEVICE_MISMATCH` | 411 | auth | no | pair again |
| `BAD_SESSION` | 500 | session | yes | reconnect; pair again if it keeps happening |
| `AUTH_STATE_CORRUPT` | 422 | session | no | restore the auth files from a backup or pair again |
| `APP_STATE_MISMATCH` | 422 | session | yes | resync the collection from a snapshot |
| `DECRYPTION_FAILED` | 422 | session | no | check the encryption key |
| `BAD_REQUEST` | 400 | validation | no | fix the input |
| `NOT_FOUND` | 404 | message | no | check the id or jid |
| `NOT_ACCEPTABLE` | 406 | message | no | check the recipient and the content |
| `CONFLICT` | 409 | message | no | refresh the state and try again |
| `GONE` | 410 | media | no | request a re-upload |
| `PAYLOAD_TOO_LARGE` | 413 | media | no | send a smaller file |
| `UNPROCESSABLE` | 422 | protocol | no | report it with the data field |
| `UPGRADE_REQUIRED` | 426 | internal | no | upgrade Node.js |
| `RATE_LIMITED` | 429 | rate-limit | yes (60 s) | slow down and retry later |
| `CANCELLED` | 499 | internal | no | nothing; the operation was cancelled |
| `INTERNAL` | 500 | internal | no | report it with the cause |
| `NOT_IMPLEMENTED` | 501 | internal | no | use another API |
| `UNKNOWN` | 500 | internal | no | report it with the cause |

`AuthDecryptError` (`DECRYPTION_FAILED`), `AuthFileCorruptError` (`AUTH_STATE_CORRUPT`) and `LTHashMismatchError` (`APP_STATE_MISMATCH`) extend Rift and keep their names, fields and `instanceof`.

## Compatibility with Boom

A Rift keeps what code written for Boom reads: `instanceof Boom`, `Boom.isBoom(error, status)`, `error.isBoom`, `error.output.statusCode` and `error.output.payload`. `lastDisconnect.error.output.statusCode === DisconnectReason.loggedOut` works as before. `error.output` and `error.toResponse()` share `{ statusCode, headers, payload }`, with the stable Rift `code`, retry advice, and optional `field` / `operation` in the payload.

Boom's HTTP helpers remain outside the Rift contract. In TypeScript, `lastDisconnect.error` is `Rift | Boom`; a variable annotated `: Boom` that receives a library error class needs `: Rift` instead.

### Boom adapter

`Boom.isBoom(err)` still returns `false` for a Rift because `@hapi/boom` implements that predicate with `instanceof`. Use this one-line replacement:

```js
const isBoomError = Rift.isBoomError(err)
```

| Value | `Rift.isRift(value)` | `Rift.isBoomError(value)` |
| --- | ---: | ---: |
| Rift | true | true |
| Boom | false | false |
| Other error | false | false |
