# Migrating to Rich

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Baileys-Neo builds every message with [`Rich`](api/rich.md) and sends it with `sock.sendMessage`. The older builder APIs keep working through 2.x, emit one `DeprecationWarning` per process, and are planned for removal in v4.0.0.

| Deprecated | Warning code | Replacement |
| --- | --- | --- |
| `new Button(sock)`, `new ButtonV2(sock)` | `NEO_DEP_BUILDERS` | `Rich.buttons`, `Rich.list` |
| `new Carousel(sock)` | `NEO_DEP_BUILDERS` | `Rich.carousel` |
| `new AIRich(sock)` | `NEO_DEP_BUILDERS` | `Rich.ai.*` |
| `sock.sendAdvancedMessage`, `sock.messageCompat` | `NEO_DEP_COMPAT` | `Rich.*` with `sock.sendMessage` |
| `sock.messageBuilders` | (types only: `@deprecated`) | `Rich.*` with `sock.sendMessage` |

Kept as they are: `sock.sendMessage` (sending), `sock.sendPreparedMessage` (a message built elsewhere), `sock.relayMessage` (protocol layer), the `sendTable` / `sendCodeBlock` / ... helpers, and `parseAdvancedMessage` for reading messages back.

## Before and after

```js
// Button builder
await new Button(sock).setBody('Choose').setFooter('Neo').addReply('Menu', '.menu').addUrl('Site', 'https://example.com').send(jid)
await sock.sendMessage(jid, Rich.buttons('Choose', [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }], { footer: 'Neo' }))

// List
await new Button(sock).setBody('Pick').addSelection('Open').makeSection('Section').makeRow('', 'Row', 'Desc', '.row').send(jid)
await sock.sendMessage(jid, Rich.list('Pick', 'Open', [{ title: 'Section', rows: [{ id: '.row', title: 'Row', description: 'Desc' }] }]))

// Carousel
await new Carousel(sock).setBody('Cards').addCard(await new Button(sock).setBody('Card').setImage(buffer).addReply('Pick', '.pick').toCard()).send(jid)
await sock.sendMessage(jid, Rich.carousel([{ body: 'Card', image: buffer, buttons: [{ text: 'Pick', id: '.pick' }] }], { body: 'Cards' }))

// AI rich response
await new AIRich(sock).setTitle('Answer').addCode('let a = 1').send(jid)
await sock.sendMessage(jid, Rich.ai.code('let a = 1', { title: 'Answer' }))

// sendAdvancedMessage
await sock.sendAdvancedMessage(jid, { type: 'image', media: buffer, caption: 'Image' }, { quoted: msg })
await sock.sendMessage(jid, Rich.image(buffer, { caption: 'Image' }), { quoted: msg })
await sock.sendAdvancedMessage(jid, { type: 'table', title: 'Plans', headers: ['Plan', 'Price'], rows: [['Pro', '9']] })
await sock.sendMessage(jid, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']]))
```

`sendAdvancedMessage` spec fields map one to one: `{ type: 'X', a, b }` is `Rich.X(...)` with the same fields (see the [reference](api/rich.md)); `media` becomes the first argument of the media builders, `options` of `poll` becomes its second argument, and `mentions`, `contextInfo`, `externalAdReply` and `flags` go in the last argument.

## Results

`sendMessage` resolves to the sent `WAMessage` for Rich content (the builders' `send` resolved to the relay result, and `AIRich.send` to the message id). A group status (`Rich.groupStory`) still resolves to the message id until v4.

## Silencing the notices

Run with `node --no-deprecation`, or filter by code:

```js
process.on('warning', (warning) => { if (!warning.code?.startsWith('NEO_DEP_')) console.warn(warning) })
```
