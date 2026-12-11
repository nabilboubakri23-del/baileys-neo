# Pairing

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Linking a new auth state to a WhatsApp account in one call: by pairing code or by QR code, through the restart WhatsApp asks for after pairing, with a timeout, cancellation and one Rift error for every way it can fail. Every API on this page is covered by `test/start-pairing.test.mjs`. Based on the pairing helper of xhclintohn/Baileys (MIT), redesigned.

- [`startPairing(target, options?)`](#startpairingtarget-options)
- [`isPairingActive(target)`](#ispairingactivetarget)
- [`normalizePhoneNumber(value)`](#normalizephonenumbervalue)

`startPairing` drives a socket you created; it builds on [`requestPairingCode`](connection.md#pairing) and the socket's own [reconnection](connection.md#reconnection), and changes nothing in what is sent to WhatsApp.

## `startPairing(target, options?)`

Pairs the socket and resolves once the connection is open.

`target` is a socket from `makeWASocket`, or a function that returns one (sync or async). Which to pass:

| Socket | After pairing, WhatsApp asks for a restart (515) | Pass |
| --- | --- | --- |
| `autoConnect: false` | The socket reconnects on its own and opens | The socket |
| `autoConnect: true` (default) | The socket is destroyed | A factory, so a new socket is made from the saved auth state; with a plain socket the result has `open: false` |

An idle socket (`autoConnect: false`, never connected) is connected for you.

| Option | Default | Meaning |
| --- | --- | --- |
| `method` | `'code'` with `phoneNumber`, `'qr'` otherwise | `'code'`: an 8-character code typed on the phone (Linked devices, Link with phone number). `'qr'`: a QR code scanned by the phone |
| `phoneNumber` | none | The account number in international format, required for `'code'`. Spaces, dashes, dots, brackets and a leading `+` are ignored; it must be 7 to 15 digits without a leading 0 |
| `customCode` | random | 8 letters or digits to use as the code (`'code'` only) |
| `timeoutMs` | `300000` | Time for the whole pairing, 1 000 to 2 147 483 647 ms |
| `maxRestarts` | `3` | Reconnects allowed before pairing finishes (0 to 20). The restart after pairing does not count |
| `signal` | none | An `AbortSignal`; aborting rejects with `CANCELLED` |
| `onCode(code, { phoneNumber, restarts })` | none | Show the code to the user. Called once per distinct code |
| `onQr(qr, { count, restarts })` | none | Show the QR code (`'qr'`). Called for every new QR |
| `closeOnFailure` | `true` | On failure, `disconnect()` a socket you passed in. A socket made by the factory is always ended |
| `logger` | none | Any logger with `debug` and `warn` |

In `'code'` mode the code is requested on the first QR of each connection. After a reconnect the same code is requested again, so the code already shown stays the one to type, and `onCode` is not called twice for it.

Resolves with:

| Field | Meaning |
| --- | --- |
| `method` | `'code'` or `'qr'` |
| `jid` | The account without its device, `212600000000@s.whatsapp.net` |
| `lid` | The account's LID, when WhatsApp sent it |
| `code` | The pairing code (`'code'`) |
| `open` | `true` when the connection opened; `false` when pairing finished but the socket closed for the restart and did not reconnect (`autoConnect: true` without a factory, or a reconnect policy that stops): create a new socket from the saved auth state |
| `restarts` | Reconnects during the pairing |
| `socket` | The socket that finished pairing (a new one when the factory replaced it) |

Errors (all Rift, `operation: 'startPairing'`):

| Code | When |
| --- | --- |
| `INVALID_ARGUMENT` | An option is wrong; `field` names it (`socket`, `options`, `method`, `phoneNumber`, `customCode`, `timeoutMs`, `maxRestarts`, `signal`, `onCode`, `onQr`, `closeOnFailure`, `logger`) |
| `SOCKET_DESTROYED` | The socket (or the one the factory returned) was already destroyed |
| `ALREADY_PAIRED` | The auth state is already linked to an account (registered, or paired by QR) |
| `CONFLICT` | A pairing is already running on this socket or for this number |
| `TIMED_OUT` | Not paired within `timeoutMs`; `data.timeoutMs` |
| `CANCELLED` | The signal was aborted, before or during; `cause` is the abort reason |
| `QR_EXPIRED` | Every QR code was shown and none was scanned |
| `PAIRING_FAILED` | The connection closed and no reconnect followed (`data.reason` is the closing code, `cause` the error), more than `maxRestarts` reconnects (`data.restarts`), WhatsApp refused the code request, the factory threw (its error is the `cause`), or `onCode` / `onQr` threw |

A code request that fails because its connection closed does not end the pairing: the close decides, and after a reconnect the same code is requested again. Checks run before the factory's socket is used; a factory socket that is refused is ended (unless another pairing holds it), and the number stays locked while the factory runs.

Pass the socket before it shows its first QR (`autoConnect: false`, or right after `makeWASocket`): a QR emitted before the call is not seen, so the first code or `onQr` waits for the next one.

However it ends, the `connection.update` listener, the timer, the abort listener and the locks are released. When a pairing by code fails, the `creds.me` and `creds.pairingCode` that `requestPairingCode` wrote are cleared (with a `creds.update`), so the same auth state can pair again.

```js
import makeWASocket, { startPairing, useMultiFileAuthState } from 'baileys-neo'

const { state, saveCreds } = await useMultiFileAuthState('./session')
const sock = makeWASocket({ auth: state, autoConnect: false })
sock.ev.on('creds.update', saveCreds)

const { jid } = await startPairing(sock, {
  phoneNumber: '+212 600-000000',
  timeoutMs: 180_000,
  onCode: (code) => console.log('Type this code on the phone:', code)
})
console.log('Linked to', jid)
```

With the default `autoConnect: true`, pass a factory:

```js
const makeSocket = () => {
  const sock = makeWASocket({ auth: state })
  sock.ev.on('creds.update', saveCreds)
  return sock
}
const controller = new AbortController()
const { socket } = await startPairing(makeSocket, { method: 'qr', signal: controller.signal, onQr: (qr) => render(qr) })
```

Whether a number has WhatsApp cannot be checked before pairing (the socket is not logged in yet), so `startPairing` does not try: for a number without an account the pairing ends with the error of the code request or with `TIMED_OUT`.

## `isPairingActive(target)`

`true` while `startPairing` runs for this phone number (any format it accepts) or this socket.

```js
if (isPairingActive('+212600000000')) return reply('A code is already on its way')
```

## `normalizePhoneNumber(value)`

The number as digits only, or `undefined` when it is not an international number (7 to 15 digits, no leading 0). Spaces, dashes, dots, brackets and one leading `+` are ignored. `requestPairingCode` and `onWhatsApp` read numbers with it too.

```js
normalizePhoneNumber('+212 600-000.000') // '212600000000'
normalizePhoneNumber('0600000000')       // undefined
```
