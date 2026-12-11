# Payments

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0. Based on `src/Socket/payment.ts` of
[xhclintohn/Baileys](https://github.com/xhclintohn/Baileys) (toxic-baileys, MIT), redesigned by NABIL (NEO).

Request a payment, pay a request, decline or cancel one, and invite a contact to WhatsApp payments.
Each socket method checks the chat and its options, builds the payload with a builder you can also
call on its own, adds a fresh 32-byte message secret, sends through the socket's single send step
(so the message also reaches `messages.upsert` as your own), emits a `payment.*` event and resolves
to `{ message, key }`.

WhatsApp shows these messages only where its payments service runs (UPI in India, PIX in Brazil);
other clients show "unsupported message". Sending one never moves money by itself: the payment
service on the phone does that.

| Export | Kind |
| --- | --- |
| `requestPayment` | socket method |
| `sendPayment` | socket method |
| `declinePaymentRequest` | socket method |
| `cancelPaymentRequest` | socket method |
| `sendPaymentInvite` | socket method |
| `buildRequestPaymentMessage` | builder (Utils) |
| `buildSendPaymentMessage` | builder (Utils) |
| `buildDeclinePaymentRequestMessage` | builder (Utils) |
| `buildCancelPaymentRequestMessage` | builder (Utils) |
| `getCurrencyDecimals` | helper (Utils) |
| `ISO_4217_CURRENCIES` | constant (Utils) |
| `PAYMENT_LIMITS` | constant (Utils), also on the socket |
| `bindPaymentSuite` | binds the methods onto a socket (`src/Socket/payments.js`) |
| `makePaymentSocket` | socket layer factory, the top layer, above Chat wallpaper and themes |

```js
// in a user chat the payer is that chat; in a group, name the payer with `from`
const request = await sock.requestPayment(jid, { amount1000: 25000, currency: 'INR', note: 'movie tickets' })
// the other side pays or declines; you can cancel your own request
await sock.cancelPaymentRequest(jid, request.key)

// on a request you received (message.message.requestPaymentMessage)
await sock.sendPayment(jid, { requestMessageKey: message.key, note: 'done' })
await sock.declinePaymentRequest(jid, message.key)

await sock.sendPaymentInvite(jid, { service: 'UPI' })
```

## Amounts and currencies

Amounts are integers in thousandths of the currency unit, the protocol's `amount1000`: 10.50 USD is
`10500`, 1500 JPY is `1500000`, 1.234 KWD is `1234`. A float, zero, a negative number, a string or
anything above `Number.MAX_SAFE_INTEGER` is refused, and so is an amount finer than the currency's
minor unit (`10505` in USD, `1500` in JPY). The payload carries both `amount1000` and the `amount`
money object: `value` in minor units and `offset` the divisor, so the amount is `value / offset`
(10.50 USD is `{ value: 1050, offset: 100 }`, 1500 JPY `{ value: 1500, offset: 1 }`, 1.234 KWD
`{ value: 1234, offset: 1000 }`), the convention WhatsApp uses for its payment amounts.

`currency` is an active ISO 4217 code in any case (`'usd'` becomes `'USD'`); fund codes, precious
metals, test codes and withdrawn currencies (BGN, ANG, HRK) are not payable. The list follows ISO
4217 List One as published on 2026-09-17. `getCurrencyDecimals(code)` returns the ISO minor unit: 0 for
BIF, CLP, DJF, GNF, ISK, JPY, KMF, KRW, PYG, RWF, UGX, VND, VUV, XAF, XOF, XPF; 3 for BHD, IQD, JOD,
KWD, LYD, OMR, TND; 2 for the rest. `ISO_4217_CURRENCIES` is the frozen list.

## Chats

A payment message goes to a user, by phone number (`@s.whatsapp.net`) or LID (`@lid`), or to a group
(`@g.us`), without a device part. Newsletters, status, broadcast lists and malformed jids are an
`INVALID_JID` with `field: 'jid'`.

## `requestPayment(jid, options)`

Sends a `requestPaymentMessage`. Emits `payment.requested` with
`{ jid, key, amount1000, currency, from, expiryTimestamp }`.

| Option | Default | Meaning |
| --- | --- | --- |
| `amount1000` | required | Integer thousandths, see above |
| `currency` | required | ISO 4217 code |
| `from` | the chat, in a user chat; required in a group | Who is asked to pay (the protocol's `requestFrom`): a user jid, PN or LID; the device part is dropped |
| `note` | none | Text under the amount, at most `PAYMENT_LIMITS.noteMaxLength` (65536) characters |
| `expiry` | 7 days | Seconds from now, or a Date |
| `expiryTimestamp` | none | Unix seconds or a Date; wins over `expiry` |
| `background` | `{ id: 'DEFAULT', placeholderArgb: 0xfff0f0f0 }` | `{ id?, placeholderArgb?, textArgb?, subtextArgb? }`, ARGB integers |

The expiry must be in the future and at most `PAYMENT_LIMITS.maxExpirySeconds` (365 days) ahead,
which also catches a millisecond timestamp passed as seconds. The note and expiry bounds are
Baileys-Neo guards against runaway or mistaken input, not WhatsApp rules, and are set loose enough
not to limit real requests. An unknown option (a typo such as `amout1000`) is refused; `amount` is refused with
a pointer to `amount1000`.

## `sendPayment(jid, options)`

Sends a `sendPaymentMessage` that pays the request `options.requestMessageKey` points at. Options:
`requestMessageKey` (required; a request you received, so `fromMe` must not be `true`), `note`,
`transactionData` (a string of at most `PAYMENT_LIMITS.transactionDataMaxLength`, 65536,
characters) and `background`. Emits `payment.sent`
with `{ jid, key, requestKey }`.

## `declinePaymentRequest(jid, requestKey)`

Sends a `declinePaymentRequestMessage` for a request you received (`fromMe` must not be `true`: a
request you sent is withdrawn with `cancelPaymentRequest`).
Emits `payment.declined` with `{ jid, key, requestKey }`.

## `cancelPaymentRequest(jid, requestKey)`

Sends a `cancelPaymentRequestMessage` for a request you sent (`fromMe` must not be `false`). Emits
`payment.cancelled` with `{ jid, key, requestKey }`.

Every request key is checked (`id` a non-empty string of at most 128 characters, `remoteJid` and
`participant` jids, `fromMe` a boolean) and copied with only `remoteJid`, `fromMe`, `id` and
`participant`, so nothing else from a received message leaks into the payload. A request received
in a group needs its `participant` (the member who sent it), and a group key must belong to the
chat it is sent to. In a user chat the key may name the person by LID while the chat uses the phone
number, or the other way round, so user chats are not compared.

## `sendPaymentInvite(jid, options?)`

Sends a `paymentInviteMessage` built by `buildPaymentInviteMessage` (see
[Interactive](interactive.md#payments-and-invoices)): `service` or `serviceType` (default UPI),
`inviteType`, `incentiveEligible`, `referralId`, and `expiry` / `expiryTimestamp` as for a request,
defaulting to 7 days. Emits `payment.invite` with `{ jid, key, serviceType, expiryTimestamp }`.
`sendMessage(jid, { paymentInvite })` is unchanged and still sends no expiry unless given one.

## Builders

`buildRequestPaymentMessage(options)`, `buildSendPaymentMessage(options)`,
`buildDeclinePaymentRequestMessage(key)` and `buildCancelPaymentRequestMessage(key)` return the
message content (`{ requestPaymentMessage }` and so on) with the same checks, without a socket and
without the message secret. `buildRequestPaymentMessage` needs `from`, the payer. Use them to inspect a
payload, to test, or to send with `sock.sendPreparedMessage`.

## Events

| Event | Payload |
| --- | --- |
| `payment.requested` | `{ jid, key, amount1000, currency, from, expiryTimestamp }` |
| `payment.sent` | `{ jid, key, requestKey }` |
| `payment.declined` | `{ jid, key, requestKey }` |
| `payment.cancelled` | `{ jid, key, requestKey }` |
| `payment.invite` | `{ jid, key, serviceType, expiryTimestamp }` |

A listener that throws is logged and does not fail the call.

## `PAYMENT_LIMITS`

`{ noteMaxLength: 65536, transactionDataMaxLength: 65536, keyIdMaxLength: 128, defaultExpirySeconds: 604800, maxExpirySeconds: 31536000 }`, frozen. Library guards, not WhatsApp rules.

## Errors

Every check throws before anything is sent, with the method (or builder) as `operation`:

| Code | `field` | When |
| --- | --- | --- |
| `INVALID_JID` | `jid` | The chat is not a user or group jid, or has a device part |
| `INVALID_ARGUMENT` | `options` | Options are not an object |
| `INVALID_ARGUMENT` | `options.<name>` | An unknown option |
| `INVALID_ARGUMENT` | `amount1000` | Missing, not a positive safe integer, or finer than the currency allows |
| `INVALID_ARGUMENT` | `amount` | `amount` given instead of `amount1000` |
| `INVALID_ARGUMENT` | `currency` | Not an active ISO 4217 code |
| `INVALID_ARGUMENT` / `INVALID_JID` | `from` | Missing (builder, or a group chat) / not a user jid |
| `INVALID_ARGUMENT` | `note` | Empty, not a string, or too long |
| `INVALID_ARGUMENT` | `expiry`, `expiryTimestamp` | Not a number or Date, in the past, or more than 365 days ahead |
| `INVALID_ARGUMENT` | `background`, `background.<name>` | Not an object, empty id, ARGB out of range, unknown field |
| `INVALID_ARGUMENT` | `requestMessageKey`, `key` | Not a key object |
| `INVALID_ARGUMENT` | `<key>.id`, `<key>.fromMe` | Missing or too long id; `fromMe` not a boolean or from the wrong side |
| `INVALID_ARGUMENT` | `<key>.participant` | A request received in a group without its sender |
| `INVALID_JID` | `<key>.remoteJid`, `<key>.participant` | Not a jid; or a group key sent to another chat |
| `INVALID_ARGUMENT` | `transactionData` | Empty, not a string, or too long |
| `INVALID_ARGUMENT` | `service`, `inviteType` | Unknown invite service or type |

A failed send is the send step's Rift when it is one (for example `CONNECTION_CLOSED`), otherwise
`MESSAGE_REJECTED` with the method as `operation`, the chat as `jid` and the original error as
`cause`.
