# Groups and Communities

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Creating and managing groups and communities: metadata, members, join requests, invites and settings. Every API on this page is covered by `test/groups-api.test.mjs`. Errors are Rift errors with a stable code and retry advice; see [Errors](errors.md).

Every method checks its arguments before anything is sent and throws 400 with the method and argument in the message. An error the server returns keeps the server's code as its status (403 not an admin, 404 not found, 406 not allowed, 409 conflict); `error.data` holds the raw code.

- [Group metadata](#group-metadata): `groupMetadata`, `groupFetchAllParticipating`
- [Creating and leaving](#creating-and-leaving): `groupCreate`, `groupLeave`, `groupUpdateSubject`, `groupUpdateDescription`
- [Members](#members): `groupParticipantsUpdate`, `groupRequestParticipantsList`, `groupRequestParticipantsUpdate`
- [Invites](#invites): `groupInviteCode`, `groupRevokeInvite`, `groupAcceptInvite`, `groupGetInviteInfo`, `groupRevokeInviteV4`, `groupAcceptInviteV4`
- [Settings](#settings): `groupToggleEphemeral`, `groupSettingUpdate`, `groupMemberAddMode`, `groupJoinApprovalMode`
- [Communities](#communities): every `community*` method
- [LID and phone number pairs](#lid-and-phone-number-pairs): `collectLidPnPairs`, `getGroupMetadataLidPnPairs`, `getGroupNotificationLidPnPairs`

## Group metadata

### `groupMetadata(jid)`

Returns the group's `GroupMetadata`:

| Field | Meaning |
| --- | --- |
| `id`, `subject`, `subjectOwner`, `subjectTime` | The group and its name |
| `owner`, `creation`, `size` | Creator, creation time (seconds), member count |
| `desc`, `descId`, `descOwner`, `descTime` | Description |
| `participants` | `[{ id, phoneNumber, lid, username, admin }]`; `admin` is `'admin'`, `'superadmin'` or `null`. `phoneNumber` is set for a LID member, `lid` for a phone number member, when the server sends both |
| `announce` | Only admins can send |
| `restrict` | Only admins can edit the group info |
| `joinApprovalMode`, `memberAddMode` | Join requests need approval; every member can add others |
| `ephemeralDuration` | Disappearing timer in seconds |
| `isCommunity`, `isCommunityAnnounce`, `linkedParent` | Community structure |
| `addressingMode` | `'lid'` or `'pn'` |

Throws 400 for a jid that is not `…@g.us`, the server's status (for example 404 for an unknown group or one you left), or 422 for a malformed answer.

Pass `cachedGroupMetadata` to the socket to avoid a query on every group message.

The LID / phone number pairs the metadata names (owner, subject and description owners, participants) are stored in the LID mapping store and announced with `lid-mapping.update`; `groupFetchAllParticipating` and group notifications do the same.

### `groupFetchAllParticipating()`

Returns `{ [jid]: GroupMetadata }` for every group and community you belong to, and emits `groups.update` with them.

## Creating and leaving

| Method | Returns | Notes |
| --- | --- | --- |
| `groupCreate(subject, participants?)` | `GroupMetadata` of the new group | `participants` may be empty |
| `groupLeave(jid)` | Nothing | |
| `groupUpdateSubject(jid, subject)` | Nothing | Needs admin when `restrict` is on |
| `groupUpdateDescription(jid, description?)` | Nothing | Leave `description` out or empty to remove it. Reads the metadata first to pass the previous description id, as WhatsApp requires |

`subject` must be a non-empty string; participants are phone number or LID user jids.

```js
const group = await sock.groupCreate('Neo Team', ['212611111111@s.whatsapp.net'])
await sock.sendMessage(group.id, { text: 'Welcome' })
```

## Members

### `groupParticipantsUpdate(jid, participants, action)`

`action` is `'add'`, `'remove'`, `'promote'` or `'demote'`. Returns one entry per participant: `{ jid, status, content }`, where `status` is `'200'` or the server's code for that person:

| Status | Meaning when adding |
| --- | --- |
| `'200'` | Done |
| `'403'` | Their privacy settings require an invite; send them `groupInviteMessage` |
| `'408'` | They left recently and cannot be added back yet |
| `'409'` | Already in the group |

### `groupRequestParticipantsList(jid)` and `groupRequestParticipantsUpdate(jid, participants, action)`

With join approval on, people who use the link wait for approval. The list returns each request's attributes (`jid`, `request_time` ...). The update takes `'approve'` or `'reject'` and returns `[{ jid, status }]`.

## Invites

| Method | Returns |
| --- | --- |
| `groupInviteCode(jid)` | The invite code; the link is `https://chat.whatsapp.com/` + code |
| `groupRevokeInvite(jid)` | The new code; the old link stops working |
| `groupAcceptInvite(code)` | The jid of the group joined |
| `groupGetInviteInfo(code)` | The group's `GroupMetadata`, without joining |
| `groupRevokeInviteV4(jid, invitedJid)` | `true`; cancels an invite message sent to `invitedJid` |
| `groupAcceptInviteV4(key, inviteMessage)` | The group jid; accepts a received `groupInviteMessage` |

`code` may be the code or the whole link. `groupAcceptInviteV4` takes the invite message's key (or the inviter's jid) and its `groupInviteMessage`; with the full key it also marks the invite message used through `messages.update`. It throws 400 for an invite without a code.

## Settings

| Method | Values |
| --- | --- |
| `groupToggleEphemeral(jid, seconds)` | `86400` (24 hours), `604800` (7 days), `7776000` (90 days); `0` turns it off |
| `groupSettingUpdate(jid, setting)` | `'announcement'` (only admins send), `'not_announcement'`, `'locked'` (only admins edit info), `'unlocked'` |
| `groupMemberAddMode(jid, mode)` | `'admin_add'` or `'all_member_add'` |
| `groupJoinApprovalMode(jid, mode)` | `'on'` or `'off'` |

All need admin rights; the server answers 403 otherwise.

## Communities

A community is a parent group that links groups together and has an announcement group. The community methods take the community's jid and mirror the group methods:

| Method | Behaviour |
| --- | --- |
| `communityMetadata(jid)` | `GroupMetadata` with `isCommunity: true`; the server may answer with a `<community>` or a `<group>` node, both are read |
| `communityFetchAllParticipating()` | `{ [jid]: GroupMetadata }` of the communities you belong to; emits `groups.update` |
| `communityCreate(subject, description?)` | Creates a community with a general chat; returns its metadata, or `null` when the server does not return it |
| `communityCreateGroup(subject, participants, communityJid)` | Creates a group inside the community; returns its metadata or `null` |
| `communityLinkGroup(groupJid, communityJid)`, `communityUnlinkGroup(groupJid, communityJid)` | Adds or removes an existing group |
| `communityFetchLinkedGroups(jid)` | `{ communityJid, isCommunity, linkedGroups: [{ id, subject, creation, owner, size }] }`; `jid` may be the community or one of its groups |
| `communityLeave(jid)` | Leaves the community |
| `communityUpdateSubject(jid, subject)`, `communityUpdateDescription(jid, description?)` | As for groups |
| `communityParticipantsUpdate(jid, participants, action)` | As for groups; `'remove'` also removes them from the linked groups |
| `communityRequestParticipantsList(jid)`, `communityRequestParticipantsUpdate(jid, participants, action)` | As for groups |
| `communityInviteCode(jid)`, `communityRevokeInvite(jid)`, `communityAcceptInvite(code)`, `communityGetInviteInfo(code)` | As for groups |
| `communityRevokeInviteV4(jid, invitedJid)`, `communityAcceptInviteV4(key, inviteMessage)` | As for groups |
| `communityToggleEphemeral(jid, seconds)`, `communitySettingUpdate(jid, setting)`, `communityMemberAddMode(jid, mode)` | As for groups |
| `communityJoinApprovalMode(jid, mode)` | `'on'` or `'off'` for joining the community |

The README section [Community API](../../README.md#community-api) has more examples.

## LID and phone number pairs

WhatsApp names a user by phone number (`@s.whatsapp.net`) or by LID (`@lid`). The socket stores each pair it learns in `signalRepository.lidMapping` and emits `lid-mapping.update`; these helpers find the pairs.

| Function | Returns |
| --- | --- |
| `collectLidPnPairs(candidates)` | Valid `{ lid, pn }` pairs, without device parts and duplicates; a pair given in either order is accepted |
| `getGroupMetadataLidPnPairs(metadata)` | The pairs a `GroupMetadata` names |
| `getGroupNotificationLidPnPairs(node)` | The pairs a `w:gp2` notification names (`participant` and `participant_pn`, each participant's `phone_number` or `lid`) |

```js
getGroupMetadataLidPnPairs(await sock.groupMetadata(jid)) // [{ lid: '1000…@lid', pn: '2126…@s.whatsapp.net' }, …]
```


## Unified linked identity resolver

Use `sock.resolveIdentity(target, message?)` to resolve the identity fields currently known by the socket. The target can be a PN/LID JID, international phone number, contact or group-participant object, a mention token from a message, or a message itself.

```js
const identity = await sock.resolveIdentity(message.key.participant, message)
// {
//   id, jid, phoneNumber, lid, username, name, notify,
//   verifiedName, imgUrl, status, admin, isAdmin, isSuperAdmin, source
// }
```

The resolver uses the stored bidirectional LID/PN mapping and metadata supplied with the input/message. Fields WhatsApp has not provided remain `undefined`; an unknown LID is returned as-is and is never assigned a guessed phone number. Existing `sock.findUserId(...)` remains available with its original `{ phoneNumber, lid }` return shape.
