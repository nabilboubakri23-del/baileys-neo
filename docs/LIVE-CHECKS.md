# Live checks

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Changes that the test suite verifies against its mock server and real Signal peers, but whose effect on WhatsApp itself must be confirmed on a paired test number before a release. Each row says what to do and what to expect. Tick a row in the release pull request once it is checked.

| # | Phase | Change | How to check | Expected |
| --- | --- | --- | --- | --- |
| 1 | 3.4 | Reporting token on every eligible message (audit finding R1) | Send text, image and a reply to a 1:1 chat and to a group; long-press one and choose Report on the receiving phone | Messages arrive normally; the report is accepted with the message attached |
| 2 | 3.4 | Quoting your own message in a LID group names your LID | In a group whose `addressingMode` is `lid`, reply to one of your own messages | The quote shows your message, on phones and WhatsApp Web |
| 3 | 3.4 | LID / phone number pairs from group metadata and notifications are stored | `groupFetchAllParticipating()`, then send to a member by phone number in a LID group; add a member from a phone | Messages decrypt on the member's phone; no "waiting for this message" |
| 4 | 3.2 | Rich helpers, builders and Neo handlers relay through `sendPreparedMessage` | Send `sendTable`, a `Button`, a carousel and an album | Each renders as before; `messages.upsert` (append) fires for each |
| 5 | Independence 5 | App state sync through `src/Core/app-state-sync.js` | Pin, mute and archive a chat from the phone while connected; reconnect | `chats.update` for each; no sync errors after reconnect |

Protocol questions still open in the code, to settle with captures from WhatsApp Web before changing anything:

- Receipts in LID groups are sent to the phone number author (`messages-recv.js`, "sending receipts to LIDs").
- Sender key memory is read by the jid the message is sent to; a group that moved to LID addressing may hold it under the other id (`messages-send.js`).
- `passive` is always false in the login node (`validate-connection.js`).
