# Interop

Interop is WhatsApp's bridge to third-party messaging services: another platform's user reaches a WhatsApp account through an integrator such as BirdyChat or Haiket. The layer sits above AI Groups, so every socket has these methods.

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

```ts
const integrators = await sock.fetchIntegrators()
await sock.initInterop()
const [user] = await sock.resolveInteropUsers([{ externalId: 'abc', integratorId: 12 }])
```

## Integrators

### `fetchIntegrators()`

Reads the integrator list. Each entry is `{ id, name, key?, status, icon?, identifierType?, optedIn, features: { groupMessaging } }`, where `status` is `active`, `onboarding` or `removed`, and `optedIn` is true when either the account or that integrator is opted in. Returns `[]` when the server sends no list.

### `listOptedInIntegrators()`

`fetchIntegrators()` filtered to the entries the account has opted into.

### `optInIntegrators(integratorIds?)` and `optOutIntegrators(integratorIds?)`

Opt in or out of a list of integrators. Both default to `[INTEGRATOR_BIRDYCHAT, INTEGRATOR_HAIKET]`. An empty list, a non-integer id or a negative id raises `INVALID_ARGUMENT` with `operation` and `field`.

### `acceptInteropTOS()`

Sends the two `tos` trackables the flow needs, shown (`105`) then accepted (`160`), with id `20240306`.

### `initInterop(options?)`

One-shot setup: fetch the integrators, accept the TOS, opt in the `active` and `onboarding` ones. Options are `autoAcceptTOS` (default true), `autoOptIn` (default true) and `integratorIds` (default null, meaning every active or onboarding integrator). It never throws: it returns `{ ok, integrators, optedIn, errors: [{ step, error }] }`, and a failed fetch returns `ok: false` with `step: 'fetch'`.

## External users

### `resolveInteropUsers(users)`

Resolves `{ externalId, integratorId }` pairs, up to `INTEROP_BATCH_MAX` (256) per call. A resolved user is `{ jid, externalId, normalizedExternalId, integratorId }`; a user the server rejects is `{ externalId, integratorId, error: { code, text } }`.

### `resolveInteropUser(externalId, integratorId)`

One user. `integratorId` accepts a number, a key such as `'birdychat'` or a name. Returns the first result or `null`.

### `resolveIntegratorId(input)`

The lookup the validators use: a number, a key, a name or a numeric string becomes the numeric id; anything else returns `undefined`. It is also exported from `src/Socket/interop.js`.

## Reachability

### `getReachabilitySettings()`

Returns `{ enabled, rawEnabled, users: [{ externalId, integratorId, jid }] }`, or `null` when the server sends no settings node.

### `setReachabilitySettings(users, enabled?)`

Writes the reachability list and the enabled flag (default true). `enabled` accepts `true`, `false`, `'true'` or `'false'`.

## Privacy

### `blockInteropUser(jid)` and `unblockInteropUser(jid)`

Send the `blocklist` item with `action: 'block'` or `'unblock'`. A jid without `@` raises `INVALID_ARGUMENT` with `field: 'jid'`.

### `reportInteropSpam(jid, spamFlow?)`

Sends the `spam` list entry. `spamFlow` defaults to `account_info_block`.

### `trustInteropContact(jid)`

Sends a `privacy` token of type `trusted_contact` carrying the current unix time.

## Constants

`INTEGRATOR_BIRDYCHAT` (12), `INTEGRATOR_HAIKET` (13), `INTEROP_BATCH_MAX` (256) and `KNOWN_INTEGRATORS` (the registry, keyed by id) are on the socket and exported from `src/Socket/interop.js`.
