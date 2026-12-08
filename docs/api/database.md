# Database

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Durable session storage in SQLite, and the optional in-memory store of chats, contacts and messages. The APIs on this page are covered by `test/database-api.test.mjs`, `test/sqlite-auth-state.test.mjs` and `test/in-memory-store.test.mjs`. Errors are Boom errors; the status codes are listed in the README under [Errors](../../README.md#errors).

- [`useSqliteAuthState`](#usesqliteauthstate): sessions in one SQLite file
- [`makeInMemoryStore`](#makeinmemorystore): chats, contacts and messages in memory

## `useSqliteAuthState`

```js
const auth = await useSqliteAuthState('./data/sessions.db', { sessionId: 'main', encryptionKey: process.env.NEO_AUTH_KEY })
const sock = makeWASocket({ auth: auth.state })
sock.ev.on('creds.update', auth.saveCreds)
```

### Parameters

| Option | Default | Meaning |
| --- | --- | --- |
| `path` (first argument) | `'./session.db'` | The database file; its folder is created (owner-only) when missing |
| `sessionId` | `'default'` | One id per bot. Several bots share a database, each under its own id |
| `database` | | An already open database (`node:sqlite`, `better-sqlite3` or `bun:sqlite`) instead of a path; `useSqliteAuthState(undefined, db)` works too |
| `encryptionKey`, `requireEncryption`, `cipher` | | Encryption at rest, as for every auth state (see [Authentication](auth.md#encryption-at-rest)) |
| `migrateFrom` | | A `useMultiFileAuthState` folder imported once into this session |
| `logger` | | Logs the driver choice and failures |

The upstream form `useSqliteAuthState({ dbPath, database, sessionId, migrateFrom })` is accepted as well.

### Returns

| Member | Meaning |
| --- | --- |
| `state` | `{ creds, keys }` for `makeWASocket`; `keys` also has `list(type)` and `listIds(type)`, so it can be the source or destination of `migrateAuthState` |
| `saveCreds()` | Writes the credentials when they changed |
| `clear()` | Deletes this session's credentials and keys; other sessions stay |
| `listSessions()` | Every session id in the database |
| `close()` | Closes the database when this call opened it; a database you passed in stays open |

### Storage

- Driver: `bun:sqlite` under Bun, `node:sqlite` on Node 22.13 and later, `better-sqlite3` otherwise (install it yourself on Node 20 to 22.12).
- WAL mode; each key batch is one transaction, so a crash never leaves half a batch.
- With a key, every row is AES-256-GCM encrypted and bound to its session, type and id: rows cannot be read, edited or moved between sessions.

### Errors

| Status | When |
| --- | --- |
| 400 | `sessionId` is empty; an invalid encryption key |
| 422 | `AuthDecryptError`: a wrong key, a modified row, or a plaintext row with `requireEncryption`. The session is never replaced by a fresh one |
| 501 | No SQLite driver is available; the message names the package to install |

## `makeInMemoryStore`

`makeInMemoryStore({ maxMessagesPerChat?, storeHistory?, logger? })` keeps chats, contacts, messages, group metadata, presences and labels in memory, fed by `store.bind(sock.ev)`. It is optional; the socket never creates one.

| Member | Meaning |
| --- | --- |
| `bind(ev)` | Follows the socket's events |
| `chats`, `contacts`, `messages[jid]`, `groupMetadata`, `presences`, `labels` | The stored state |
| `loadMessages(jid, count, cursor?)`, `loadMessage(jid, id)`, `mostRecentMessage(jid)` | Read messages, oldest first; `cursor` is `{ before: key }` or `{ after: key }` |
| `getMessage(key)` | The message content for a key: pass it as the socket's `getMessage` so retries and poll votes can be decrypted |
| `fetchGroupMetadata(jid, sock)`, `fetchImageUrl(jid, sock)`, `fetchMessageReceipts(key)` | Cached lookups |
| `getChatLabels(jid)`, `getMessageLabels(id)` | Business labels |
| `toJSON()`, `fromJSON(json)`, `writeToFile(path)`, `readFromFile(path)` | Save and restore; files are written atomically |
| `stats()` | `{ chats, contacts, groups, messages }` |

`maxMessagesPerChat` drops the oldest messages of a chat past the limit (no limit by default); `storeHistory: false` skips history sync. Memory grows with every stored message, so set both on busy bots. More in the README under [In-Memory Store](../../README.md#in-memory-store).
