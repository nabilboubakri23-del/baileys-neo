# Rich

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

`Rich` is the one way to build a message. Every function is synchronous, sends nothing and returns plain `sendMessage` content; the socket uploads, encrypts and sends it. Tests: `test/rich.test.mjs`.

```js
import makeWASocket, { Rich } from 'baileys-neo'

await sock.sendMessage(jid, Rich.text('Salam'))
await sock.sendMessage(jid, Rich.buttons('Choose', [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }]), { quoted: msg })
```

| Layer | Role |
| --- | --- |
| `Rich` | Builds message content |
| `sock.sendMessage(jid, content, options)` | Sends it (quoted, mentions, ephemeral, status and the other options) |
| `sock.sendPreparedMessage(jid, message)` | Sends a `proto.IMessage` built elsewhere |
| `sock.relayMessage` | The protocol layer |

## Errors

The validated builders (text, media, album, location, contact, reaction, poll, buttons, list, carousel and `Rich.ai`) throw a 400 Rift (`INVALID_ARGUMENT`, with `operation` the builder and `field` the field), before anything is uploaded or sent: `text: "text" must be a non-empty string`, `interactive: button 0: ...`, `table: row 0 has 1 cells, headers have 2`. The others check that a key or an object was given (`Rich.delete: expected a message key with an id`) and pass the fields to `sendMessage`, which validates them as it always has.

A builder never throws anything else: whatever it is given, it returns content or a 400 `INVALID_ARGUMENT` Rift (the test suite calls every builder thousands of times with hostile values to keep it that way). `null` options mean no options. `Rich.ai.*` content is checked when it is built by the generator that will send it, so `Rich.ai.link('See', [])` fails on that line (`Rich.ai.link: links must be a non-empty array`), not later inside `sendMessage`.

## Common options

Validated builders take these in their last argument:

| Option | Effect |
| --- | --- |
| `mentions` | Jids mentioned in the message |
| `contextInfo` | Merged into the message's context |
| `externalAdReply` | Link preview card |
| `flags` | Message flags passed to `sendMessage` (`spoiler`, `viewOnceV2`, `groupStatus`, `ai`, ...) |

## Text and content

| Function | Builds |
| --- | --- |
| `Rich.text(text, options?)` | Text |
| `Rich.edit(key, text)` | An edit of your message `key` |
| `Rich.location(latitude, longitude, { name?, address? }?)` | Location |
| `Rich.contact(contact \| contacts, options?)` | vCard from `{ name, phone, org?, email? }` |
| `Rich.reaction(key, emoji)` | Reaction (`''` removes it) |
| `Rich.poll(name, values, { selectableCount? }?)` | Poll (2 to 12 unique options) |
| `Rich.delete(key)` | Delete for everyone |
| `Rich.forward(message, { force? }?)` | Forward a `WAMessage` |
| `Rich.pin(key, { time?, unpin? }?)` | Pin (default 24 hours) or unpin |
| `Rich.keepInChat(key, { undo? }?)` | Keep in Chat |
| `Rich.disappearing(seconds)` | Disappearing messages in the chat (`0` turns them off) |
| `Rich.event(event)` | Event (`{ name, startDate, ... }`) |
| `Rich.groupInvite(invite)` | Group invitation |
| `Rich.paymentInvite(invite)`, `Rich.invoice(invoice)` | Payment invitation, invoice |
| `Rich.product(product)`, `Rich.stickerPack(pack)` | Product, sticker pack |
| `Rich.sharePhoneNumber()`, `Rich.requestPhoneNumber()`, `Rich.limitSharing(enabled?)` | Phone number sharing, limit sharing |
| `Rich.buttonReply(reply, type?)`, `Rich.listReply(reply)`, `Rich.flowReply(reply)` | Replies to buttons, lists and flows |

## Media

`source` is a Buffer, a URL or path string, `{ url }` or `{ stream }`.

| Function | Builds |
| --- | --- |
| `Rich.image(source, { caption?, mimetype?, viewOnce? }?)` | Image |
| `Rich.video(source, { caption?, gif?, ptv?, viewOnce? }?)` | Video |
| `Rich.audio(source, { mimetype?, ptt? }?)`, `Rich.voice(source)` | Audio, voice note |
| `Rich.document(source, { fileName?, mimetype?, caption? }?)` | Document |
| `Rich.sticker(source)` | Sticker |
| `Rich.ptv(source)` | Round video note |
| `Rich.album([{ image \| video, caption? }, ...])` | Album (2 to 30 items) |
| `Rich.albumParent({ expectedImageCount?, expectedVideoCount? })` | The album message alone |

## Native flow and cards

| Function | Builds |
| --- | --- |
| `Rich.buttons(body, buttons, { title?, subtitle?, footer?, image? \| video? \| document? }?)` | Native flow buttons: reply `{ text, id }`, URL `{ text, url }`, copy `{ text, copy }`, call `{ text, call }` (up to 10) |
| `Rich.list(body, buttonText, sections, options?)` | Single-select list (`[{ title, rows: [{ id, title, description? }] }]`) |
| `Rich.carousel(cards, { body?, footer? }?)` | Carousel (`[{ title, body, footer?, image? \| video?, buttons }]`, up to 10) |
| `Rich.interactive(message)` | A raw `interactiveMessage` |
| `Rich.requestPayment(request)`, `Rich.productCard(product)` | Payment request, product card |
| `Rich.eventMessage(event)`, `Rich.pollResult(name, votes)`, `Rich.groupStory(content)` | Event card, poll result, group status |

## AI rich responses

`Rich.ai` returns `{ aiRich: { <kind>: fields } }`; `sendMessage` builds the response with the quoted message from its options and sends it.

| Function | Builds |
| --- | --- |
| `Rich.ai.table(title, headers, rows, options?)` | Table (one cell per header in each row) |
| `Rich.ai.tableV2(table, options?)` | Table, V2 layout |
| `Rich.ai.list(title, items, options?)` | List |
| `Rich.ai.code(code, { language?, title?, footer? }?)`, `Rich.ai.codeV2(code, options?)` | Code block |
| `Rich.ai.link(text, links, options?)`, `Rich.ai.linkV2(text, links, options?)` | Text with link cards |
| `Rich.ai.latex(options)` | LaTeX block |
| `Rich.ai.html(html, { title?, footer?, headerText?, trustedSources? }?)` | An HTML page inside the bubble: `title` above it, `footer` as a metadata line under it, the page in the `GenAIaeacdsnwHtmlPrimitive` section; `trustedSources` the https origins it may load from; at most 512 KiB |
| `Rich.ai.response(submessages)` | A response made of submessages |

LaTeX rendered to an image needs a renderer and an upload, so it stays on `sock.sendLatexImage` and `sock.sendLatexInlineImage`.

## Deprecated

`sock.messageBuilders`, the `Button`, `ButtonV2`, `Carousel` and `AIRich` builders, and `sock.sendAdvancedMessage` / `sock.messageCompat` keep working in 3.x and are removed in v4. The builders and `sendAdvancedMessage` emit one `DeprecationWarning` per process (`NEO_DEP_BUILDERS`, `NEO_DEP_COMPAT`). See [Migrating to Rich](../MIGRATING-TO-RICH.md).
