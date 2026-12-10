# AI Groups

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

AI groups are WhatsApp groups that host an AI bot participant, Meta AI today. The socket layer sits
above [Groups and Communities](groups.md), so every socket has these methods, and each one sends the
same `w:g2` stanza the group methods send with the bot jid in the participant list.

The bot jid is `<id>@bot`. `DEFAULT_AI_BOT_USER` is `867051314767696`, the Meta AI bot, and
`isAiBotJid(jid)` tests a jid for that shape. A bot jid is not a phone, LID or group jid, so the
participant validator of the group methods does not accept it; use `aiGroupAddBot` and
`aiGroupRemoveBot` for the bot and `aiGroupParticipantsUpdate` for people.

Events: alongside the core `groups.upsert`, `groups.update` and `group-participants.update`, the
layer emits `ai-groups.upsert`, `ai-groups.update` and `ai-groups.participants.update`. The
`ai-groups.*` events fire only when an AI bot is involved, and the core events are never re-emitted
by this layer, so a group change is announced once.

## Create and read

### `aiGroupCreate(subject, participants?, options?)`

Creates the group and, by default, adds the bot to it. `options` is `{ ephemeralExpiration = 86400,
memberAddMode = 'all_member_add', memberShareGroupHistoryMode = 'all_member_share', memberLinkMode =
'all_member_link', autoAddBot = true, botUser = DEFAULT_AI_BOT_USER }`. Returns the group metadata
plus `isAIGroup`, `hasAiBot` and `bot` (the add results, or `null` when `autoAddBot` is false). A
failed bot add does not fail the call: the group stays created and the error is logged.

```js
const group = await sock.aiGroupCreate('Neo AI', ['212600000000@s.whatsapp.net'])
console.log(group.id, group.bot)
```

### `aiGroupMetadata(jid)`

Reads the group the way `groupMetadata` does, and adds `isAIGroup` and `hasAiBot`. It also stores the
LID / phone-number pairs the metadata names, as the group methods do.

### `aiGroupHasBot(jid)` and `aiGroupListBots(jid)`

Read the metadata and answer whether the group holds a bot, or return the bot participants.

## The bot

### `aiGroupAddBot(jid, botUser?)`

Adds the bot with an `add` stanza. Returns `[{ status, jid }]`, `status` being the per-participant
error code or `'200'`.

### `aiGroupRemoveBot(jid, botUser?)`

Removes the bot with a `remove` stanza. Returns `[{ status, jid, content }]`.

## Group actions

### `aiGroupParticipantsUpdate(jid, participants, action)`

`action` is one of `add`, `remove`, `promote`, `demote`, as in `groupParticipantsUpdate`. Returns
`[{ status, jid, content }]` per participant.

### `aiGroupUpdateSubject(jid, subject)`

Renames the group.

### `aiGroupSettingUpdate(jid, setting)`

`setting` is `announcement`, `not_announcement`, `locked` or `unlocked`.

### `aiGroupToggleEphemeral(jid, ephemeralExpiration?)`

Sets disappearing messages, or turns them off when the expiration is omitted or `0`.

### `aiGroupLeave(id)`

Leaves the group.

## Invites

### `aiGroupInviteCode(jid)`

Returns the current invite code.

### `aiGroupRevokeInvite(jid)`

Revokes the invite and returns the new code.

### `aiGroupAcceptInvite(code)`

Accepts an invite code or a `chat.whatsapp.com` link, reduced to its code, and returns the joined
group jid.

## Errors

Every method validates its arguments with the same rules as the group methods and throws `Rift` with
`INVALID_ARGUMENT` or `INVALID_JID` (status 400). A server error comes back as `Rift.server` with the
server's code and text.
