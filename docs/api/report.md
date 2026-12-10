# Reporting

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Reporting sends an `iq` in the `spam` namespace: one per message when the report names messages, or
one for the target when it names a chat. The server answers with a report id, which every call
returns. Reporting never blocks the target on its own; `reportAndBlock` does both. Every call emits
an event.

| Export | Kind |
| --- | --- |
| `reportSpam` | socket method, overloaded |
| `reportTarget` | socket method |
| `reportContact` | socket method |
| `reportGroup` | socket method |
| `reportStatus` | socket method |
| `reportNewsletter` | socket method |
| `reportChannelStatus` | socket method |
| `reportEvent` | socket method |
| `reportAndBlock` | socket method |
| `reportSmart` | socket method |
| `SPAM_FLOWS` | constant, also on the socket |
| `SPAM_REPORT_REASONS` | constant, also on the socket |
| `buildSpamMessageNode` | builder |
| `buildSpamReportNode` | builder |
| `buildTargetReportNode` | builder |
| `bindReportingSuite` | binds the suite onto a socket |
| `makeReportSocket` | socket layer factory |

## `reportSpam(target, options?)`

Overloaded. With a jid string it reports the chat and resolves to `{ jid, flow, reported, reportId,
node }`; with an array of messages it reports each one and resolves to `[{ reportId, messageId }]`.
Anything else is an `INVALID_ARGUMENT`.

## `reportTarget(jid, options?)`

Reports the chat itself with `SPAM_FLOWS.OVERFLOW_MENU` unless `options.flow` or `options.spamFlow`
says otherwise. Emits `report.target`.

## `reportContact(jid, messages, options?)`, `reportGroup(jid, messages, options?)`, `reportStatus(jid, messages, options?)`, `reportNewsletter(jid, messages, options?)`, `reportChannelStatus(jid, messages, options?)`, `reportEvent(jid, messages, options?)`

Each reports the messages with its own flow: `CHAT`, `GROUP_INFO`, `STATUS_POST`,
`NEWSLETTER_INFO`, `CHANNEL_STATUS`, `EVENT_INFO`. `reportGroup` also carries the group jid and
subject in the stanza.

## `reportAndBlock(jid, messages, options?)`

Reports the messages, then blocks the sender with `updateBlockStatus(jid, 'block')`, and emits
`report.blocked`. Needs a socket that can block.

## `reportSmart(jid, messages, options?)`

Picks the wrapper from the jid: group, newsletter, status broadcast, or contact.

## Options

`spamFlow` or `flow` (one of `SPAM_FLOWS`), `traceId` (generated when absent), `groupJid`,
`groupSubject`, `source`, `reason` (one of `SPAM_REPORT_REASONS`).

## Events

`report.sent` per message (`{ reportId, messageId, flow }`), `report.target` for a target report,
`report.blocked` after `reportAndBlock`.

## Errors

`INVALID_ARGUMENT` with `field: 'messages'` when the message list is empty, `field: 'jid'` when the
jid is not a WhatsApp jid, and `operation: 'reportAndBlock'` when the socket cannot block.
