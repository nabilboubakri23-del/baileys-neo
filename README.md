<h1 align="center">Baileys-Neo</h1>

<p align="center">
  <strong>A modern, fully typed WhatsApp Web API library for Node.js.</strong><br/>
  Interactive messages, AI rich responses, AI groups, usernames, interop, group and channel status, a unified media engine, one error system and a plugin system, compatible with the upstream Baileys 7.1.1 API surface.<br/>
  <sub>Built and maintained by <strong>NABIL (NEO)</strong>.</sub>
</p>

<p align="center">
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/releases/latest"><img src="https://img.shields.io/github/v/release/nabilboubakri23-del/baileys-neo?style=flat-square&color=25D366&label=release" alt="Latest release"/></a>
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/nabilboubakri23-del/baileys-neo/ci.yml?branch=main&style=flat-square&label=CI" alt="CI"/></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-128C7E?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20+"/>
  <img src="https://img.shields.io/badge/types-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/module-ESM-075E54?style=flat-square" alt="ESM"/>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-25D366?style=flat-square" alt="License: GPL-3.0"/></a>
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/stargazers"><img src="https://img.shields.io/github/stars/nabilboubakri23-del/baileys-neo?style=flat-square&color=128C7E" alt="Stars"/></a>
</p>

---

## Highlights

| | |
| --- | --- |
| **Interactive messages** | Native flow buttons, lists, carousels, albums, events, polls, payments and products through `sendMessage`. |
| **Rich** | `Rich.text()`, `Rich.image()`, `Rich.buttons()`, `Rich.carousel()`, `Rich.ai.table()` ...: one validated builder for every message type, sent with `sock.sendMessage`. See the [Rich reference](docs/api/rich.md). |
| **Rift errors** | One error system for the whole library: 70 stable codes in families, the failing `operation` and `field`, `retryable`, `retryAfter` and `handledBy`, the `jid` and `sessionId`, the exact `disconnectReason`, safe HTTP answers, colored terminal output and plain JSON. See [Errors](docs/api/errors.md). |
| **Plugin Architecture** | `registerPlugin()` adds modules without touching the library, with a clear lifecycle, dependencies, isolation and automatic cleanup. |
| **AI rich responses** | Tables, code blocks, lists, links, LaTeX and unified responses with `Rich.ai`. |
| **Unified Media Engine** | Validated uploads, ordered albums with bounded concurrency, expired-media recovery, rehosting and channel media. |
| **Socket Health Monitor** | Stalls, latency, ping failures and reconnect storms as one health status with events and snapshots. |
| **Security** | Encrypted auth states (AES-256-GCM), permission-gated plugins with an allow-list policy, and a documented [security policy](SECURITY.md). |
| **Groups and AI groups** | Groups, communities and AI groups with a bot participant (`aiGroupCreate`, `aiGroupAddBot` ...), each with its own events. See [AI Groups](docs/api/ai-groups.md). |
| **Identity and usernames** | `resolveIdentity` returns a user's PN, LID, username and profile from any input; claim, pin and look up `@usernames`; reach other platforms through WhatsApp interop. See [Usernames](docs/api/usernames.md) and [Interop](docs/api/interop.md). |
| **Status and themes** | Group and channel status (stories) with events and decoding, and per-chat themes and wallpapers. See [Group and channel status](docs/api/group-status.md) and [Chat themes](docs/api/chat-theme.md). |
| **Stickers, HD media and polls** | Sticker packs, sound stickers and premium sticker metadata; HD dual upload; polls whose options carry images. See [HD and image polls](docs/api/hd-poll.md). |
| **View-once recovery** | View-once media downloaded from its keys, or recovered from a copy the sender shared: matched by LID or phone number, chat, type and file hash, with events and stats. See [View-once](docs/api/view-once.md). |
| **Pairing in one call** | `startPairing` links an auth state by pairing code or QR code, follows the restart after pairing, and ends with one Rift on timeout, abort or failure, leaving no listener behind. See [Pairing](docs/api/pairing.md). |
| **Payments** | `sock.requestPayment`, `sendPayment`, `declinePaymentRequest`, `cancelPaymentRequest` and `sendPaymentInvite`: integer amounts checked against ISO 4217 currencies, Rift errors, `payment.*` events, and builders you can test without a socket. See [Payments](docs/api/payments.md). |
| **History sync** | History-sync chunks deduped, bounded with backpressure, downloaded in parallel with retries for retryable errors, and applied in `chunkOrder`; the same `messaging-history.set` payload, plus a `messaging-history.chunk` event per step. See [History-sync chunk queue](docs/api/history-chunk-queue.md). |
| **Reporting** | Spam reporting for messages, chats, groups and channels, with `reportAndBlock` and a report id from every call. See [Reporting](docs/api/report.md). |
| **iOS compatibility** | Interactive menus fall back to readable text when the account is paired from an iPhone. See [iOS compatibility](docs/api/ios-compat.md). |
| **Commerce and replies** | Keep in Chat, payment invitations, invoices with attachments, and one parser and router for every interactive reply. |
| **Advanced Message Inspector** | Any message decoded into type, wrappers, sender LID/PN, context, native flow payloads and media metadata. |
| **Auth and storage** | Multi-file, single-file and SQLite auth states, and an optional in-memory store. |
| **Fully typed** | TypeScript definitions for the entire API, verified on every change. |

### Startup banner

The first socket in a process prints one line before any log, QR code or pairing code:

```text
Thank you for using my baileys-neo library — by NABIL (NEO)
```

It is Cyan on a terminal and plain text when piped or with `NO_COLOR`, appears once per process, and never on import. Set `BAILEYS_NEO_QUIET=1` to hide it.

## Contents

- [Requirements](#requirements) · [Installation](#installation) · [Quick Start](#quick-start) · [TypeScript](#typescript)
- **Authentication:** [Single File Auth State](#single-file-auth-state) · [Encrypted Auth State](#encrypted-auth-state) · [SQLite Auth State](#sqlite-auth-state)
- **Media:** [Image Processing](#image-processing) · [FFmpeg](#ffmpeg)
- **Messaging:** [Standard Messages](#standard-messages) · [Advanced Messages](#advanced-messages) · [Message Options](#message-options) · [Status WhatsApp](#status-whatsapp) · [Keep in Chat](#keep-in-chat) · [Payment Invitation](#payment-invitation) · [Invoice](#invoice) · [Flow Reply Helpers](#flow-reply-helpers)
- **Core Modules:** [Rich](#rich) · [Message Compatibility Layer](#message-compatibility-layer-deprecated) · [Plugin Architecture](#plugin-architecture) · [Unified Media Engine](#unified-media-engine) · [Outbound Message Scheduler](#outbound-message-scheduler) · [Socket Health Monitor](#socket-health-monitor) · [Advanced Message Inspector](#advanced-message-inspector)
- **Builders and AI:** [Message Builders](#message-builders-chainable-api) · [AI Rich Response Messages](#ai-rich-response-messages)
- **API Reference:** [Overview](docs/api/README.md) · [Connection](docs/api/connection.md) · [Messaging](docs/api/messaging.md) · [Groups and Communities](docs/api/groups.md) · [Account and Chats](docs/api/account.md) · [Channels](docs/api/channels.md) · [Media](docs/api/media.md) · [Authentication](docs/api/auth.md) · [Database](docs/api/database.md) · [Interactive](docs/api/interactive.md) · [Plugins](docs/api/plugins.md) · [Monitoring](docs/api/monitoring.md) · [Advanced](docs/api/advanced.md) · [Compatibility](docs/api/compatibility.md) · [Errors](docs/api/errors.md) · [AI Groups](docs/api/ai-groups.md) · [Interop](docs/api/interop.md) · [Usernames](docs/api/usernames.md) · [iOS compatibility](docs/api/ios-compat.md) · [Group and channel status](docs/api/group-status.md) · [Reporting](docs/api/report.md) · [Chat themes](docs/api/chat-theme.md) · [HD and image polls](docs/api/hd-poll.md) · [View-once](docs/api/view-once.md) · [Pairing](docs/api/pairing.md) · [Payments](docs/api/payments.md) · [History sync](docs/api/history-chunk-queue.md)
- **APIs:** [Newsletter API](#newsletter-api) · [Community API](#community-api) · [In-Memory Store](#in-memory-store)
- **Project:** [Feature Inventory](docs/FEATURES.md) · [Changelog](CHANGELOG.md) · [Compatibility](COMPATIBILITY.md) · [Security](SECURITY.md) · [Vendor updates](docs/vendor-update.md) · [Architecture](#architecture) · [Testing](#testing) · [Versioning](#versioning) · [Contributing](#contributing) · [Disclaimer](#disclaimer) · [License](#license) · [Notice](NOTICE.md)

---

## Requirements

- **Node.js 20 or newer** (checked on install).
- **ESM only for `import`.** `require()` also works from Node 20.19, 22.12, 24 and 26, through Node's own ESM-from-CJS support; below those versions a CommonJS `require` throws `ERR_REQUIRE_ESM`.
- An ES module project: `"type": "module"` in your `package.json`, or `.mjs` files.
- Optional peer dependencies, installed only when you need them: `sharp`, `@napi-rs/image` or `jimp` for images, `audio-decode` for voice-note waveforms, `music-metadata` for audio duration metadata, `better-sqlite3` for the SQLite auth state, `link-preview-js` for link previews, and FFmpeg on the `PATH` for video thumbnails.

Audio duration metadata uses the optional `music-metadata` peer, declared at `^11.16.1`. This supported range includes fixes for parser denial-of-service advisories in earlier versions. Install it only when calling `getAudioDuration` or when audio duration must be inferred; normal package imports and non-audio operations do not load it. Without it, the call throws a Rift `DEPENDENCY_MISSING` error with an install instruction.

```bash
npm install music-metadata@^11.16.1
```

## Installation

Install a tagged release straight from GitHub:

```bash
npm install github:nabilboubakri23-del/baileys-neo#v3.7.1
```

The package carries its mandatory runtime code, vendored libraries and WASM files. A consuming app does not need this source repository or a build step. To install a local or offline tarball, run `npm pack` in the checkout, then install the generated file from the consumer project:

```bash
npm install /absolute/path/to/baileys-neo-3.7.1.tgz
```

**Requirements**

| Runtime | Library | SQLite auth state (`useSqliteAuthState`) |
| --- | --- | --- |
| Node.js 22.13 or later | Supported | Built in (`node:sqlite`), nothing to install |
| Node.js 20 to 22.12 | Supported | **Install the driver yourself:** `npm install better-sqlite3` |
| Bun | Supported | Built in (`bun:sqlite`) |

> `better-sqlite3` is an optional peer dependency: installing Baileys-Neo does not install it. On Node 20 without it, `useSqliteAuthState` throws a clear error naming the fix. The multi-file and single-file auth states need no driver.

Or work on the library itself:

```bash
git clone https://github.com/nabilboubakri23-del/baileys-neo.git
cd baileys-neo
npm install
npm test
```

---

## Quick Start

Inject a custom logger with `makeWASocket({ auth, logger })`. The logger is optional and defaults to silent output; missing log methods are safe no-ops. Pino-compatible loggers can be passed directly. For Winston, wrap the instance with the exported adapter so Pino-style `(metadata, message)` calls are translated to Winston's `(message, metadata)` convention:

```js
import winston from 'winston'
import makeWASocket, { createWinstonLogger } from 'baileys-neo'

const logger = createWinstonLogger(winston.createLogger({ transports: [new winston.transports.Console()] }))
const sock = makeWASocket({ auth: state, logger })
```

Use `createConsoleLogger()` to route logs to the standard console methods. If no logger is supplied, logging is silent.

```js
import makeWASocket, { useMultiFileAuthState, Browsers, Rich, createConsoleLogger } from 'baileys-neo'

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('./session')

  const sock = makeWASocket({
    auth: state,
    logger: createConsoleLogger(),
    browser: Browsers.ubuntu('Chrome')
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) console.log('Scan this QR code:', qr)
    if (connection === 'open') console.log('Connected')
    if (connection === 'close') {
      console.error(lastDisconnect?.error)          // a colored Rift: code, reason, retry advice
      if (lastDisconnect?.error?.retryable) start()
    }
  })

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0]
    if (!msg?.message || msg.key.fromMe) return

    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''
    if (text === '.menu') {
      await sock.sendMessage(msg.key.remoteJid, Rich.buttons('Choose an option', [
        { text: 'Ping', id: '.ping' },
        { text: 'Website', url: 'https://example.com' }
      ], { title: 'Menu' }), { quoted: msg })
    }
  })
}

start()
```

---

## TypeScript

Type definitions ship with the package (`"types": "src/index.d.ts"`); there is nothing extra to install. They cover the whole API: `sendMessage` content and options, the `send*` rich message methods, the builders, the core modules, the store and the auth states.

```ts
import makeWASocket, { makeInMemoryStore, Rich, useSqliteAuthState, type WAMessage } from 'baileys-neo'

const { state, saveCreds } = await useSqliteAuthState('./session.db')
const store = makeInMemoryStore({ maxMessagesPerChat: 500 })
const sock = makeWASocket({ auth: state, getMessage: store.getMessage })
sock.ev.on('creds.update', saveCreds)
store.bind(sock.ev)

const sent: WAMessage | undefined = await sock.sendMessage(jid, { text: 'Pick one', spoiler: true })
await sock.sendMessage(jid, Rich.buttons('Menu', [{ text: 'Ping', id: '.ping', icon: 'document' }]))
```

Use `"module": "nodenext"` (or `"bundler"`) in your `tsconfig.json`.

---

## Single File Auth State

Keep the whole session in one JSON file. Handy on hosts where hundreds of small files are awkward (copying, backups, read-only images with one mounted file).

```js
import makeWASocket, { useSingleFileAuthState } from 'baileys-neo';

const auth = await useSingleFileAuthState('./data/session.json', {
  flushDelayMs: 3000,         // key writes are batched; creds are written at once
  migrateFrom: './session'    // optional: import an old useMultiFileAuthState folder once
});

const sock = makeWASocket({ auth: auth.state });
sock.ev.on('creds.update', auth.saveCreds);

// await auth.flush();  // write pending changes now (e.g. before shutdown)
// await auth.clear();  // logout / unlink: delete the session file
// await auth.close();  // flush and release the file
```

- Writes are atomic (temp file, fsync, rename), so a crash never leaves half a file.
- A damaged file is renamed to `session.json.corrupt` and a fresh session starts.
- For many bots or large sessions, prefer `useSqliteAuthState`.

---

## Session Cleanup

A `useMultiFileAuthState` folder writes one file per key plus a `.bak` copy of each, so a bot in many groups reaches thousands of files. `startSessionCleanup` keeps the folder small and never removes what keeps the account linked:

```js
import makeWASocket, { startSessionCleanup, useMultiFileAuthState } from 'baileys-neo'

const { state, saveCreds } = await useMultiFileAuthState('./session')
const cleanup = startSessionCleanup('./session', { logger }) // now, then every 6 hours
// cleanup.run() cleans on demand, cleanup.stop() ends the timer
```

- **Never removed:** `creds.json` and its backup, identity keys, pre-keys, app-state keys and versions, LID mappings, tctokens, your own device sessions, and any file it does not recognise.
- **Removed:** `.tmp` files left by an interrupted write, `.bak` copies whose main file is present, and sessions, group sender keys, sender-key memory and device lists not written for 30 days (`staleAfterMs`). WhatsApp rebuilds those on the next message.
- Each deletion holds the auth state's own file lock and takes the `.bak` with it, so a removed key is never read back. `dryRun: true` reports without deleting; `cleanSessionFolder(folder)` runs once.

## Encrypted Auth State

Session files give full control of the account. Every built-in auth state encrypts its records at rest when given a key:

```js
import { generateAuthKey, useMultiFileAuthState, useSingleFileAuthState, useSqliteAuthState } from 'baileys-neo'

// once: generateAuthKey() -> keep the value in a secret manager or an environment variable
const key = process.env.NEO_AUTH_KEY

await useMultiFileAuthState('./session', { encryptionKey: key })
await useSingleFileAuthState('./data/session.json', { encryptionKey: key })
await useSqliteAuthState('./session.db', { encryptionKey: key })
```

- AES-256-GCM with a fresh IV per record; each record is bound to its own name, so files and rows cannot be edited or swapped.
- `encryptionKey` is 32 random bytes (Buffer, base64 or hex) or a passphrase of 12+ characters (stretched with scrypt).
- A wrong key throws `AuthDecryptError`; the session is never moved aside or replaced by a fresh one.
- Existing plaintext sessions keep working and are encrypted record by record as they are written. Set `requireEncryption: true` to refuse plaintext once migrated.
- `createAuthCipher(key)` returns the cipher for custom stores.

See [SECURITY.md](SECURITY.md) for key handling.

---

## SQLite Auth State

Store the WhatsApp session (creds + Signal keys) in one SQLite file instead of hundreds of JSON files. Several bots (for example NEO RELAY sub-bots) can share one database, each under its own `sessionId`.

```js
import makeWASocket, { useSqliteAuthState } from 'baileys-neo';

const auth = await useSqliteAuthState('./data/sessions.db', {
  sessionId: 'main',          // one id per bot / sub-bot
  migrateFrom: './session'    // optional: import an old useMultiFileAuthState folder once
});

const sock = makeWASocket({ auth: auth.state });
sock.ev.on('creds.update', auth.saveCreds);

// logout / unlink: wipe only this session, other sessions stay
// auth.clear();
// auth.listSessions();  // ['main', 'sub-212600000000', ...]
// auth.close();
```

- Driver: Bun's `bun:sqlite`, Node >= 22.13 `node:sqlite` (built in). **On Node 20 to 22.12, run `npm install better-sqlite3` first**; it is not installed with the library.
- You can also pass an already open database object: `useSqliteAuthState(undefined, db)` or `{ database: db, sessionId }`.
- Writes use WAL mode and one transaction per key batch.

---

## Image Processing

Thumbnails, profile pictures and `BaseBuilder.resize` need one image library. Baileys-Neo supports three and uses the first one installed:

| Order | Library | Notes |
| --- | --- | --- |
| 1 | `sharp` | Fastest, needs libvips binaries |
| 2 | `@napi-rs/image` | Prebuilt Rust binaries, no system libraries; good choice for small hosts |
| 3 | `jimp` | Pure JavaScript, slowest |

```bash
npm install @napi-rs/image
```

Force a backend in code or with an environment variable:

```js
import { setImageProcessingLibrary, getImageProcessingLibraryName } from 'baileys-neo'

setImageProcessingLibrary('@napi-rs/image') // or 'sharp', 'jimp'; null = automatic
console.log(await getImageProcessingLibraryName()) // '@napi-rs/image'
```

```bash
BAILEYS_IMAGE_LIBRARY=@napi-rs/image node index.js
```

Forcing a library that is not installed throws a clear error instead of silently falling back.

---

## FFmpeg

Video thumbnails are made by FFmpeg through `spawn`: the frame is read straight from FFmpeg's output (no temporary file), each run has a time limit, and a stuck process is killed instead of hanging the bot.

```js
import { runFFmpeg, extractVideoThumb } from 'baileys-neo'

// one JPEG frame at 1.5 s, 320 px wide
const jpeg = await extractVideoThumb('./clip.mp4', '1.5', { width: 320 })

// any FFmpeg job; stdout comes back as a Buffer
const controller = new AbortController()
const mp3 = await runFFmpeg(['-i', 'pipe:0', '-vn', '-f', 'mp3', 'pipe:1'], {
    input: videoBuffer,       // Buffer or Readable piped to stdin
    timeoutMs: 60_000,        // default 30 s, 0 = no limit
    signal: controller.signal // cancel at any time
})
```

- Set `FFMPEG_PATH` (or the `ffmpegPath` option) when the binary is not on `PATH`.
- Errors carry the exit code and the end of FFmpeg's log; a missing binary says so.

---

## Standard Messages

Basic message types supported via `sock.sendMessage(jid, content, options)`.

### Text
```js
await sock.sendMessage(jid, { text: 'Hello World!' });
```

### Text with Mention
```js
await sock.sendMessage(jid, {
  text: 'Hello @628xxx!',
  mentions: ['628xxx@s.whatsapp.net']
});
```

### Image
```js
await sock.sendMessage(jid, {
  image: { url: './photo.jpg' },
  caption: 'A photo'
});
```

### Video
```js
await sock.sendMessage(jid, {
  video: { url: './video.mp4' },
  caption: 'A video',
  gifPlayback: false
});
```

### Audio / Voice Note
```js
await sock.sendMessage(jid, {
  audio: { url: './audio.ogg' },
  mimetype: 'audio/ogg; codecs=opus',
  ptt: true
});
```

### Sticker
```js
await sock.sendMessage(jid, {
  sticker: { url: './sticker.webp' }
});
```

### Document
```js
await sock.sendMessage(jid, {
  document: { url: './file.pdf' },
  fileName: 'document.pdf',
  mimetype: 'application/pdf'
});
```

### Location
```js
await sock.sendMessage(jid, {
  location: {
    degreesLatitude: -6.2,
    degreesLongitude: 106.8,
    name: 'Jakarta'
  }
});
```

### Contact
```js
await sock.sendMessage(jid, {
  contacts: {
    displayName: 'John Doe',
    contacts: [{
      vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:John Doe\nTEL:+628xxx\nEND:VCARD'
    }]
  }
});
```

### Reaction
```js
await sock.sendMessage(jid, {
  react: { key: msg.key, text: '\u2764\uFE0F' }
});
```

### Poll
```js
await sock.sendMessage(jid, {
  poll: {
    name: 'Favorite Language?',
    values: ['JavaScript', 'Python', 'Go'],
    selectableCount: 1
  }
});
```

### Forward Message
```js
await sock.sendMessage(jid, {
  forward: msg,
  forwardingScore: 1,
  isForwarded: true
});
```

### Delete Message
```js
await sock.sendMessage(jid, { delete: msg.key });
```

### Edit Message
```js
await sock.sendMessage(jid, {
  text: 'Edited content',
  edit: msg.key
});
```

### Disappearing Messages
```js
await sock.sendMessage(jid, { disappearingMessagesInChat: 86400 });
```

### Keep in Chat
Keep a message in a chat with disappearing messages so it survives the timer, or release it.
```js
await sock.sendMessage(jid, { keepInChat: msg.key });              // keep
await sock.sendMessage(jid, { keepInChat: msg.key, undo: true });  // release
```

Keeps from other participants arrive as `messages.update` on the target message:

```js
import { isKeptInChat } from 'baileys-neo'

sock.ev.on('messages.update', updates => {
  for (const { key, update } of updates) {
    if (update.keepInChat) console.log(key.id, isKeptInChat(update) ? 'kept' : 'released')
  }
})
```

`parseKeepInChat(message)` reads a raw keep, and `buildKeepInChatMessage(key, { undo })` returns the payload.

---

## Core Modules

Five self-contained modules that sit on top of the socket. Each one is optional, tested on its own, and fully typed.

### Rich

`Rich` builds every message type; `sock.sendMessage` sends it. Each function is synchronous and returns plain content, validated with an `INVALID_ARGUMENT` Rift that names the field. The full list is in [docs/api/rich.md](docs/api/rich.md) and [docs/MESSAGES.md](docs/MESSAGES.md).

```js
import { Rich } from 'baileys-neo'

await sock.sendMessage(jid, Rich.text('Salam'))
await sock.sendMessage(jid, Rich.image(buffer, { caption: 'Image' }))
await sock.sendMessage(jid, Rich.document(pdf, { fileName: 'file.pdf', mimetype: 'application/pdf' }))
await sock.sendMessage(jid, Rich.buttons('Choose an option', [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }]))
await sock.sendMessage(jid, Rich.list('Pick one', 'Open', [{ title: 'Plans', rows: [{ id: '.pro', title: 'Pro' }] }]))
await sock.sendMessage(jid, Rich.carousel([{ title: 'Card', body: 'One', image: buffer, buttons: [{ text: 'Pick', id: '.pick' }] }]))
await sock.sendMessage(jid, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']]), { quoted: msg })
```

`MessageBuilders` (`sock.messageBuilders`), the `Button`, `ButtonV2`, `Carousel` and `AIRich` builders and `sendAdvancedMessage` are deprecated: they keep working in 3.x, warn once, and are removed in v4. See [Migrating to Rich](docs/MIGRATING-TO-RICH.md).

### Message Compatibility Layer (deprecated)

`sock.sendAdvancedMessage(jid, spec, options)` sends any message from one simple shape. The library validates the spec, builds the right payload (native flow, carousel, poll, vCard, AI rich response, ...) and always resolves to a `WAMessage`.

```js
await sock.sendAdvancedMessage(jid, {
  type: 'interactive',
  title: 'NEO BOT',
  body: 'Choose an option',
  footer: 'Baileys-Neo',
  buttons: [
    { text: 'Menu', id: '.menu' },
    { text: 'Website', url: 'https://example.com' },
    { text: 'Copy code', copy: 'NEO-2026' }
  ]
}, { quoted: msg })
```

| `type` | Main fields |
| --- | --- |
| `text` | `text` |
| `image` `video` `audio` `voice` `document` `sticker` | `media` (URL, path, Buffer, `{ url }`, `{ stream }`), `caption`, `fileName`, `ptt`, `gif`, `viewOnce` |
| `interactive` (`buttons`) | `title`, `subtitle`, `body`, `footer`, `buttons`, header `image` / `video` / `document` |
| `list` | `title`, `body`, `footer`, `buttonText`, `sections: [{ title, rows: [{ id, title, description }] }]` |
| `carousel` | `body`, `footer`, `cards: [{ title, body, footer, image, video, buttons }]` (1 to 10) |
| `poll` | `name`, `options` (2 to 12), `selectableCount` |
| `location` | `latitude`, `longitude`, `name`, `address` |
| `contact` (`contacts`) | `name`, `phone`, `org`, or `contacts: [...]` |
| `reaction` (`react`) | `key`, `emoji` (`''` removes it) |
| `album` | `items: [{ type: 'image' \| 'video', media, caption }]` (2 to 30) |
| `table` | `title`, `headers`, `rows`, `footer` (AI rich response) |
| `code` | `code`, `language`, `title`, `footer` (AI rich response) |
| `raw` | `content`: any `sendMessage` content |

Every type except `table` and `code` also takes `mentions`, `contextInfo`, `externalAdReply` and `flags` (message flags such as `{ spoiler: true }`). Buttons use the shorthand of [Native flow buttons](#native-flow-buttons): `id`, `url`, `copy`, `call`, `sections`, plus `icon`.

A bad spec is rejected with a 400 error that names the field (`list: duplicate row id ".ping"`, `poll: "options" needs 2 to 12 items, got 1`) before anything reaches WhatsApp.

**Read messages in the same shape.** `parseAdvancedMessage(msg)` turns a received message back into a spec, and every button, list or template reply into `{ type: 'reply', id, text }`:

```js
import { parseAdvancedMessage } from 'baileys-neo'

const parsed = parseAdvancedMessage(msg)
if (parsed.type === 'reply' && parsed.id === '.menu') {
  await sock.sendAdvancedMessage(msg.key.remoteJid, menuSpec, { quoted: msg })
}
```

**Custom types.** Register your own type once and send it like the built-in ones. Return `sendMessage` content, or `{ rich: quoted => ... }` for an AI rich response:

```js
sock.messageCompat.registerType('greeting', (spec, { fail }) => {
  if (!spec.name) fail('greeting: "name" is required')
  return { text: `Welcome ${spec.name}!` }
})

await sock.sendAdvancedMessage(jid, { type: 'greeting', name: 'Nabil' })
```

In TypeScript, declare it for typed specs: `declare module 'baileys-neo' { interface AdvancedCustomTypes { greeting: { name: string } } }`. `sock.messageCompat.build(spec)` returns the payload without sending, which helps in tests.

### Plugin Architecture

Add modules to the library without editing its files. A plugin runs on every socket, behind a guarded view of it, with a clear lifecycle and automatic cleanup.

```js
import makeWASocket, { registerPlugin } from 'baileys-neo'

registerPlugin({
  name: 'neo-extension',
  version: '1.0.0',
  initialize(sock, ctx) {
    ctx.on('messages.upsert', async ({ messages }) => {
      const msg = messages[0]
      if (msg.message?.conversation === '.ping') {
        await sock.sendMessage(msg.key.remoteJid, { text: 'pong' }, { quoted: msg })
      }
    })
    ctx.expose({ ping: () => 'pong' })
  },
  onConnect(sock, ctx) { ctx.logger.info('connected') },
  onDisconnect(ctx, { error }) { ctx.logger.warn({ error }, 'disconnected') },
  destroy(ctx) { /* close files, flush caches */ }
})

const sock = makeWASocket({ auth })   // every registered plugin starts here
```

**Lifecycle (per socket)**

| Hook | When |
| --- | --- |
| `initialize(sock, ctx)` | once, when the socket is created or `sock.plugins.use()` adds the plugin |
| `onConnect(sock, ctx)` | every time the connection opens (right away if it is already open) |
| `onDisconnect(ctx, { error, date })` | every time the connection closes |
| `destroy(ctx)` | once, when the plugin is removed or the socket is destroyed |

Status moves `pending` → `initializing` → `ready` → `destroyed`, or to `failed` when `initialize` throws, takes longer than `timeoutMs` (default 10 s), or a dependency is missing, failed or part of a cycle. A failed plugin never stops the socket or the other plugins.

**Isolation**

- The plugin's `sock` can call every socket function but cannot replace, add or delete properties (`sock.sendMessage = ...` throws), and `sock.ev` only allows listening (`on`, `off`, `process`), never `emit`.
- Listeners added with `ctx.on` / `sock.ev.on`, timers from `ctx.setTimeout` / `ctx.setInterval`, and message types from `ctx.registerMessageType` are released when the plugin is destroyed; `ctx.signal` is aborted.
- An error in any hook or handler, sync or async, is caught, logged with the plugin name and kept in its `errors` (last 20).

**Context**: `ctx.name`, `ctx.logger` (tagged with the plugin name), `ctx.storage` (private `Map`), `ctx.signal`, `ctx.on/off`, timers, `ctx.expose(api)`, `ctx.use(dependency)`, `ctx.registerMessageType(type, build)` for [`sendAdvancedMessage`](#message-compatibility-layer-deprecated).

**Dependencies**

```js
registerPlugin({
  name: '@neo/commands',
  dependencies: ['neo-db'],          // started after neo-db, failed if it is missing
  initialize(sock, ctx) {
    const db = ctx.use('neo-db')     // only declared dependencies are reachable
  }
})
```

**Managing plugins**

```js
await sock.plugins.ready              // [{ name, status, failure, errors, ... }]
await sock.plugins.use(plugin)        // add to this socket now
await sock.plugins.remove('name')     // refused while other plugins depend on it
sock.plugins.api('neo-extension')     // the API it exposed
sock.plugins.list()

makeWASocket({ auth, plugins: [localPlugin], globalPlugins: false })
unregisterPlugin('neo-extension')
```

A plugin passed in `plugins` replaces a global one with the same name. Sockets created later pick up `registerPlugin` changes; a running socket keeps its plugins until it is destroyed.

**Permissions and policy**

> Plugins are **not sandboxed**: they run in your process with full Node.js access. Only load plugins you trust.

Sensitive socket members need a declared permission:

| Permission | Socket members |
| --- | --- |
| `credentials` | `authState`, `signalRepository`, `logout`, `requestPairingCode`, pre-key upload and rotation |
| `transport` | `ws`, `sendNode`, `query`, `sendRawMessage`, `sendWAMBuffer`, `connect`, `disconnect`, `end`, `destroy` |

```js
registerPlugin({ name: 'raw-tools', permissions: ['transport'], initialize(sock) { sock.query(...) } })

makeWASocket({
  auth,
  pluginPolicy: {
    allow: ['raw-tools', '@neo/commands'], // only these plugins may run
    permissions: ['transport']             // the most any plugin may be granted
  }
})
```

A plugin that reads a member without its permission gets a clear error; one refused by the policy fails to start with the reason in `sock.plugins.get(name).failure`.

### Unified Media Engine

One layer for every kind of media: image, video, audio, sticker, document, albums and channel (newsletter) media. It sits on the library's own encryption and upload pipeline, so caching, thumbnails and channel uploads behave exactly as in `sendMessage`, and adds validation, ordered albums with bounded concurrency, downloads that recover expired media, rehosting and lifecycle hooks.

```js
import { createMediaEngineFromSocket } from 'baileys-neo'

const media = createMediaEngineFromSocket(sock, {
  concurrency: 3,                                  // parallel uploads, output keeps input order
  limits: { video: 64 * 1024 * 1024 },             // optional per-type byte limits (413 when exceeded)
  onEvent: ({ stage, type, target, durationMs }) => logger.debug({ stage, type, target, durationMs })
})

// Send: classic Baileys shape or the engine's { type, source } shape
await media.send(jid, { type: 'image', source: { url: './photo.jpg' }, caption: 'Hello' })
await media.send(jid, { document: { url: './report.pdf' }, fileName: 'report.pdf' })

// Albums: 2 to 30 images/videos, validated before anything is uploaded
await media.sendAlbum(jid, [
  { image: { url: './one.jpg' }, caption: 'One' },
  { type: 'video', source: { url: './two.mp4' } }
])

// Prepare without sending (a channel jid uses the unencrypted channel upload automatically)
const { imageMessage } = await media.prepare({ image: { url: './cover.jpg' } }, { jid: '1203...@newsletter' })
const { albumMessage, items } = await media.prepareAlbum([{ image: buf1 }, { image: buf2 }])

// Download received media; expired media (404/410) is re-requested from the sender's device
const buffer = await media.download(msg)
const stream = await media.download(msg, { as: 'stream' })

// Rehost: upload received media again as fresh media, e.g. forward a chat video to your channel
const channelCopy = await media.rehost(msg, { jid: channelJid, overrides: { caption: 'New on the channel' } })
await sock.relayMessage(channelJid, channelCopy, {})
```

| Method | What it does |
| --- | --- |
| `detect(content)` / `detectMessage(message)` | Media type of sendable content or of a received message (view-once and other wrappers included) |
| `normalize(content)` / `validate(content)` | Convert to the classic shape; check type, source and size limits |
| `prepare(content, { jid })` | Encrypt (or raw-upload for channels) and return the prepared `proto.Message` |
| `prepareMany(items)` / `prepareAlbum(items)` | Several items in input order with bounded concurrency; albums also return `expectedImageCount`/`expectedVideoCount` |
| `send(jid, content)` / `sendAlbum(jid, items)` | Validate, then send through `sock.sendMessage` |
| `download(message, { as, reuploadOnExpired })` | Decrypted buffer or stream, recovering expired media through `sock.updateMediaMessage` |
| `toContent(message)` / `rehost(message, options)` | Turn received media back into sendable content, or into a freshly uploaded message |
| `reupload(message)` | Ask the sender's device to re-upload media |

`createMediaEngine({ upload, reupload, send, defaults, limits, concurrency, maxAlbumItems, onEvent })` builds the same engine without a socket. Hooks receive `prepare:*`, `download:*` and `reupload:*` stages; a hook that throws is logged and never breaks delivery.

### Outbound Message Scheduler

`createOutboundSendScheduler(sock)` is an opt-in pacing layer for bots that send bursts of messages. It bounds the waiting queue, sends up to four messages concurrently across different chats by default, and always keeps messages to the same chat in FIFO order. Tune it at creation or while it is running; `sock.sendMessage` itself is unchanged.

```js
import makeWASocket, { createOutboundSendScheduler } from 'baileys-neo'

const sock = makeWASocket({ auth: state })
const sender = createOutboundSendScheduler(sock, {
  maxConcurrent: 3,       // independent chats in flight; maximum 256
  minIntervalMs: 40,      // minimum spacing between starting sends
  maxQueueSize: 500       // waiting sends; overflow raises SCHEDULER_QUEUE_FULL
})

await Promise.all([
  sender.send('212600000000@s.whatsapp.net', { text: 'First' }),
  sender.send('212611111111@s.whatsapp.net', { text: 'Second' })
])

sender.configure({ maxConcurrent: 5, minIntervalMs: 20 }) // adjust throughput at runtime
console.log(sender.snapshot())
await sender.close({ drain: true }) // stop after pending work is sent
```

`pause()`, `resume()` and `drain()` control queued work; `close()` stops accepting sends and, by default, discards only items still waiting (in-flight sends finish). Queue overflow is explicit backpressure (`SCHEDULER_QUEUE_FULL`), not a dropped message. This scheduler does not bypass WhatsApp limits or make an individual network round trip faster: start with conservative settings, monitor failures, and raise concurrency only when the account and connection handle it well. Direct `sock.sendMessage(...)` retains its existing behavior.

### Socket Health Monitor

`createSocketHealthMonitor(sock)` watches a socket from the outside, without changing how it connects, and turns what it sees into one status: `healthy`, `degraded`, `unhealthy`, `offline` or `stopped`.

| Detects | How | Issue |
| --- | --- | --- |
| Disconnects | `connection.update` close, with reason, status code, who closed it and how long it lasted | `disconnect` event |
| Transport stall | Connection reports open but no data arrives for `transportStallMs` (75 s) | `transport-stall` (critical) |
| Event stall | No application events for `eventStallMs` (off by default, since quiet accounts are normal) | `event-stall` |
| Latency | Ping round trip every `pingIntervalMs` (30 s): last, avg, p95, min, max | `high-latency` above `latencyWarnMs` (2 s) |
| Failed probes | `pingFailureThreshold` (2) failed pings in a row | `ping-failure` |
| Reconnect storm | More than `reconnectStormThreshold` (5) reconnects within `reconnectWindowMs` (5 min) | `reconnect-storm` (critical) |
| Socket errors | Transport errors, unexpected disconnects and failed pings, kept in a bounded log (`maxErrors`, 50) | `error` event |

```js
import makeWASocket, { createSocketHealthMonitor } from 'baileys-neo'

const sock = makeWASocket({ auth: state })
const health = createSocketHealthMonitor(sock, { eventStallMs: 10 * 60_000 })

health
  .on('status', ({ previous, status, issues }) => logger.info({ previous, status, issues }, 'socket health'))
  .on('issue', issue => alert(`WhatsApp socket: ${issue.type}`, issue.details))
  .on('resolved', issue => logger.info(`${issue.type} cleared after ${issue.durationMs} ms`))
  .on('disconnect', d => logger.warn(d, 'disconnected'))

// Health endpoint
app.get('/health', (req, res) => {
  const snapshot = health.snapshot()   // plain JSON: status, latency, reconnects, issues, disconnects, errors
  res.status(health.isHealthy() ? 200 : 503).json(snapshot)
})

await health.ping()   // one manual round trip in ms
health.stop()         // detach every listener and timer
```

Issues raise once and resolve on their own (new data, a new event, a fast ping, the window passing). Monitor listeners that throw are contained, so monitoring never breaks the socket.

### Advanced Message Inspector

`inspectMessage(msg)` explains how any received (or generated) message is built, as a plain JSON-safe report. Use it to study other bots' messages, debug interactive payloads, or answer a `.protocol` command.

| Section | What it shows |
| --- | --- |
| `type`, `category`, `path` | Real content type (`interactiveMessage`, `imageMessage`, ...), its category, and the full path to it |
| `wrappers` | Every wrapper peeled on the way: ephemeral, view once (V2, extension), document with caption, edited, bot forwarded, group status, spoiler, ... |
| `sender` | Chat kind, sender, `lid` / `pn` pair, `addressingMode`, device id, device guessed from the id, push name, bot flag |
| `contextInfo` | Quote (id, participant, quoted type), mentions, forwarding score, disappearing timer, ad reply, newsletter forward, AI bot info |
| `messageContextInfo` | Message secret, album/child association, bot metadata, device list version |
| `interactive` | Interactive / carousel / buttons / list / template: header, body, footer, cards, rows |
| `nativeFlow` | Every native flow button with its `buttonParamsJson` parsed, message params and version; or the tapped reply's params |
| `response` | Native flow, buttons, list and template replies with the selected id |
| `unifiedResponse` | AI rich responses: submessage types and the decoded `unifiedResponse` sections and primitive types |
| `media` | Mimetype, size, duration, dimensions, ptt, view once, thumbnail, waveform, direct path, host, hashes |
| `protocol` | Revoke, edit (with the edited content inspected), ephemeral settings |

```js
import { inspectMessage, formatInspection } from 'baileys-neo'

sock.ev.on('messages.upsert', async ({ messages }) => {
  for (const msg of messages) {
    const text = msg.message?.conversation ?? msg.message?.extendedTextMessage?.text
    if (text !== '.protocol') continue

    // inspect the replied-to message, or the command itself
    const quoted = msg.message?.extendedTextMessage?.contextInfo
    const target = quoted?.quotedMessage
      ? { key: { remoteJid: msg.key.remoteJid, id: quoted.stanzaId, participant: quoted.participant }, message: quoted.quotedMessage }
      : msg

    const report = inspectMessage(target)          // { raw: true } adds a JSON-safe dump
    await sock.sendMessage(msg.key.remoteJid, { text: formatInspection(report) }, { quoted: msg })
  }
})
```

Malformed JSON in button params is reported as `{ invalidJson }` instead of throwing, protobuf `Long` values become numbers and bytes are summarized, so the report can always be logged or stored as JSON.

---

## Advanced Messages

These message types are auto-detected and processed by the internal `MessageBuilders` system when passed through `sendMessage()`.

### Native Flow Buttons

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    title: 'Welcome!',
    footer: 'Powered by Baileys-Neo',
    buttons: [
      {
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: 'Menu',
          id: '.menu'
        })
      },
      {
        name: 'cta_url',
        buttonParamsJson: JSON.stringify({
          display_text: 'Website',
          url: 'https://example.com'
        })
      },
      {
        name: 'cta_copy',
        buttonParamsJson: JSON.stringify({
          display_text: 'Copy Code',
          copy_code: 'YELIB2024'
        })
      }
    ],
    header: 'Choose an option',
    image: { url: 'https://example.com/banner.jpg' }
  }
});
```

### Button Types Reference

| name | buttonParamsJson fields | Description |
| ---- | ----------------------- | ----------- |
| `quick_reply` | `display_text`, `id` | Sends the `id` back as a message |
| `cta_url` | `display_text`, `url` | Opens a URL when tapped |
| `cta_copy` | `display_text`, `copy_code` | Copies text to clipboard |
| `single_select` | `title`, `sections` | Shows a list/select menu |
| `call_permission_request` | `display_text`, `id` | Requests call permission |

### Button Features

| Feature | Field | Description |
| ------- | ----- | ----------- |
| Limited Time Offer | `limited_time_offer_seconds` | Shows countdown timer on button |
| Bottom Sheet | `bottom_sheet` | Renders options as a bottom sheet |
| Tap Target Config | `tap_target_configuration` | Custom tap target behavior |

### List Menu (single_select)

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    title: 'Select Category',
    footer: 'Powered by Baileys-Neo',
    buttons: [
      {
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Menu',
          sections: [
            {
              title: 'Games',
              rows: [
                { title: 'Quiz', id: '.quiz' },
                { title: 'Guess', id: '.guess' }
              ]
            },
            {
              title: 'Tools',
              rows: [
                { title: 'Sticker', id: '.sticker' },
                { title: 'TTS', id: '.tts' }
              ]
            }
          ]
        })
      }
    ],
    header: 'Bot Menu'
  }
});
```

### Carousel Message

Carousels are sent with the `<biz>` native flow node WhatsApp needs to display them (added in v2.16.1 after the live check showed carousels arriving but not displayed on Android). Give every card an image or video header: in the live check (Android, 2026-12-08) cards with image headers were displayed and their buttons sent replies, while cards without media were shown as an empty bubble. Baileys-Neo logs a warning for cards without media (`getCarouselCardsWithoutMedia` returns their indexes).

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    title: 'Our Products',
    footer: 'Powered by Baileys-Neo',
    carouselMessage: {
      cards: [
        {
          body: { text: 'Product A - Rp50,000' },
          footer: { text: '10% off' },
          header: { title: 'Product A' },
          nativeFlowMessage: {
            buttons: [{
              name: 'quick_reply',
              buttonParamsJson: JSON.stringify({ display_text: 'Buy', id: '.buy_a' })
            }]
          }
        },
        {
          body: { text: 'Product B - Rp75,000' },
          footer: { text: '15% off' },
          header: { title: 'Product B' },
          nativeFlowMessage: {
            buttons: [{
              name: 'quick_reply',
              buttonParamsJson: JSON.stringify({ display_text: 'Buy', id: '.buy_b' })
            }]
          }
        }
      ],
      messageVersion: 1
    }
  }
});
```

### Album Message

Send multiple images/videos as a grouped album:

```js
await sock.sendMessage(jid, {
  albumMessage: [
    { image: { url: './photo1.jpg' }, caption: 'Photo 1' },
    { image: { url: './photo2.jpg' }, caption: 'Photo 2' },
    { video: { url: './video.mp4' }, caption: 'Video' }
  ]
});
```

### Event Message

```js
await sock.sendMessage(jid, {
  eventMessage: {
    name: 'Community Meetup',
    description: 'Join us for the monthly meetup!',
    startTime: Date.now() + 86400000,
    location: { degreesLatitude: -6.2, degreesLongitude: 106.8, name: 'Jakarta' }
  }
});
```

### Poll Result

```js
await sock.sendMessage(jid, {
  pollResultMessage: {
    name: 'Favorite Language?',
    pollVotes: [
      { optionName: 'JavaScript', optionVoteCount: 42 },
      { optionName: 'Python', optionVoteCount: 38 },
      { optionName: 'Go', optionVoteCount: 15 }
    ]
  }
});
```

### Product Message

```js
const { imageMessage } = await prepareWAMessageMedia(
  { image: { url: 'https://example.com/product.jpg' } },
  { upload: sock.waUploadToServer }
);

await sock.sendMessage(jid, {
  productMessage: {
    title: 'Product Name',
    description: 'Product description',
    thumbnail: { url: 'https://example.com/product.jpg' },
    productId: 'P001',
    retailerId: 'YELIB',
    url: 'https://example.com/product',
    body: 'Latest product!',
    footer: 'NEO store',
    buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Buy Now', id: '.buy' }) }],
    priceAmount1000: 50000000,
    currencyCode: 'IDR'
  }
});
```

### Payment Request

```js
await sock.sendMessage(jid, {
  requestPaymentMessage: {
    expiryTimestamp: Math.floor(Date.now() / 1000) + 86400,
    amount1000: 50000,
    currencyCodeIso4217: 'IDR',
    requestFrom: '628xxx@s.whatsapp.net',
    noteMessage: {
      extendedTextMessage: { text: 'Payment for order #123' }
    },
    background: { id: 'DEFAULT', placeholderArgb: 0xfff0f0f0 }
  }
});
```

Short names work too: `{ amount, currency, from, expiry, note }`.

### Payment Invitation

Invites a contact to set up WhatsApp payments.

```js
await sock.sendMessage(jid, {
  paymentInvite: {
    service: 'UPI',        // UPI | PIX | FBPAY | NOVI (default UPI)
    expiry: 86400,         // seconds from now, or expiryTimestamp (unix seconds)
    inviteType: 'DEFAULT', // DEFAULT | MAPPER
    referralId: 'NEO-01'   // optional
  }
});
```

### Invoice

A note and a token, with an optional image or PDF that is uploaded before sending.

```js
await sock.sendMessage(jid, {
  invoice: {
    note: 'Order #123',
    token: 'INV-123',
    attachment: fs.readFileSync('./invoice.pdf'), // Buffer, stream or { url }
    attachmentType: 'pdf'                         // image | pdf (inferred from mimetype)
  }
});
```

Read received payment messages with `parsePaymentMessage(msg.message)`, and download an invoice attachment with `getInvoiceAttachment(invoiceMessage)` and `downloadContentFromMessage`.

> **Compatibility.** WhatsApp renders payment invitations and invoices only on accounts where its payments service is active: UPI in India and PIX in Brazil. Other clients receive them and show an unsupported-message placeholder. `getPaymentSupport('UPI')` returns the known regions and status of each service. Test on the target accounts before production use.

### Flow Reply Helpers

One reader for every interactive reply: classic buttons, list rows, template buttons, native flow buttons (`quick_reply`, `single_select`, CTA) and WhatsApp Flow submissions.

```js
import { parseFlowReply, createFlowReplyRouter } from 'baileys-neo'

const reply = parseFlowReply(msg)
// { kind: 'native_flow', name: 'quick_reply', id: '.menu', text: 'Menu', params: { id: '.menu' }, quoted: { id: '3EB0...' } }
// Flow submissions add: flow: { token: 'signup', fields: { name: 'Nabil', plan: 'pro' } }

const router = createFlowReplyRouter()
  .on('.menu', reply => sendMenu(reply))         // exact id
  .on(/^buy:/, reply => buy(reply.id))           // pattern
  .onFlow('signup', reply => save(reply.flow.fields))
  .onKind('list', reply => pick(reply.id))
  .otherwise(reply => console.log('unhandled', reply))

sock.ev.on('messages.upsert', ({ messages }) => messages.forEach(m => router.handle(m)))
```

`isFlowReply(msg)` and `getFlowReplyId(msg)` are shortcuts. `buildFlowReply(spec)` and `sendMessage(jid, { flowReply: spec })` produce any reply kind, for tests, simulators and bot-to-bot flows:

```js
await sock.sendMessage(jid, { flowReply: { kind: 'list', id: 'row-2', text: 'Option 2' } }, { quoted });
```

### Sticker Pack

```js
import { makeStickerPack } from 'baileys-neo'

await sock.sendMessage(jid, makeStickerPack({
  name: 'NEO Pack',
  publisher: 'NABIL',
  stickers: [
    fs.readFileSync('./1.webp'),
    { sticker: { url: './2.png' }, emojis: ['🔥'] }
  ],
  cover: fs.readFileSync('./cover.png') // first sticker when omitted
}))
```

Up to 60 stickers, 1 MB each. WebP is sent as is (animated WebP detected); other images are converted with sharp or @napi-rs/image. Works in chats and channels.

### Group Status Message

```js
await sock.sendMessage(jid, {
  groupStatusMessage: {
    image: { url: './photo.jpg' },
    caption: 'Group status update!'
  }
});
```

### Interactive Buttons (via interactiveButtons)

```js
await sock.sendMessage(jid, {
  interactiveButtons: [{
    name: 'quick_reply',
    buttonParamsJson: { display_text: 'Yes', id: '.yes' }
  }],
  text: 'Do you agree?',
  footer: 'Baileys-Neo',
  title: 'Confirmation'
});
```

### Ads Message (Click-to-WhatsApp)

Send messages with ads via `ExternalAdReplyInfo` using `contextInfo.externalAdReply`. This is a WhatsApp Business API feature.

**Usage:**

```js
import { createExternalAdReply } from 'baileys-neo';

await sock.sendMessage(jid, {
  text: 'Check out our latest promo!',
  contextInfo: {
    externalAdReply: createExternalAdReply({
      title: '50% Discount',
      body: 'Today only!',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      mediaUrl: 'https://example.com/video.mp4',
      sourceUrl: 'https://example.com',
      showAdAttribution: true,
      renderLargerThumbnail: true,
    })
  }
});
```

Or manually:

```js
await sock.sendMessage(jid, {
  text: 'Special offer!',
  contextInfo: {
    externalAdReply: {
      title: 'Special Promo',
      body: 'Get discount now',
      mediaType: 1, // IMAGE
      thumbnailUrl: 'https://...',
      mediaUrl: 'https://...',
      sourceUrl: 'https://...',
      showAdAttribution: true,
    }
  }
});
```

**With interactive message (Native Flow):**

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    header: { title: 'Promo', hasMediaAttachment: false },
    body: { text: 'Click the button below' },
    nativeFlowMessage: {
      buttons: [{ name: 'quick_reply', buttonParamsJson: { display_text: 'View', id: '.view' } }]
    }
  },
  contextInfo: {
    externalAdReply: createExternalAdReply({
      title: 'Special Promo',
      body: 'Click for details',
      sourceUrl: 'https://example.com',
      mediaUrl: 'https://example.com/img.jpg',
      showAdAttribution: true,
    })
  }
});
```

**Platform Compatibility:**

| Platform | Send | Receive |
|----------|------|---------|
| WhatsApp Business API (Cloud API / BSP) | Full support | Yes |
| WhatsApp Business app (Android/iOS) | Yes | Yes |
| WhatsApp Web (via Baileys) | May be limited (depends on account type) | Yes (view) |
| WhatsApp consumer (regular) | No | Yes (view only) |

> **Note:** `ExternalAdReplyInfo` is a Meta Click-to-WhatsApp feature for businesses.
> - Requires a WhatsApp Business or Business API account to send
> - Consumer WhatsApp can view ads but cannot send them
> - `ctwaClid`, `sourceType`, `sourceId`, `sourceApp` are used for campaign tracking
> - Use `showAdAttribution: true` to show the "Sponsored" label
> - Field `adType`: `0` = CTWA (Click-to-WhatsApp), `1` = CAWC (Click-to-Website)

---

## In-Memory Store

`makeInMemoryStore` keeps chats, contacts, messages, groups, presences and labels in memory from the socket's events. It is optional: Baileys-Neo never creates one for you.

```js
import makeWASocket, { makeInMemoryStore } from 'baileys-neo'

const store = makeInMemoryStore({
    maxMessagesPerChat: 200, // oldest messages dropped past this (default: no limit)
    storeHistory: false      // skip messages from history sync (default: true)
})
store.readFromFile('./store.json')
setInterval(() => store.writeToFile('./store.json'), 60_000)

const sock = makeWASocket({
    auth: state,
    getMessage: store.getMessage,                                   // retries and poll votes
    cachedGroupMetadata: async (jid) => store.groupMetadata[jid]
})
store.bind(sock.ev)

const last20 = await store.loadMessages(jid, 20)
const older = await store.loadMessages(jid, 20, { before: last20[0].key })
const msg = await store.loadMessage(jid, id)
const meta = await store.fetchGroupMetadata(groupJid, sock)
console.log(store.stats()) // { chats, contacts, groups, messages }
```

| Member | What it holds or does |
| --- | --- |
| `chats` | Sorted chats (pinned, unarchived, newest first): `all()`, `get(id)`, `filter()`, `paginated()` |
| `contacts`, `groupMetadata`, `presences` | Plain objects by JID |
| `messages[jid]` | Messages of a chat, oldest first: `array`, `get(id)` |
| `labels`, `getChatLabels(jid)`, `getMessageLabels(id)` | Business labels |
| `loadMessages`, `loadMessage`, `mostRecentMessage`, `getMessage` | Read messages |
| `fetchImageUrl`, `fetchGroupMetadata`, `fetchMessageReceipts` | Cached lookups |
| `toJSON`/`fromJSON`, `writeToFile`/`readFromFile` | Save and restore (written atomically, media keys kept) |
| `stats()` | Counts, to watch memory |

Memory grows with every stored message. On busy bots set `maxMessagesPerChat` and `storeHistory: false`, or store only what you need yourself.

---

## Message Options

Add these to any `sendMessage` content. They can be combined (e.g. `spoiler` + `groupStatus`).

| Option | Effect |
| --- | --- |
| `spoiler: true` | Content is hidden behind a spoiler until tapped |
| `groupStatus: true` | Posts the message as a group status (send it to the group JID) |
| `isLottie: true` | Sends a sticker as a Lottie (animated vector) sticker |
| `viewOnceV2: true` / `viewOnceV2Extension: true` | View once through the V2 wrappers (image, video, audio) |
| `interactiveAsTemplate: true` | Sends an interactive message as a template message (`templateId` optional). WhatsApp only displays template messages sent through the Business API; in the live check (Android, 2026-12-08) it showed an "unsupported message" placeholder. Prefer plain native flow buttons |
| `ai: true` | Shows the AI icon on the message. Private chats only, opt-in |
| `secureMetaServiceLabel: true` | Adds the business node behind WhatsApp's secure service label |
| `ephemeral: true` | Wraps the message in `ephemeralMessage` |

```js
await sock.sendMessage(jid, { text: 'The ending is...', spoiler: true })
await sock.sendMessage(groupJid, { image: { url: './poster.jpg' }, caption: 'Tonight 9 PM', groupStatus: true })
await sock.sendMessage(jid, { image: { url: './secret.jpg' }, viewOnceV2: true })
await sock.sendMessage(jid, { sticker: { url: './sticker.webp' }, isLottie: true })
await sock.sendMessage(jid, { text: 'Answer from NEO AI', ai: true })
await sock.sendMessage(jid, {
    text: 'Pick one',
    interactiveButtons: [{ text: 'Menu', id: '.menu', icon: 'document' }],
    interactiveAsTemplate: true
})
```

Invalid combinations (two view once modes, `isLottie` on a photo, `ai` in a group, flags on an edit) throw a clear error instead of sending a broken message.

**Content names from other forks.** Code written for other Baileys forks keeps working: `{ keep, type }`, `{ paymentInviteServiceType }`, `{ image | document, invoiceNote }`, `{ text, requestPaymentFrom }` and `flowReply` with `paramsJson` are translated to the Baileys-Neo shape. See [COMPATIBILITY.md](COMPATIBILITY.md#parity-with-other-forks).

**Linked Identity**

`resolveIdentity` is the unified user resolver. It accepts an international phone number, PN/LID JID, contact object, WhatsApp message, explicit mention, quoted sender, or message author.

```js
const identity = await sock.resolveIdentity(message)       // message author
const mentioned = await sock.resolveIdentity('@target', message)
const quoted = await sock.resolveIdentity(commandMessage) // quoted sender when present

console.log(identity.id)          // primary PN or LID JID
console.log(identity.phoneNumber) // mapped international PN JID, when known
console.log(identity.lid)          // LID JID, when known
console.log(identity.username)    // WhatsApp username, only when attached to target metadata
console.log(identity.name)        // contact name or matching message pushName
console.log(identity.mention)     // @phoneNumber, when a PN is known
console.log(identity.mentionJid)  // JID for sendMessage({ mentions: [...] })

await sock.sendMessage(groupJid, {
  text: 'Hello',
  mentions: identity.mentionJid ? [identity.mentionJid] : []
})
```

The result also contains `jid`, `notify`, `verifiedName`, `imgUrl`, `status`, `isContact`, `source`, and `resolved`. Missing values remain `undefined`. `findUserId(input, context)` remains backward compatible and returns only `{ phoneNumber, lid }`.

Resolution uses WhatsApp-provided identifiers, message/contact metadata, alternate JIDs, group metadata, history sync, and the persistent bidirectional LID/PN mapping store. The mapping store provides a three-day LRU cache, batched lookups, in-flight request coalescing, device-ID preservation, Hosted PN/LID support, and PN-to-LID USync lookup. For usernames, `resolveIdentity('@handle')` uses the USync contact protocol when no explicit message mention identifies the target. `findUserByUsername(username, pin?)` performs a direct lookup, and `fetchContactUsernames(...jids)` retrieves usernames for known JIDs in one request. A LID is opaque: its digits are not a phone number, and WhatsApp does not expose a general reverse lookup for an unknown LID. Unavailable fields remain undefined instead of being guessed.

### Button Icons

`interactiveButtons` accepts raw native flow buttons or a shorthand, each with an optional `icon`:

```js
await sock.sendMessage(jid, {
    text: 'NEO BOT',
    footer: 'by NABIL',
    interactiveButtons: [
        { text: 'Menu', id: '.menu', icon: 'document' },          // quick reply
        { text: 'Website', url: 'https://example.com', icon: 'promotion' },
        { text: 'Copy code', copy: 'NEO-2026' },
        { text: 'Call', call: '+212600000000' },
        { text: 'Commands', sections: [{ title: 'Main', rows: [{ title: 'Ping', id: '.ping' }] }], icon: 'review' },
        { name: 'quick_reply', buttonParamsJson: { display_text: 'Raw', id: '.raw' } } // raw still works
    ]
})
```

Icons are sent upper-case. The `Button` builder takes the same field: `.addReply('Menu', '.menu', { icon: 'document' })`.

---

## Status WhatsApp

Send status updates with mentions:

```js
await sock.messageBuilders.sendStatusWhatsApp(
  { text: 'Hello Status!', backgroundColor: '#FF5733', font: 1 },
  ['628xxx@s.whatsapp.net']
);
```

With media:
```js
await sock.messageBuilders.sendStatusWhatsApp(
  { image: { url: './photo.jpg' }, caption: 'My story' },
  ['628xxx@s.whatsapp.net', '1234567890@g.us']
);
```

Shortcuts: `sock.sendStatusMentions(content, jids, { delayMs })`, or pass an array of chats to `sendMessage`:

```js
await sock.sendMessage(['212600000000@s.whatsapp.net', '123456789@lid', '1203630@g.us'], { text: 'New update!' }, { delayMs: 1500 })
```

Users can be phone-number or LID JIDs; groups get a group mention. Group members come from `cachedGroupMetadata` when it is set.

---

## Message Builders (Chainable API)

> Deprecated: build these messages with [`Rich`](#rich) (`Rich.buttons`, `Rich.list`, `Rich.carousel`, `Rich.ai`) and send them with `sendMessage`. The builders keep working in 3.x, warn once (`NEO_DEP_BUILDERS`) and are removed in v4; see [Migrating to Rich](docs/MIGRATING-TO-RICH.md).

Class-based builder system for interactive messages (Button, ButtonV2, Carousel) and AI Rich Response (AIRich). Available as top-level exports.

```js
import { Button, ButtonV2, Carousel, AIRich, BUILDER_VERSION } from 'baileys-neo';
```

### Button (Native Flow)

```js
await new Button(sock)
  .setTitle('Welcome')
  .setSubtitle('Choose an option')
  .setBody('Pick one below')
  .setFooter('Baileys-Neo')
  .setImage('https://example.com/banner.jpg')
  .addReply('Menu', '.menu')
  .addUrl('Website', 'https://example.com')
  .addCopy('Copy Code', 'YELIB2026')
  .send(m.chat);
```

List/select menu:

```js
await new Button(sock)
  .setBody('Bot Menu')
  .setFooter('Baileys-Neo')
  .addSelection('Menu')
  .makeSection('Games')
  .makeRow('', 'Quiz', 'Trivia game', '.quiz')
  .makeRow('', 'Guess', 'Word guess', '.guess')
  .makeSection('Tools')
  .makeRow('', 'Sticker', 'Make sticker', '.sticker')
  .makeRow('', 'TTS', 'Text to speech', '.tts')
  .send(m.chat);
```

### ButtonV2 (Classic Buttons)

```js
await new ButtonV2(sock)
  .setBody('Do you agree?')
  .setFooter('Baileys-Neo')
  .setTitle('Confirmation')
  .setSubtitle('Tap one')
  .setThumbnail('https://example.com/banner.jpg')
  .addButton('Yes', '.yes')
  .addButton('No', '.no')
  .send(m.chat);
```

### Carousel

```js
await new Carousel(sock)
  .setBody('Our Products')
  .setFooter('Baileys-Neo')
  .addCard([
    {
      body: { text: 'Product A - Rp50,000' },
      footer: { text: '10% off' },
      header: { title: 'Product A', hasMediaAttachment: true, imageMessage: { url: 'https://example.com/a.jpg' } },
      nativeFlowMessage: {
        buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Buy', id: '.buy_a' }) }]
      }
    },
    {
      body: { text: 'Product B - Rp75,000' },
      footer: { text: '15% off' },
      header: { title: 'Product B', hasMediaAttachment: true, imageMessage: { url: 'https://example.com/b.jpg' } },
      nativeFlowMessage: {
        buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Buy', id: '.buy_b' }) }]
      }
    }
  ])
  .send(m.chat);
```

### AIRich (AI Rich Response)

Chainable builder that produces a `botForwardedMessage` styled like Meta AI replies. Sections are layouts of GenAI primitives encoded into `unifiedResponse.data` (base64 JSON).

#### Helpers

```js
new AIRich(sock)
  .addText('Hello [link](https://example.com)')   // markdown links, citations, latex
  .addCode('console.log("hi")', 'javascript')
  .addTable([['Name', 'Value'], ['A', '1'], ['B', '2']])
  .addImage('https://example.com/x.png')
  .addVideo('https://example.com/x.mp4|12')        // url|duration
  .addReels([{ username: 'foo', thumbnail: '...', url: '...' }])
  .addPost({ title: 'Post', thumbnail: '...', url: '...' })
  .addSuggest(['Follow up A', 'Follow up B'])
  .addTip('Helpful hint')
  .addSource([{ url: '...', title: '...' }])
  .setFooter('Powered by Baileys-Neo')
  .send(m.chat);
```

#### Low-level layout (AIRich.newLayout)

`AIRich.newLayout(name, data)` builds a `GenAI{name}LayoutViewModel`. Use `Single` for one primitive (object), `HScroll` / `ActionRow` for an array of primitives.

**Animate video primitive (GenAIImaginePrimitive, ANIMATE):**

```js
await new AIRich(conn)
  .addSection(AIRich.newLayout('Single', {
    media: {
      url: 'https://mmg.whatsapp.net/v/t62.7161-24/....enc?ccb=11-4&...&mms3=true',
      mime_type: 'video/mp4',
      width: 464,
      height: 832,
      file_length: 3841724,
      duration: 12
    },
    imagine_type: 'ANIMATE',
    status: { status: 'READY' },
    thumbnail: {
      raw_media: Buffer.from(await m.quoted.download()).toString('base64') // wajib base64, max 4kb
    },
    __typename: 'GenAIImaginePrimitive'
  }))
  .send(m.chat);
```

**Image primitive (GenAIImaginePrimitive, IMAGE):**

```js
await new AIRich(conn)
  .addSection(AIRich.newLayout('Single', {
    media: {
      url: 'https://example.com/image.png',
      mime_type: 'image/png'
    },
    imagine_type: 'IMAGE',
    status: { status: 'READY' },
    __typename: 'GenAIImaginePrimitive'
  }))
  .send(m.chat);
```

**Product carousel (GenAIProductItemCardPrimitive in ActionRow grid):**

```js
await new AIRich(conn)
  .addSection(Array(3).fill(
    AIRich.newLayout('ActionRow', Array(3).fill({
      title: 'Fiora Sylvie',
      brand: 'Nixel',
      price: 'Rp 1.000',
      sale_price: 'Rp 0',
      product_url: 'https://wa.me/6285188349341',
      image: { url: 'https://cdn.example.com/fiora.jpg' },
      additional_images: [],
      __typename: 'GenAIProductItemCardPrimitive'
    }))
  ))
  .send(m.chat);
```

### AIRich Static Helpers

| Helper | Description |
| ------ | ----------- |
| `AIRich.newLayout(name, data)` | Build a `GenAI{name}LayoutViewModel` (Single / HScroll / ActionRow) |
| `AIRich.tokenizer(code, lang)` | Tokenize code for `unified_codeBlock` / `codeBlock` |
| `AIRich.toTableMetadata(arr)` | Convert a nested string array into table metadata (`title`, `rows`, `unified_rows`) |

### GenAI Primitive Reference

| `__typename` | Layout | Notes |
| ------------ | ------ | ----- |
| `GenAIMarkdownTextUXPrimitive` | Single | Markdown text with inline entities |
| `GenAICodeUXPrimitive` | Single | Code block with `language` + `code_blocks` |
| `GenATableUXPrimitive` | Single | Table rendered from `rows` |
| `GenAIImaginePrimitive` | Single | Image (`IMAGE`) or animated video (`ANIMATE`) |
| `GenAIProductItemCardPrimitive` | Single / HScroll / ActionRow | Product card with image, price, sale_price |
| `GenAIReelPrimitive` | HScroll | Reels-style horizontal scroll |
| `GenAIPostPrimitive` | HScroll | Social-media style post card |
| `GenAIFollowUpSuggestionPillPrimitive` | ActionRow | Suggested reply pills |
| `GenAIMetadataTextPrimitive` | Single | Small metadata text (footer/tip) |
| `GenAISearchResultPrimitive` | Single | Search result with sources + favicon |
| `GenAIInlineLinkItem` | inline_entities | Markdown link entity |
| `GenAISearchCitationItem` | inline_entities | Citation reference entity |
| `GenAILatexItem` | inline_entities | LaTeX expression entity |

### Chainable Setters

| Method | Description |
| ------ | ----------- |
| `.setTitle(s)` | Bot disclaimer text |
| `.setBody(s)` | Body text |
| `.setFooter(s)` | Appended as a `GenAIMetadataTextPrimitive` section |
| `.setContextInfo(obj)` | Custom contextInfo |
| `.addPayload(obj)` | Extra fields merged at root level |
| `.addSubmessage(obj)` | Append a raw submessage |
| `.addSection(layout)` | Append a layout produced by `newLayout` |
| `.send(jid, opts)` | Build + relay message. Accepts `{ forwarded, includesUnifiedResponse, includesSubmessages, quoted }` |

---

## AI Rich Response Messages

Send messages styled like Meta AI -- tables, code blocks, rich text, and links. With Rich: `sock.sendMessage(jid, Rich.ai.table(title, headers, rows), { quoted })`; the `send*` helpers below send the same responses.

### Table V1

```js
await sock.sendTable(
  jid,
  'Language Comparison',
  ['Feature', 'Java', 'JavaScript'],
  [
    ['Type', 'Compiled', 'Interpreted'],
    ['Typing', 'Static', 'Dynamic'],
    ['Main Use', 'Enterprise', 'Web/Full-stack']
  ],
  quoted,
  { headerText: 'Comparison:', footer: 'Reference' }
);
```

### Table V2 (Unified Response)

```js
await sock.sendTableV2(
  jid,
  [
    'Language Comparison',
    'Feature | Java | JavaScript',
    'Type | Compiled | Interpreted;;Typing | Static | Dynamic'
  ],
  quoted,
  { headerText: 'Comparison:', text: 'See below:', footer: 'Reference' }
);
```

### List

```js
await sock.sendList(
  jid,
  'Bot Info',
  [
    ['Name', 'Baileys-Neo'],
    ['Project', 'baileys-neo'],
    ['Project release', '3.7.1'],
    ['Compatibility reference', '@whiskeysockets/baileys 7.1.1']
  ],
  quoted,
  { footer: 'Baileys-Neo' }
);
```

### Code Block V1

```js
await sock.sendCodeBlock(
  jid,
  `function hello(name) {
  return "Hello " + name
}
hello("World")`,
  quoted,
  { language: 'javascript', title: 'Example Code', footer: 'Baileys-Neo' }
);
```

### Code Block V2 (Unified Response)

Supports syntax highlighting for JavaScript, TypeScript, Python, Go, Lua, Bash.

```js
await sock.sendCodeBlockV2(
  jid,
  `package main
import "fmt"
func main() {
    fmt.Println("Hello, World!")
}`,
  quoted,
  { language: 'go', title: 'Go Example', text: 'A simple Go program:', footer: 'Baileys-Neo' }
);
```

### Code Highlight Types

| Code | Name | Description |
| ---- | ---- | ----------- |
| 0 | DEFAULT | Normal text, whitespace, operators |
| 1 | KEYWORD | Language keywords (`const`, `func`, `if`, etc.) |
| 2 | METHOD | Function/method calls (identifier followed by `(`) |
| 3 | STRING | String literals (`"..."`, `'...'`, `` `...` ``) |
| 4 | NUMBER | Numeric values (int, float, hex, binary, octal) |
| 5 | COMMENT | Comments (`//`, `/* */`, `#`) |

### Link Message

```js
await sock.sendLink(
  jid,
  'Results:\nLink 1: {{IE_0}}click here{{/IE_0}}\nLink 2: {{IE_1}}click here{{/IE_1}}',
  ['https://example.com/1', 'https://example.com/2'],
  quoted,
  {
    headerText: 'Search Results',
    footer: 'Baileys-Neo',
    citations: [
      { sourceTitle: 'Source 1', citationNumber: 1 },
      { sourceTitle: 'Source 2', citationNumber: 2 }
    ]
  }
);
```

### SubMessage Types Reference

| messageType | Name | Payload Field | Description |
| ----------- | ---- | ------------- | ----------- |
| 0 | UNKNOWN | -- | Unknown/empty submessage |
| 1 | GRID_IMAGE | `gridImageMetadata` | Grid layout of images |
| 2 | TEXT | `messageText` | Plain text content |
| 3 | INLINE_IMAGE | `imageMetadata` | Inline image with URL and alignment |
| 4 | TABLE | `tableMetadata` | Table with rows and headings |
| 5 | CODE | `codeMetadata` | Code block with syntax highlighting |
| 6 | DYNAMIC | `dynamicMetadata` | Dynamic/loading content |
| 7 | MAP | `mapMetadata` | Map with annotations |
| 8 | LATEX | `latexMetadata` | LaTeX math expressions |
| 9 | CONTENT_ITEMS | `contentItemsMetadata` | Content items/cards |

### Rich Message (Custom Submessages)

```js
await sock.sendRichMessage(
  jid,
  [
    { messageType: 2, messageText: 'Header text' },
    {
      messageType: 4,
      tableMetadata: {
        title: 'Stats',
        rows: [
          { items: ['Metric', 'Value'], isHeading: true },
          { items: ['Users', '1000'] },
          { items: ['Uptime', '99.9%'] }
        ]
      }
    },
    {
      messageType: 5,
      codeMetadata: {
        codeLanguage: 'javascript',
        codeBlocks: [
          { highlightType: 1, codeContent: 'const ' },
          { highlightType: 0, codeContent: 'msg = ' },
          { highlightType: 3, codeContent: '"hello"' },
          { highlightType: 0, codeContent: ';' }
        ]
      }
    },
    { messageType: 2, messageText: 'Footer text' }
  ],
  quoted
);
```

### Capture & Resend Unified Response

```js
const captured = sock.captureUnifiedResponse(msg);
if (captured) {
  await sock.sendUnifiedResponse(jid, quoted, captured);
}
```

---

## Newsletter API

**Channel media:** send images, videos, audio and voice notes to a `@newsletter` JID with `sock.sendMessage` as usual. Baileys-Neo asks WhatsApp to build the thumbnail (and transcode videos) like WA Web, and fills duration, waveform and background for audio.

```js
await sock.sendMessage('1234567890@newsletter', { video: { url: './clip.mp4' }, caption: 'New drop' })
await sock.sendMessage('1234567890@newsletter', { audio: { url: './note.ogg' }, ptt: true, mimetype: 'audio/ogg; codecs=opus' })
```

Full newsletter management via MEX GraphQL queries and direct protocol nodes. All methods are available on the socket object; parameters, return values and errors are in the [Channels reference](docs/api/channels.md).

### Management

**Create Newsletter:**
```js
const result = await sock.newsletterCreate('My Channel', 'Channel description');
// { id, name, creation_time, description, invite, subscribers, verification, picture, mute_state }
```

**Get Metadata:**
```js
// By invite code
const meta = await sock.newsletterMetadata('invite', 'abc123');
// By newsletter ID
const meta = await sock.newsletterMetadata('jid', '1234567890@newsletter');
```

**Get Subscribers Count:**
```js
const { subscribers } = await sock.newsletterSubscribers('1234567890@newsletter');
```

**Delete Newsletter:**
```js
await sock.newsletterDelete('1234567890@newsletter');
```

### Follow / Unfollow / Mute

```js
await sock.newsletterFollow('1234567890@newsletter');
await sock.newsletterUnfollow('1234567890@newsletter');
await sock.newsletterMute('1234567890@newsletter');
await sock.newsletterUnmute('1234567890@newsletter');
```

### Settings

```js
await sock.newsletterUpdateName('1234567890@newsletter', 'New Name');
await sock.newsletterUpdateDescription('1234567890@newsletter', 'New description');
await sock.newsletterUpdatePicture('1234567890@newsletter', { url: './photo.jpg' });
await sock.newsletterRemovePicture('1234567890@newsletter');
```

### Messaging

**Send Message:**
```js
await sock.sendMessage('1234567890@newsletter', { text: 'Hello subscribers!' });
```

**React to Message:**
```js
await sock.newsletterReactMessage('1234567890@newsletter', serverId, '\u2764\uFE0F');
await sock.newsletterReactMessage('1234567890@newsletter', serverId, null); // remove reaction
```

**Fetch Messages:**
```js
const messages = await sock.newsletterFetchMessages('1234567890@newsletter', 10);
const older = await sock.newsletterFetchMessages('1234567890@newsletter', 10, sinceTimestamp);
const after = await sock.newsletterFetchMessages('1234567890@newsletter', 10, undefined, afterServerId);
```

**Subscribe to Live Updates:**
```js
const result = await sock.subscribeNewsletterUpdates('1234567890@newsletter');
// { duration } or null
```

### Admin

```js
const count = await sock.newsletterAdminCount('1234567890@newsletter');
await sock.newsletterChangeOwner('1234567890@newsletter', '628xxx@s.whatsapp.net');
await sock.newsletterDemote('1234567890@newsletter', '628xxx@s.whatsapp.net');
```

### Events

| Event | Payload | Description |
|-------|---------|-------------|
| `newsletter.reaction` | `{ id, server_id, reaction: { code, count } }` | Newsletter message reaction |
| `newsletter.view` | `{ id, server_id, count }` | Newsletter view count |
| `newsletter-settings.update` | `{ id, update: { name?, description? } }` | Newsletter settings changed |
| `newsletter-participants.update` | `{ id, author, user, action, new_role }` | Admin promote/demote |

---

## Community API

### Create Community

```js
const community = await sock.communityCreate('My Community', { description: '...' });
```

### Create Sub-group in Community

```js
const group = await sock.communityCreateGroup(communityId, 'Sub Group');
```

### Link / Unlink Sub-group

```js
await sock.communityLinkSubGroup(communityId, subgroupJid);
await sock.communityUnlinkSubGroup(communityId, subgroupJid);
```

### Leave Community

```js
await sock.communityLeave(communityId);
```

### Membership Approval

```js
await sock.communityAcceptRequest(communityId, requesterJid);
await sock.communityRejectRequest(communityId, requesterJid);
```

### Invite Codes

```js
const code = await sock.communityInviteCode(communityId);
await sock.communityRevokeInviteCode(communityId);
```

---

---

## Architecture

The socket is built in layers, each extending the previous one:

```
makeSocket                    WebSocket, Noise protocol, pre-keys, connection lifecycle
└─ makeChatsSocket            app state sync, chat modifications, profile, identity
   └─ makeGroupsSocket        groups and participants
      └─ makeNewsletterSocket   channels
         └─ makeMessagesSocket    sending, relay, sendPreparedMessage
            └─ makeMessagesRecvSocket   receiving, decryption, retries
               └─ makeBusinessSocket      catalog and business profile
                  └─ makeCommunitiesSocket   communities
                     └─ makeAIGroupsSocket      AI groups
                        └─ makeInteropSocket      interop
                           └─ makeUsernameSocket     usernames
                              └─ makeIOSCompatSocket    iOS interactive fallback
                                 └─ makeGroupStatusSocket   group and channel status
                                    └─ makeReportSocket        spam reporting
                                       └─ makeChatThemeSocket     chat themes and wallpapers
                                          └─ makeWASocket            public entry point, plugin host
```

Repository layout:

| Path | Contents |
| --- | --- |
| `src/Socket` | The socket layers above |
| `src/Rich` | `Rich`, the validated builder for every message type |
| `src/Rift` | `Rift`, the error catalog, class, formatting and redaction |
| `src/Signal`, `src/WABinary`, `src/WAM`, `src/WAUSync` | Signal sessions, the binary protocol, metrics and USync queries |
| `src/Utils` | Messages, media, auth states, crypto helpers and the core modules |
| `src/Builders` | Chainable `Button`, `ButtonV2`, `Carousel` and `AIRich` builders (deprecated in favour of `Rich`) |
| `src/Store` | Optional in-memory store |
| `src/Types` | Type definitions |
| `WAProto` | Compatibility re-export of the protocol buffers; the library itself imports `protococktail` directly |
| `vendor` | Bundled runtime distributions, transitive runtime files, licenses and WASM binaries |
| `test` | Test suites and the TypeScript consumer check |

Every `.js` module has a matching `.d.ts`, and every runtime export is typed.

### Entry points

The package `exports` map defines what can be imported:

| Import | Use |
| --- | --- |
| `baileys-neo` | The public API: `makeWASocket`, utilities, types, builders, store |
| `baileys-neo/WAProto` | The protocol buffers (`proto`), for code written against upstream Baileys |
| `baileys-neo/src/...` | Individual modules, kept for existing deep imports; prefer the main entry |
| `baileys-neo/package.json` | Package metadata |

### Errors

Every error Baileys-Neo throws is a **Rift**, one error system for the whole library. Each carries a stable `code` from one catalog, its `statusCode` and `category`, retry advice (`retryable`, `retryAfter`, `hint`), the `jid` and `sessionId` it happened to, the `disconnectReason` when WhatsApp ended the connection, and its `data` and `cause`. In a terminal it prints as a colored block; in logs it is plain JSON. The full catalog is in [Errors](docs/api/errors.md).

```js
import makeWASocket, { Rift } from 'baileys-neo'

const sock = makeWASocket({ auth: state, sessionId: 'bot-1' })

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection !== 'close') return
    const error = lastDisconnect.error
    console.error(error)
    // ✖ Rift LOGGED_OUT · 401 · auth
    //   Stream Errored (conflict)
    //   jid      212600000000@s.whatsapp.net
    //   session  bot-1
    //   reason   loggedOut
    //   retry    no · delete the auth state and pair again
    if (error.retryable) setTimeout(start, error.retryAfter ?? 1000)
})

try {
    await sock.sendMessage(jid, Rich.poll('Lunch?', []))
} catch (error) {
    if (error.is('INVALID_ARGUMENT')) console.log(error.operation, error.field)   // 'poll' 'options'
}

throw new Rift('MY_APP_QUOTA', 'daily quota reached', { statusCode: 429, retryable: true })
```

| Category | Codes |
| --- | --- |
| connection | `CONNECTION_CLOSED`, `CONNECTION_LOST`, `CONNECTION_FAILED`, `CONNECTION_REPLACED`, `RESTART_REQUIRED`, `SERVICE_UNAVAILABLE`, `HANDSHAKE_FAILED`, `NOT_AUTHENTICATED`, `SOCKET_DESTROYED` |
| auth | `LOGGED_OUT`, `SESSION_CLOSED`, `FORBIDDEN`, `MULTIDEVICE_MISMATCH`, `QR_EXPIRED`, `ALREADY_PAIRED`, `PAIRING_FAILED` |
| session | `BAD_SESSION`, `AUTH_STATE_CORRUPT`, `AUTH_STATE_CONFLICT`, `DECRYPTION_FAILED`, `ENCRYPTION_FAILED`, `SIGNAL_SESSION_MISSING`, `SIGNAL_INVALID_MESSAGE`, `APP_STATE_KEY_MISSING`, `APP_STATE_MISMATCH`, `APP_STATE_SYNC_FAILED` |
| protocol | `BINARY_DECODE_FAILED`, `INVALID_STANZA`, `UNEXPECTED_RESPONSE` |
| server | `SERVER_ERROR` and its family: `SERVER_BAD_REQUEST`, `NOT_AUTHORIZED`, `NOT_ALLOWED`, `ITEM_NOT_FOUND`, `NOT_ACCEPTABLE`, `SERVER_CONFLICT`, `SERVER_UNAVAILABLE` |
| message | `MESSAGE_REJECTED`, `ACK_TIMEOUT` |
| media | `MEDIA_UPLOAD_FAILED`, `MEDIA_UPLOAD_TIMEOUT`, `MEDIA_DOWNLOAD_FAILED`, `MEDIA_INTEGRITY_FAILED`, `MEDIA_URL_REJECTED`, `VIEW_ONCE_UNRECOVERABLE`, `MEDIA_REUPLOAD_FAILED`, `MEDIA_TOO_LARGE`, `MEDIA_PROCESSING_FAILED`, `LINK_PREVIEW_BLOCKED`, `LINK_PREVIEW_FAILED` |
| validation | `INVALID_ARGUMENT`, `INVALID_JID` |
| plugin | `PLUGIN_CONFLICT`, `PLUGIN_NOT_READY`, `PLUGIN_PERMISSION_DENIED`, `PLUGIN_DEPENDENCY_FAILED`, `PLUGIN_TIMEOUT` |
| dependency | `DEPENDENCY_MISSING`, `NOT_SUPPORTED`, `UPGRADE_REQUIRED` |
| operation | `TIMED_OUT`, `CANCELLED`, `CONFLICT`, `NOT_FOUND`, `NOT_CONFIGURED`, `HTTP_ERROR`, `SCHEDULER_QUEUE_FULL`, `RATE_LIMITED` |
| internal | `INTERNAL`, `UNKNOWN` |

An error the WhatsApp server returns gets its precise code (`ITEM_NOT_FOUND`, `NOT_ALLOWED` ...), all `is('SERVER_ERROR')`, with `data.serverCode` and `data.text`. `error.toResponse()` turns any Rift into a safe HTTP answer for your own API; `Rift.wrap`, `Rift.assert` and `Rift.fromJSON` cover the rest. `AuthDecryptError`, `AuthFileCorruptError` and `LTHashMismatchError` extend Rift. Errors that cannot stop the socket, such as a failing websocket close, are logged rather than thrown. Upgrading from v2: see [Errors, upgrading from Boom](docs/api/errors.md#upgrading-from-boom).

---

## Testing

```bash
npm test            # all test suites
npm run test:types  # type check of the public API (test/types/consumer.ts)
npm run test:consumer # install the packed artifact in a clean consumer and check runtime/types
npm run test:live   # live check against WhatsApp (opt-in, see below)
npm run protocol:update  # record payload snapshots after a deliberate payload change
npm run protocol:drift   # compare the bundled WhatsApp Web version with the current one
```

Every push and pull request runs the suites and the type check on Node 20.0, 22.12, 24 and 26, audits runtime dependencies, then packs the library and imports it in a clean project on Node 20.0 ([CI workflow](.github/workflows/ci.yml)). Every week the [Protocol watch](.github/workflows/protocol.yml) checks payload shapes and WhatsApp Web version drift ([details](COMPATIBILITY.md#protocol-watch)).

**Live check.** Payload tests prove a message is built correctly; the live check proves WhatsApp accepts, delivers and hands it over. It sends each feature from a dedicated sender account and follows it through server acknowledgement, delivery receipt and, with a receiver account, arrival as the expected message type:

```bash
NEO_PAIR_FILE=./sender.json NEO_PAIR_PHONE=2126xxxxxxxx npm run live:pair     # sender, once
NEO_PAIR_FILE=./receiver.json NEO_PAIR_PHONE=2126yyyyyyyy npm run live:pair   # receiver, once
NEO_LIVE_SESSION=./sender.json NEO_LIVE_KEY=... \
NEO_LIVE_RECEIVER_SESSION=./receiver.json NEO_LIVE_RECEIVER_KEY=... npm run test:live
```

Each account gets its own file (default `./live-<phone>.json`) and its own key, printed once after pairing succeeds. The script never opens an existing file with a new key, and a failed pairing leaves no file behind.

Priority features (AI rich responses, native flow, carousel, payments, Keep in Chat, interactive as template) are marked `visual` in the report: their display is confirmed on the receiving phone before the result is recorded in [COMPATIBILITY.md](COMPATIBILITY.md#live-verification-priority). `NEO_LIVE_ONLY` runs a subset by name. `NEO_LIVE_GROUP_JID` repeats the priority features in a test group; carousels are sent with and without image cards.

`main` is protected: every change goes through a pull request and merges only when all CI checks pass.

Optional: `NEO_LIVE_JID` for another target chat, `NEO_LIVE_PAYMENTS=1` for payment messages, `NEO_LIVE_KEEP_JID` for a chat with disappearing messages, `NEO_LIVE_REPORT` for a JSON report. The **Live WhatsApp check** workflow runs it on demand from repository secrets. Results are recorded in [COMPATIBILITY.md](COMPATIBILITY.md).

Every API category has its own suite (`test/<category>-api.test.mjs`) that runs each method against a mock WhatsApp server (`test/helpers/mock-server.mjs`) and checks the stanza it sends, what it returns and its errors; `test/feature-inventory.test.mjs` fails when an API is missing from its reference page or its tests. The other suites cover the auth states, image and FFmpeg backends, the media engine, the health monitor, the message inspector, the compatibility layer, the plugin system, message features, the store, channel media and repository hygiene (typings, metadata, clean logging). Message payloads are built through the real builders, round-tripped through protobuf and checked with the inspector.

---

## Versioning

The package name is **`baileys-neo`**, and the project is maintained by **NABIL (NEO)**. The project follows [Semantic Versioning](https://semver.org); its current release is **`baileys-neo v3.7.1`**, published as the Git tag `v3.7.1` with notes on the [Releases](https://github.com/nabilboubakri23-del/baileys-neo/releases) page.

The upstream compatibility reference is separate: development pins **`@whiskeysockets/baileys 7.1.1`** to compare the public runtime surface. That upstream version is a test fixture, not the baileys-neo release number and not a consumer runtime dependency. The bundled WhatsApp Web protocol tuple is a third, independent compatibility value managed under [COMPATIBILITY.md](COMPATIBILITY.md).

Pin the baileys-neo project release in production:

```bash
npm install github:nabilboubakri23-del/baileys-neo#v3.7.1
```

---

## Contributing

Issues and pull requests are welcome.

1. Branch from `main`; every change lands through a pull request.
2. Keep changes focused; add or update a test for every behaviour change, and register a new suite in `scripts/run-tests.mjs`.
3. Update the matching `.d.ts` and `test/types/consumer.ts` for public API changes, and list new APIs in `docs/FEATURES.md` and their `docs/api` page.
4. Throw `new Rift('CATALOG_CODE', message, { operation, field })` for library errors.
5. Open each new file with its attribution line (`// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.`) and add a `CHANGELOG.md` entry.
6. Run `npm test` and `npm run test:types` before opening the pull request.

---

## Disclaimer

This project is not affiliated, associated, authorized, endorsed by, or in any way officially connected with WhatsApp or any of its subsidiaries or affiliates. "WhatsApp" and related names, marks, emblems and images are registered trademarks of their respective owners.

Use it responsibly and in line with WhatsApp's Terms of Service. Do not use it for spam, stalkerware, or bulk or unsolicited messaging.

---

## License

Baileys-Neo is Copyright (C) 2026 **NABIL (NEO)** and released under the [GNU General Public License v3.0](LICENSE), with the attribution terms in [NOTICE.md](NOTICE.md).

Copying and reuse are welcome. Any part taken from Baileys-Neo, however small, keeps three things: the repository (`https://github.com/nabilboubakri23-del/baileys-neo`), the source (Baileys-Neo and the original file), and the signature **NABIL (NEO)**. Third-party notices are recorded in [vendor/NOTICES.md](vendor/NOTICES.md).

<p align="center"><sub>Baileys-Neo · NABIL (NEO)</sub></p>
