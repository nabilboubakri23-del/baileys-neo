# API Reference

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

One page per category of the [Feature Inventory](../FEATURES.md). Each page lists every public API of its category with its parameters, return value and errors, and names the test suite that covers it. Errors are Rift errors with the codes in [errors.md](errors.md).

| Category | Reference | Tests |
| --- | --- | --- |
| Connection | [connection.md](connection.md) | `test/connection-api.test.mjs` |
| Messaging | [messaging.md](messaging.md) | `test/messaging-api.test.mjs` |
| Rich (building messages) | [rich.md](rich.md) | `test/rich.test.mjs` |
| Errors (Rift) | [errors.md](errors.md) | `test/rift.test.mjs`, `test/library-hardening.test.mjs` |
| Groups and communities | [groups.md](groups.md) | `test/groups-api.test.mjs` |
| Account and chats | [account.md](account.md) | `test/account-api.test.mjs` |
| Channels | [channels.md](channels.md) | `test/channels-api.test.mjs` |
| Media | [media.md](media.md) | `test/media-api.test.mjs`, `test/media-engine.test.mjs`, `test/media-image.test.mjs`, `test/ffmpeg.test.mjs`, `test/library-fixes.test.mjs`, `test/sound-sticker.test.mjs` |
| Authentication | [auth.md](auth.md) | `test/auth-api.test.mjs`, `test/single-file-auth-state.test.mjs`, `test/security-compat.test.mjs` |
| Database | [database.md](database.md) | `test/database-api.test.mjs`, `test/sqlite-auth-state.test.mjs`, `test/in-memory-store.test.mjs` |
| Interactive messages | [interactive.md](interactive.md) | `test/interactive-api.test.mjs`, `test/commerce-replies.test.mjs`, `test/interactive-biz.test.mjs`, `test/message-compat.test.mjs` |
| Plugins | [plugins.md](plugins.md) | `test/plugins-api.test.mjs`, `test/plugins.test.mjs`, `test/security-compat.test.mjs` |
| Monitoring | [monitoring.md](monitoring.md) | `test/monitoring-api.test.mjs`, `test/socket-health.test.mjs` |
| Advanced | [advanced.md](advanced.md) | `test/advanced-api.test.mjs`, `test/message-compat.test.mjs`, `test/message-inspector.test.mjs` |
| Compatibility | [compatibility.md](compatibility.md) | `test/compatibility-api.test.mjs` |
| AI groups | [ai-groups.md](ai-groups.md) | `test/ai-groups.test.mjs` |
| Interop | [interop.md](interop.md) | `test/interop.test.mjs` |
| Usernames | [usernames.md](usernames.md) | `test/usernames.test.mjs` |
| iOS compatibility | [ios-compat.md](ios-compat.md) | `test/ios-compat.test.mjs` |
| Group and channel status | [group-status.md](group-status.md) | `test/group-status.test.mjs` |
| Reporting | [report.md](report.md) | `test/report.test.mjs` |
| Chat themes and wallpapers | [chat-theme.md](chat-theme.md) | `test/chat-theme.test.mjs` |
| HD media and image polls | [hd-poll.md](hd-poll.md) | `test/hd-poll-helpers.test.mjs` |
| View-once recovery | [view-once.md](view-once.md) | `test/view-once.test.mjs` |
| Pairing | [pairing.md](pairing.md) | `test/start-pairing.test.mjs` |
| Payments | [payments.md](payments.md) | `test/payments.test.mjs` |
| History-sync chunk queue | [history-chunk-queue.md](history-chunk-queue.md) | `test/history-chunk-queue.test.mjs` |
