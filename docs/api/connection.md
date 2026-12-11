# Connection

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Socket lifecycle, pairing, reconnection and session events. Every API on this page is covered by `test/connection-api.test.mjs`. Errors are Rift errors: `lastDisconnect.error` carries the code, `retryable`, the account, the `sessionId` and the `disconnectReason` (see [Errors](errors.md)).

- [Creating a socket](#creating-a-socket): `makeWASocket`, `Browsers`
- [Lifecycle](#lifecycle): `connect`, `disconnect`, `destroy`, `end`, `logout`, `getStatus`
- [Reconnection](#reconnection): `defaultReconnectPolicy`
- [Pairing](#pairing): `requestPairingCode`; the whole flow in one call: [`startPairing`](pairing.md)
- [Events and waiting](#events-and-waiting): `ev`, `waitForConnectionUpdate`, `bindWaitForConnectionUpdate`, `bindWaitForEvent`, `waitForSocketOpen`, `waitForMessage`
- [Handlers](#handlers): `registerConnectionEndHandler`, `registerSocketEndHandler`, `onUnexpectedError`
- [Contacts](#contacts): `onWhatsApp`, `findUserId`
- [Versions](#versions): `fetchLatestWaWebVersion`, `fetchLatestBaileysVersion`
- [Transport](#transport): `ws`

## Creating a socket

### `makeWASocket(config)`

Creates a socket. Only `auth` is required; every other option has a default.

| Option | Default | Meaning |
| --- | --- | --- |
| `auth` | required | `{ creds, keys }` from an auth state (SQLite, encrypted, single file or multi-file) |
| `autoConnect` | `true` | `false` creates an idle socket that connects on `connect()` and manages its own reconnects |
| `reconnect` | `true` | With `autoConnect: false`: `true` uses `defaultReconnectPolicy`, `false` never reconnects, or a custom policy function |
| `browser` | `Browsers.macOS('Chrome')` | How the linked device appears on the phone |
| `version` | bundled | WhatsApp Web version, see [Versions](#versions) |
| `connectTimeoutMs` | `20000` | Time allowed to open the connection |
| `defaultQueryTimeoutMs` | `60000` | Time allowed for a query; `undefined` waits forever |
| `keepAliveIntervalMs` | `30000` | Ping interval; a connection silent for longer than this plus 5 s is closed with `connectionLost` |
| `qrTimeout` | 60 s for the first QR, 20 s after | Lifetime of each QR code; a value applies to every QR |
| `logger` | pino | Any logger with `trace`, `debug`, `info`, `warn`, `error` and `child` |
| `sessionId` | none | A name for this session, carried by every connection error as `Rift.sessionId` (useful with several sessions in one process) |

Returns the socket. With `autoConnect: true` the connection starts at once and a closed socket cannot be reused: create a new one. With `autoConnect: false`, the socket stays usable after a disconnect.

```js
import makeWASocket, { Browsers, useSqliteAuthState } from 'baileys-neo'

const { state, saveCreds } = await useSqliteAuthState('./session.db')
const sock = makeWASocket({ auth: state, autoConnect: false, browser: Browsers.macOS('Desktop') })
sock.ev.on('creds.update', saveCreds)
await sock.connect()
```

### `Browsers`

Builds the `browser` tuple `[platform, browser, version]`.

| Helper | Result for `'Chrome'` |
| --- | --- |
| `Browsers.ubuntu(name)` | `['Ubuntu', 'Chrome', '22.04.4']` |
| `Browsers.macOS(name)` | `['Mac OS', 'Chrome', '14.4.1']` |
| `Browsers.windows(name)` | `['Windows', 'Chrome', '10.0.22631']` |
| `Browsers.baileys(name)` | `['Baileys', 'Chrome', '6.5.0']` |
| `Browsers.android(name)` | `['Chrome', 'Android', '']` |
| `Browsers.appropriate(name)` | The platform and release of the machine running the bot |

## Lifecycle

`getStatus()` reports where the socket is:

| Status | Meaning |
| --- | --- |
| `idle` | Created with `autoConnect: false`, not connected yet |
| `connecting` | A connection attempt is running |
| `open` | Logged in and connected |
| `closing` | The connection is being closed |
| `reconnecting` | The connection closed and a reconnect is scheduled |
| `closed` | Not connected; `connect()` starts a new connection |
| `destroyed` | Released for good; it cannot connect again |

| Method | Returns | Behaviour | Errors |
| --- | --- | --- | --- |
| `connect()` | `Promise<void>` | Resolves once the connection is open. While connecting, returns the same promise; when open, resolves at once. | Rejects with the error that closed the connection when no reconnect follows; 428 after `destroy()` |
| `disconnect(error?)` | `Promise<void>` | Closes the connection and keeps the socket; no reconnect until `connect()` | None |
| `destroy(error?)` | `Promise<void>` | Closes the connection, runs the socket end handlers and releases listeners. Calling it twice is safe | None |
| `end(error?)` | `Promise<void>` | Closes and destroys, emitting `connection: 'close'` with `error`. Kept for code written against upstream Baileys | None |
| `logout(message?)` | `Promise<void>` | Unlinks this device from the account and closes with `loggedOut` (401). Delete the auth state afterwards | 428 if the socket is not open |
| `getStatus()` | `SocketStatus` | The status above; `sock.status` reads the same value | None |

## Reconnection

### `defaultReconnectPolicy(context)`

The policy used by sockets created with `autoConnect: false`. It receives `{ error, statusCode, initiatedBy, attempt, isLoggedIn }` and returns a delay in milliseconds, or `false` to stay disconnected.

| Situation | Result |
| --- | --- |
| `restartRequired` (515), sent after pairing | `0`: reconnect at once |
| `loggedOut`, `forbidden`, `connectionReplaced`, `multideviceMismatch` | `false` |
| Closed by `disconnect()` or `logout()` (`initiatedBy: 'local'`) | `false` |
| Not paired yet, for example after the QR codes ran out | `false` |
| Anything else | 1 s, 2 s, 4 s ... capped at 30 s, plus up to 250 ms of jitter |

A custom policy can wrap it:

```js
const sock = makeWASocket({
  auth: state,
  autoConnect: false,
  reconnect: (context) => (context.attempt > 10 ? false : defaultReconnectPolicy(context))
})
```

A policy that throws stops reconnecting and logs the error.

## Pairing

To pair in one call, with the restart after pairing, a timeout, cancellation and cleanup handled for you, use [`startPairing`](pairing.md). The method below is the low-level step it builds on.

### `requestPairingCode(phoneNumber, customCode?)`

Links the socket with an 8-character code typed on the phone (Linked devices, Link with phone number) instead of a QR code. Call it once the socket is connecting, for example on the first `connection.update` that carries a `qr`.

| Parameter | Meaning |
| --- | --- |
| `phoneNumber` | The account's number in international format. Spaces, dashes, dots, brackets and a leading `+` are ignored |
| `customCode` | Optional 8 letters or digits; a random Crockford code otherwise |

Returns the code. It also sets `creds.pairingCode` and `creds.me` and emits `creds.update`.

| Status | When |
| --- | --- |
| 400 | The number is not 7 to 15 digits, or the custom code is not 8 letters or digits |
| 409 | The auth state is already paired; log out or use a new auth state |
| 428 | The socket is not open |

```js
sock.ev.on('connection.update', async ({ qr }) => {
  if (qr && !sock.authState.creds.registered) {
    console.log('Pairing code:', await sock.requestPairingCode('212600000000'))
  }
})
```

## Events and waiting

### `ev`

The event emitter. `connection.update` carries the connection state:

| Field | Meaning |
| --- | --- |
| `connection` | `'connecting'`, `'open'` or `'close'` |
| `lastDisconnect` | `{ error, date, initiatedBy }` when closing; `error` is a Rift: `code`, `statusCode` (a `DisconnectReason`), `disconnectReason`, `retryable`, `jid`, `sessionId` |
| `qr` | A new QR code to show |
| `isNewLogin` | `true` right after pairing |
| `receivedPendingNotifications` | Offline notifications are processed |
| `isOnline` | Whether the client is shown as online |
| `reachoutTimeLock` | The account is restricted from starting new chats |

`DisconnectReason` values: `connectionClosed` 428, `connectionLost` 408, `timedOut` 408, `loggedOut` 401, `multideviceMismatch` 411, `forbidden` 403, `connectionReplaced` 440, `badSession` 500, `restartRequired` 515, `unavailableService` 503.

### `waitForConnectionUpdate(check, timeoutMs?)`

Resolves once `check(update)` returns `true` for a `connection.update`. Rejects with the closing error if the connection closes first, and with 408 after `timeoutMs`.

```js
await sock.waitForConnectionUpdate(async ({ receivedPendingNotifications }) => !!receivedPendingNotifications, 60_000)
```

### `bindWaitForConnectionUpdate(ev)` and `bindWaitForEvent(ev, event)`

Build the same waiter for any emitter and any event. `bindWaitForEvent(sock.ev, 'creds.update')` returns `(check, timeoutMs?) => Promise<void>` with the errors above.

### `waitForSocketOpen()`

Resolves when the websocket is open. Rejects with 428 if it is closed or closing, or with the websocket error.

### `waitForMessage(tag, timeoutMs?)`

Low level: resolves with the stanza that answers the query `tag`. `query()` uses it for you.

| Status | When |
| --- | --- |
| 409 | Another caller is already waiting for this tag |
| 408 | No answer within `timeoutMs` (default `defaultQueryTimeoutMs`) |
| 428 | The connection closed while waiting |

## Handlers

| Method | Runs |
| --- | --- |
| `registerConnectionEndHandler(handler)` | Every time an open connection ends, before `connection: 'close'` is emitted. The socket may connect again |
| `registerSocketEndHandler(handler)` | Once, when the socket is destroyed by `end()`, `destroy()` or a close with `autoConnect: true` |
| `onUnexpectedError(error, context)` | Logs an error from a background task at `error` level |

Handlers receive the closing error and may be async. A handler that throws is logged; the others still run.

## Contacts

### `onWhatsApp(...numbers)`

Checks which numbers have a WhatsApp account. Accepts numbers or phone number jids; LIDs are skipped with a warning.

Returns `[{ jid, exists: true }]` for the numbers that have an account; numbers without one are left out, and no numbers give `[]`.

| Status | When |
| --- | --- |
| 400 | An argument is not a string or not a phone number |
| 408 | WhatsApp did not answer in time |

```js
const [result] = await sock.onWhatsApp('+212 600-000-000')
if (result?.exists) await sock.sendMessage(result.jid, { text: 'Hello' })
```

### `findUserId(jid)`

Resolves a phone number jid to its LID, or a LID to its phone number jid, from the local mapping: `{ phoneNumber, lid }`. A side that is not known yet is `undefined`. Throws 400 for a group, channel or other jid.

### Linked identity

Use `resolveIdentity(input?, context?)` to return the complete identity information currently available for a user. It accepts a phone number, PN/LID JID, contact or group participant, message, quoted sender, or WhatsApp mention.

```js
const identity = await sock.resolveIdentity(message)
console.log(identity.phoneNumber, identity.lid, identity.username, identity.mention)
```

The result includes `id`, `jid`, `phoneNumber`, `lid`, `username`, `mention`, `mentionJid`, `name`, `notify`, `verifiedName`, `imgUrl`, `status`, `source`, and `resolved`. Fields not supplied by WhatsApp, the input, or the local mapping remain `undefined`. The resolver never invents a phone number for an unknown LID. Existing `findUserId(input, context)` remains backward-compatible and returns only `{ phoneNumber, lid }`.

`findUserByUsername(username, pin?)` looks up a WhatsApp username through the USync contact protocol. `fetchContactUsernames(...jids)` retrieves usernames for multiple known JIDs in one USync request.

## Versions

### `fetchLatestWaWebVersion(options?)` and `fetchLatestBaileysVersion(options?)`

Fetch a WhatsApp Web version to pass as `version`. `fetchLatestWaWebVersion` reads it from web.whatsapp.com; `fetchLatestBaileysVersion` reads the one upstream Baileys uses. `options` is passed to `fetch` (headers, dispatcher).

Neither throws. Both return `{ version, isLatest }`; on failure, `isLatest` is `false`, `version` is the bundled version and `error` says why (the HTTP status, 422 when the page has no version, or the network error).

```js
const { version, isLatest } = await fetchLatestWaWebVersion()
const sock = makeWASocket({ auth: state, version })
```

Baileys-Neo updates the bundled version only after a live run; see [COMPATIBILITY.md](../../COMPATIBILITY.md#protocol-watch).

## Transport

### `ws`

The websocket client. `ws.isOpen`, `ws.isClosed` and `ws.isClosing` report its state. Use the socket methods above to connect and close; writing to `ws` directly bypasses encryption and is not supported.
