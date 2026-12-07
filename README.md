<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:25D366,100:128C7E&height=200&section=header&text=Baileys-Neo&fontSize=60&fontColor=fff&animation=fadeIn&fontAlignY=35"/>
</p>

<p align="center">
  <strong>Baileys-Neo</strong> &mdash; WhatsApp Web API library with rich AI messages &mdash; v2.11.0 &mdash; by NABIL (NEO)
</p>

<p align="center">
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/stargazers">
    <img src="https://img.shields.io/github/stars/nabilboubakri23-del/baileys-neo?style=for-the-badge&color=25D366" alt="Stars"/>
  </a>
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/forks">
    <img src="https://img.shields.io/github/forks/nabilboubakri23-del/baileys-neo?style=for-the-badge&color=128C7E" alt="Forks"/>
  </a>
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/issues">
    <img src="https://img.shields.io/github/issues/nabilboubakri23-del/baileys-neo?style=for-the-badge&color=075E54" alt="Issues"/>
  </a>
  <a href="https://github.com/nabilboubakri23-del/baileys-neo/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-GPL--3.0-25D366?style=for-the-badge" alt="License"/>
  </a>
</p>

> [!NOTE]
> **v2.0.0** moves Baileys-Neo to the modern Baileys **7.1.1** core (new protocol bindings, reconnect policy, auth migration, newsletter media, message addons) while keeping every Baileys-Neo feature: interactive and button messages, carousels, albums, events, payments, AI rich responses, the chainable builders, SQLite and single-file auth states.

# Disclaimer

This project is not affiliated, associated, authorized, endorsed by, or in any way officially connected with WhatsApp or any of its subsidiaries or its affiliates.
The official WhatsApp website can be found at whatsapp.com. "WhatsApp" as well as related names, marks, emblems and images are registered trademarks of their respective owners.

The maintainers of this project do not in any way condone the use of this application in practices that violate the Terms of Service of WhatsApp. The maintainers of this application call upon the personal responsibility of its users to use this application in a fair way, as it is intended to be used.
Use at your own discretion. Do not spam people with this. We discourage any stalkerware, bulk or automated messaging usage.

> [!IMPORTANT]
> Baileys-Neo is developed and maintained by **NABIL (NEO)**. See [License](#license) below.

---

## Installation

```bash
npm install github:nabilboubakri23-del/baileys-neo
```

Or clone for development:

```bash
git clone https://github.com/nabilboubakri23-del/baileys-neo
cd baileys
npm install
```

This fork is ESM-only. Ensure your `package.json` contains `"type": "module"`.

---

## Quick Start

```js
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers
} from 'baileys-neo';
import pino from 'pino';

const logger = pino({ level: 'silent' });

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./session');

  const sock = makeWASocket({
    auth: state,
    logger,
    browser: Browsers.ubuntu('Chrome'),
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) console.log('QR:', qr);
    if (connection === 'close') {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    }
    if (connection === 'open') console.log('Connected!');
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (text === '.ping') {
      await sock.sendMessage(msg.key.remoteJid, { text: 'Pong!' });
    }
  });
}

startBot();
```

---

## TypeScript

Type definitions ship with the package (`"types": "src/index.d.ts"`), so there is nothing extra to install. They cover the whole Baileys API plus everything Baileys-Neo adds: the message options and interactive content of `sendMessage`, the `send*` rich message methods, the builders, the store, the auth states and the media helpers.

```ts
import makeWASocket, { Button, makeInMemoryStore, useSqliteAuthState, type WAMessage } from 'baileys-neo'

const { state, saveCreds } = await useSqliteAuthState('./session.db')
const store = makeInMemoryStore({ maxMessagesPerChat: 500 })
const sock = makeWASocket({ auth: state, getMessage: store.getMessage })
sock.ev.on('creds.update', saveCreds)
store.bind(sock.ev)

const sent: WAMessage | undefined = await sock.sendMessage(jid, { text: 'Pick one', spoiler: true })
await new Button(sock).setBody('Menu').addReply('Ping', '.ping', { icon: 'document' }).send(jid)
```

Use `"module": "nodenext"` (or `"bundler"`) in your `tsconfig.json`, since Baileys-Neo is an ES module.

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

- Driver: Bun's `bun:sqlite`, Node >= 22.13 `node:sqlite` (built in), otherwise install `better-sqlite3`.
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

Malformed JSON in button params is reported as `{ invalidJson }` instead of throwing, protobuf `Long` values become numbers and bytes are summarised, so the report can always be logged or stored as JSON.

### Message Compatibility Layer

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

**Context**: `ctx.name`, `ctx.logger` (tagged with the plugin name), `ctx.storage` (private `Map`), `ctx.signal`, `ctx.on/off`, timers, `ctx.expose(api)`, `ctx.use(dependency)`, `ctx.registerMessageType(type, build)` for [`sendAdvancedMessage`](#message-compatibility-layer).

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
| `interactiveAsTemplate: true` | Sends an interactive message as a template message (`templateId` optional) |
| `ai: true` | Shows the AI icon on the message. Private chats only, opt-in |
| `secureMetaServiceLabel: true` | Adds the business node behind WhatsApp's secure service label |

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

## MessageBuilder v4.5 (Chainable API)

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

Send messages styled like Meta AI -- tables, code blocks, rich text, and links.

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
    ['Version', '1.1.0'],
    ['Based on', 'Baileys 7.1.1']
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

Full newsletter management via MEX GraphQL queries and direct protocol nodes. All methods are available on the socket object.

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
const meta = await sock.newsletterMetadata('id', '1234567890@newsletter');
```

**Get Subscribers Count:**
```js
const count = await sock.newsletterSubscribers('1234567890@newsletter');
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

## Socket Architecture

Each socket layer extends the previous via composition:

```
makeSocket -> WebSocket + Noise protocol + pre-key management
  makeChatsSocket -> App state sync + chat modifications + profile
    makeGroupsSocket -> Group CRUD + participant management
      makeNewsletterSocket -> Newsletter follow/unfollow/metadata
        makeMessagesSendSocket -> Message sending + relay + MessageBuilders
          makeMessagesRecvSocket -> Message receiving + decryption + retry
            makeBusinessSocket -> Product catalog + business profile
              makeCommunitiesSocket -> Community CRUD + sub-groups
                makeWASocket <- Top-level export
```

---

## What Baileys-Neo adds

On top of the Baileys 7.1.1 core:

- Interactive messages: buttons, `interactiveButtons`, lists, native flow, carousels, with the business (`biz`) nodes WhatsApp needs to render them.
- Payments, products, albums, events, poll results and group stories through `sendMessage`.
- AI rich response messages: tables, lists, code blocks, links, LaTeX, unified responses (`sendTable`, `sendCodeBlock`, `sendRichMessage`, ...).
- Chainable builders: `Button`, `ButtonV2`, `Carousel`, `AIRich`, and `createExternalAdReply`.
- Sticker packs, `newsletterFetchAllSubscribe`, member labels.
- `@napi-rs/image` as an image backend next to sharp and jimp, with `setImageProcessingLibrary` to choose one.
- Unified Media Engine (`createMediaEngineFromSocket`): one validated layer for image, video, audio, sticker, document, album and channel media, with ordered concurrent uploads, expired-media recovery, rehosting and lifecycle hooks.
- Socket Health Monitor (`createSocketHealthMonitor`): disconnects, transport and event stalls, ping latency, reconnect storms and a bounded socket error log, as one health status with events and a JSON snapshot.
- Plugin Architecture (`registerPlugin`, `sock.plugins`): add modules without editing the library, with a clear lifecycle, dependencies, a guarded socket and automatic cleanup.
- Message Compatibility Layer (`sock.sendAdvancedMessage`, `parseAdvancedMessage`): one spec for interactive, list, carousel, poll, media, contact, album, table and code messages, validated, with custom types and replies read back in the same shape.
- Advanced Message Inspector (`inspectMessage`, `formatInspection`): type, wrappers, sender LID/PN, context info, interactive and native flow payloads, AI unified responses, media metadata and protocol messages for any message.
- Channel (newsletter) media: server-generated thumbnails and video transcoding like WA Web; voice notes and audio get duration, waveform and background.
- `makeInMemoryStore` (optional, with per-chat message limits, atomic save and `stats()`).
- Message options: `spoiler`, `groupStatus`, `isLottie`, `viewOnceV2`, `interactiveAsTemplate`, `ai`, `secureMetaServiceLabel`; button icons and shorthand buttons; status mentions for LID users.
- FFmpeg through `spawn` with streamed output, time limits and cancel (`runFFmpeg`, `extractVideoThumb`).
- `useSqliteAuthState` (several sessions per database) and `useSingleFileAuthState`, both with one-time import of a multi-file session folder.
- No `biz_bot` node on private (1:1) messages, so DMs deliver normally.
- TypeScript definitions for the whole API, Baileys-Neo additions included (`npm run test:types` checks them).

---

## License

Baileys-Neo is © 2026 NABIL (NEO) and released under GPL-3.0 (see `LICENSE`). It includes open-source components whose licenses require their notices to stay with the code; they are listed in `NOTICE.md`.
