# Authentication

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Where a session lives and how it is protected: credentials, the auth states, encryption at rest, caching and migration between stores. The APIs on this page are covered by `test/auth-api.test.mjs`, `test/single-file-auth-state.test.mjs` and `test/security-compat.test.mjs`. Errors are Rift errors with a stable code and retry advice; see [Errors](errors.md). The SQLite auth state is in the [Database](database.md) reference.

- [Credentials](#credentials): `initAuthCreds`, `authState`, `BufferJSON`
- [Auth states](#auth-states): `useMultiFileAuthState`, `useSingleFileAuthState`, `AuthFileCorruptError`
- [Encryption at rest](#encryption-at-rest): `generateAuthKey`, `createAuthCipher`, `resolveAuthCipher`, `isEncryptedAuthValue`, `AuthDecryptError`
- [Caching and migration](#caching-and-migration): `makeCacheableSignalKeyStore`, `migrateAuthState`

An auth state is `{ creds, keys }`: `creds` holds the account's identity and keys, and `keys` stores the Signal records (sessions, pre-keys, sender keys, app state keys, LID mappings) with `get(type, ids)` and `set(data)`, where a `null` value deletes a record. Whoever holds these files controls the account.

## Credentials

### `initAuthCreds()`

New credentials for a session that is not paired yet: noise, identity and pairing key pairs, a signed pre-key, a registration id and an ADV secret. `registered` is `false` and `me` is unset until pairing succeeds. Every auth state calls it on first use.

### `authState`

`sock.authState` is the auth state the socket was given, with `keys` wrapped to support transactions. Listen to `creds.update` and save `creds` each time.

### `BufferJSON`

`JSON.stringify(value, BufferJSON.replacer)` writes buffers and `Uint8Array`s as `{ type: 'Buffer', data: <base64> }`; `JSON.parse(text, BufferJSON.reviver)` turns them back into buffers. Use them for any custom store that saves credentials or keys as JSON.

## Auth states

| API | Stores | Notes |
| --- | --- | --- |
| `useMultiFileAuthState(folder, options?)` | One JSON file per record in a folder | Compatible with upstream Baileys folders |
| `useSingleFileAuthState(path, options?)` | The whole session in one JSON file | Atomic writes; key writes are batched (`flushDelayMs`); `migrateFrom` imports a folder once; returns `flush`, `clear` and `close` as well |
| `useSqliteAuthState(path, options?)` | One SQLite file, several sessions | See [Database](database.md) |

Each returns `{ state, saveCreds }` and takes `{ encryptionKey, requireEncryption }` to encrypt records at rest. See the README under [Single File Auth State](../../README.md#single-file-auth-state).

### `AuthFileCorruptError`

Thrown (422) when a session file cannot be read: damaged JSON, or a record that does not decode. `error.path` names the file. The file is never replaced silently, because a fresh session would mean pairing again; repair or remove it yourself.

## Encryption at rest

| API | Meaning |
| --- | --- |
| `generateAuthKey()` | A random 32-byte key, base64. Keep it in a secret manager or an environment variable |
| `createAuthCipher(key, { requireEncryption? })` | The cipher the auth states use: AES-256-GCM with a fresh IV per record, each record bound to its name. `key` is 32 bytes (Buffer, base64, hex) or a passphrase of 12 or more characters (stretched with scrypt). Throws 400 for a missing, short or wrong-sized key |
| `resolveAuthCipher({ encryptionKey?, requireEncryption?, cipher? })` | The cipher for an auth state's options: `cipher` as is, one built from `encryptionKey`, or `undefined` when encryption is off. Throws 400 for `requireEncryption` without a key |
| `isEncryptedAuthValue(text)` | Whether a stored value is encrypted |
| `AuthDecryptError` | Thrown (422) for a wrong key, a modified or moved record, or a plaintext record when `requireEncryption` is set. `error.context` names the record |

A cipher's `encrypt(text, name)` and `decrypt(stored, name)` work on serialized records; `decrypt` passes plaintext through unless encryption is required, so existing sessions keep working and are encrypted as records are written.

```js
const key = process.env.NEO_AUTH_KEY // from generateAuthKey(), kept secret
const { state, saveCreds } = await useMultiFileAuthState('./session', { encryptionKey: key, requireEncryption: true })
```

## Caching and migration

### `makeCacheableSignalKeyStore(store, logger?, cache?)`

Wraps a key store with an in-memory cache for reads. Writes go to the store first and reach the cache only when they succeed, so a failed write is never served; a deleted record is evicted, not cached. `list` and `listIds` pass through to the store. Pass your own `cache` (`get`, `set`, `del`, `flushAll`) to share or bound it.

```js
const sock = makeWASocket({ auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) } })
```

### `migrateAuthState({ from, to, batchSize?, skipExisting?, verify?, logger? })`

Copies a session from one auth state to another, for example from a folder to SQLite, without pairing again. Credentials are copied in memory: call the destination's `saveCreds()` afterwards. Records are written in batches of `batchSize` (100); with `skipExisting` (default) records already in the destination are skipped, so an interrupted migration can be run again.

Returns `{ creds: { copied }, counts: { [type]: number }, verified, warnings }`. With `verify` (default) both sides are compared afterwards and every difference is listed in `warnings`.

| Status | When |
| --- | --- |
| 400 | `from` or `to` is not an auth state, or `batchSize` is not a positive whole number |
| 501 | The source cannot list its records (`keys.list`) |

A destination write that fails rejects the migration; a source type that cannot be listed is recorded in `warnings` and the others continue.

## Session cleanup

| API | Purpose |
| --- | --- |
| `startSessionCleanup(folder, { intervalMs?, staleAfterMs?, runOnStart?, dryRun?, logger?, onCleanup? })` | Cleans a `useMultiFileAuthState` folder now and every `intervalMs` (default 6 hours). Returns `{ run(), stop(), lastReport }`. |
| `cleanSessionFolder(folder, { staleAfterMs?, dryRun? })` | One cleanup; resolves with `{ scanned, removed, freedBytes, byKind, dryRun, durationMs }`. |

Removed: leftover `.tmp` files, `.bak` copies whose main file exists, and sessions, group sender keys, sender-key memory and device lists not written for `staleAfterMs` (default 30 days). Never removed: `creds.json` and its backup, identity keys, pre-keys, app-state keys and versions, LID mappings, tctokens, the account's own sessions, unknown files. A folder without `creds.json` is left alone. Invalid options throw `Rift` `INVALID_ARGUMENT`.
