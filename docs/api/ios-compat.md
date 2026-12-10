# iOS interactive compatibility

When an account is paired from an iPhone, interactive button payloads often reach the recipient as nothing at all. This layer checks the paired platform and sends a text menu instead, so the options are always readable.

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

```ts
await sock.sendInteractive(jid, 'Choose a plan', {
	title: 'Neo',
	footer: 'Reply with a number',
	buttons: [{ text: 'Site', url: 'https://example.com' }]
})
```

## Platform

### `isIOSDevice()` and `getPairedPlatform()`

Read `authState.creds.platform`. `getPairedPlatform()` returns it trimmed and lowercased, or `''`. `isIOSDevice()` is true when it is `ios`, `smbi`, `iphone` or `ipad`, or contains one of those. The exported `isIOSDevice(creds)` and `getPairedPlatform(creds)` take a credentials object and do the same.

`IOS_PLATFORMS` is the frozen list of those four names.

## Sending

### `sendInteractive(jid, contentOrText, options?)`

`contentOrText` is a plain text body or a content object (`title`, `subtitle`, `text`/`body`, `footer`, `buttons`, `interactiveButtons`). Options are `mode` (`auto` by default, `forceInteractive`, `forceText`), `quoted`, `buttonName` (the native flow button name used when a text body is given alone, `inapp_signup` by default) and any extra `sendMessage` options.

It returns `{ mode, iosFallback, platform, message }`, plus `errorFallback: true` and the `error` when an interactive send failed and the text menu was sent instead. `mode: 'auto'` sends buttons on a non-iOS device and the text menu on iOS.

Buttons may use this library's shorthand (`{ text, url }`, `{ text, copy }`, `{ text, call }`, `{ text, id }`) or a raw native flow button (`{ name, buttonParamsJson }`). A `{ text, buttonParamsJson }` button, where the params carry `url`, `copy_code`, `phone_number` or `id`, is converted to the shorthand before sending.

### `sendInteractiveButtons(jid, content, options?)`

The same call, for callers that always pass a content object. A non-object content raises `INVALID_ARGUMENT` with `field: 'content'`.

### `inappsignup(jid, text, options?)` and `inapp_signup(jid, text, options?)`

Aliases kept for bots written against the older helper: a text body with one `inapp_signup` button, sent through `sendInteractive`.

## The text menu

### `formatInteractiveAsText(content)`

Builds the menu: title, subtitle, body, a blank line, an options separator, one numbered line per button with its link, code, number or id, then the footer. A `buttonParamsJson` that is not valid JSON falls back to the button label, so the menu never throws.
