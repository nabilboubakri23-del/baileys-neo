# Compatibility

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

What WhatsApp allows this account and this linked device to do: restrictions on starting chats, new-chat limits, server feature flags, and how the browser tuple decides the device's platform. The APIs on this page are covered by `test/compatibility-api.test.mjs`. Errors are Boom errors; the status codes are listed in the README under [Errors](../../README.md#errors). Which message types WhatsApp displays, payload by payload and per platform, is in [COMPATIBILITY.md](../../COMPATIBILITY.md).

## Account limits

### `fetchAccountReachoutTimelock()`

Whether WhatsApp currently stops this account from starting new chats (existing chats keep working). Returns `{ isActive, timeEnforcementEnds, enforcementType }`: `timeEnforcementEnds` is a `Date`, or `undefined` when no end is set; `enforcementType` is a `ReachoutTimelockEnforcementType` (`DEFAULT` when the server names none). The result is also emitted as `connection.update` with `reachoutTimeLock`.

While a restriction is active, a message to a new chat fails with server code 463 (`SERVER_ERROR_CODES.MessageAccountRestriction`, see [Monitoring](monitoring.md)).

### `fetchNewChatMessageCap()`

The account's limit on messages to new chats and how much of it is used, as the server returns it.

Both are GraphQL queries: an error the server returns keeps its HTTP-like code as status (for example 403), otherwise 400; an answer without data is 422.

## Server props

`serverProps` (`sock.serverProps`) holds the feature flags the server sends when the connection opens (A/B props) that change how messages are built:

| Prop | Default | Meaning |
| --- | --- | --- |
| `privacyTokenOn1to1` | `true` | Attach the privacy token to one-to-one messages (without it, new chats can fail with 463) |
| `profilePicPrivacyToken` | `true` | Attach the privacy token to profile picture queries |
| `lidTrustedTokenIssueToLid` | `false` | Issue privacy tokens to the LID instead of the phone number |

The defaults are WhatsApp Web's; the socket replaces them with the server's values after it connects.

## Linked device platform

The `browser` tuple passed to `makeWASocket` (`[platform, browser, version]`, see `Browsers` in [Connection](connection.md#browsers)) decides how the phone lists this device.

| API | Meaning |
| --- | --- |
| `getPlatformId(browser)` | The `DeviceProps.PlatformType` value for a browser name, as a string; unknown or missing names read as Chrome (`'1'`) |
| `getCompanionWebClientType(browser)` | The companion client type for a browser tuple: `Desktop` is `UWP` on Windows and `ELECTRON` elsewhere; Chrome, Edge, Firefox, IE, Opera and Safari map to themselves; anything else is `OTHER_WEB_CLIENT` |
| `getCompanionPlatformId(browser)` | The same, as the string the pairing QR code carries |
| `CompanionWebClientType` | `UNKNOWN` 0, `CHROME` 1, `EDGE` 2, `FIREFOX` 3, `IE` 4, `OPERA` 5, `SAFARI` 6, `ELECTRON` 7, `UWP` 8, `OTHER_WEB_CLIENT` 9 |
| `isWABusinessPlatform(platform)` | Whether `creds.platform` is a WhatsApp Business app (`'smba'` Android, `'smbi'` iOS) |

## Node.js version

Baileys-Neo v2.20 supports Node.js 20 and Node.js 22. Node.js 20 is deprecated in this policy because upstream support ended in April 2026, but it remains supported for v2 compatibility. CI validates Node.js 20 and Node.js 22. v3 will require Node.js 22 or newer. The package engine remains `>=20.0.0`, and the check runs once when the package is imported; there is no install script.

| Export | Meaning |
| --- | --- |
| `MIN_NODE_MAJOR` | `20`, the oldest supported Node.js major version |
| `assertSupportedNode(version?)` | Throws a 426 Boom when `version` (default: `process.versions.node`) is older |
