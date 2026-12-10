# Chat wallpaper and themes

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

A chat theme is the colour scheme of one conversation; a wallpaper is its background picture. Every
call here sends the `CHAT_THEME_SETTING` protocol message (`proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING`,
34) to one chat, and every successful call emits `chat-theme.update`.

| Export | Kind |
| --- | --- |
| `setChatTheme` | socket method |
| `setChatThemeColor` | socket method |
| `clearChatTheme` | socket method |
| `setChatWallpaper` | socket method |
| `applyChatThemeBatch` | socket method |
| `CHAT_THEMES` | constant, also on the socket |
| `CHAT_THEME_SET` | constant (`Set` of the presets) |
| `toArgb` | helper |
| `makeChatThemeSocket` | socket layer factory |

## Presets

`CHAT_THEMES` holds the presets WhatsApp ships: `Default-Blue@Minimal`,
`Default-Blue@Tonal@Minimal`, `Emerald@Minimal`, `Emerald@Tonal@Minimal`, `Pink@Minimal`,
`Red@Minimal`, `Royal-Blue@Minimal`, `Tyrian-Purple@Minimal`, `WhatsApp-Green@Minimal`.
`CHAT_THEME_SET` is the same list as a `Set`. The socket re-exports `CHAT_THEMES`.

## `setChatTheme(jid, theme, options?)`

`theme` is a preset id or a full `proto.Message.IChatThemeSetting`. Options: `strictPresets`
(reject ids outside `CHAT_THEMES`; default off, because WhatsApp adds presets), `settingTimestampMs`
(defaults to now) and the usual `MessageRelayOptions`. Returns the message id. Emits
`chat-theme.update` with `kind: 'preset'`.

Errors: `INVALID_JID` when `jid` is not a user, group or newsletter; `INVALID_ARGUMENT` when the
theme is empty or not a string or object, and when `strictPresets` is set and the id is unknown.

## `setChatThemeColor(jid, colorOptions?, options?)`

`colorOptions`: `backgroundLightArgb` / `backgroundDarkArgb` (numbers), or the hex aliases
`colorLight` / `colorDark` (`#RGB`, `#RRGGBB`, `#AARRGGBB`), plus `isDoodleEnabled` (default
`false`). One side fills the other when only one is given. Returns the message id. Emits
`chat-theme.update` with `kind: 'solid'`.

Errors: `INVALID_ARGUMENT` when neither side is given (or a hex value cannot be parsed);
`INVALID_JID` as above.

## `clearChatTheme(jid, options?)`

Sends `{ clearTheme: true }` and restores the default look. Returns the message id. Emits
`chat-theme.update` with `kind: 'clear'`.

Errors: `INVALID_JID`.

## `setChatWallpaper(jid, image, options?)`

`image` is a `Buffer`, `{ url }`, `{ stream }`, or pre-uploaded media
(`{ directPath, mediaKey, fileEncSha256, fileSha256 }`, which is relayed without a second upload).
Options: `dimLevel` (0 to 1, clamped; pre-uploaded media keeps its own), `mediaUploadTimeoutMs`,
`settingTimestampMs`, plus the usual relay options. The upload uses the `chat-wallpaper-image` media
type, and the encrypted file is removed afterwards. Returns the message id. Emits
`chat-theme.update` with `kind: 'wallpaper'`, `dimLevel` and `directPath`.

Errors: `INVALID_ARGUMENT` when `image` is missing or of an unsupported shape; `INVALID_JID`;
`MEDIA_UPLOAD_FAILED` when the upload returns no `directPath`.

## `applyChatThemeBatch(jids, spec)`

Applies one change to many chats. `spec.kind` is `preset`, `solid`, `wallpaper` or `clear`, with
`theme`, `color` or `image` beside it, and `spec.options.delayMs` (default 500 ms) between chats.
Returns one `{ jid, ok: true, id }` or `{ jid, ok: false, error }` per chat: a chat that fails does
not stop the rest, and the failure is logged.

Errors: `INVALID_ARGUMENT` when `jids` is empty or `spec.kind` is missing.

## `toArgb(value)`

Converts a number or CSS hex string to unsigned ARGB. `#RGB` and `#RRGGBB` gain full opacity,
`#AARRGGBB` is kept, a number passes through as unsigned, and anything else returns `undefined`.

## Events

`chat-theme.update` fires after each successful call with `{ jid, kind, id }` plus the fields of that
kind: `theme` for a preset, `backgroundLightArgb`, `backgroundDarkArgb` and `isDoodleEnabled` for a
solid colour, `dimLevel` and `directPath` for a wallpaper.
