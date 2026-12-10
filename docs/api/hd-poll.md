# HD dual upload and image polls

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

An HD message is the same picture or video sent twice: the standard copy first, then a second copy
linked to it with the HD association, so a client that understands the association shows the sharp
one and every other client shows the first. An image poll is a poll whose options carry pictures,
each picture linked back to the poll with the `MEDIA_POLL` association.

These four helpers do that work. `sendMessage` already understands `content.association = { type,
parent }` (`HD`, `HD_IMAGE_DUAL_UPLOAD`, `HD_VIDEO_DUAL_UPLOAD`, `HEVC_VIDEO_DUAL_UPLOAD`,
`MEDIA_POLL`, `MEDIA_ALBUM`); the helpers add the hashing, the two-step order and the events.

| Export | Kind |
| --- | --- |
| `sendHDMedia` | helper |
| `sendImagePoll` | helper |
| `buildImagePollContent` | helper |
| `hashPollOptionImage` | helper |

## `hashPollOptionImage(optionName, imageFileSha256)`

Returns the 32-byte digest WhatsApp matches an option picture against:
`sha256(hex(sha256(optionName)) + base64(fileSha256))`. `imageFileSha256` is the raw file digest, as
a `Buffer` or `Uint8Array` of 32 bytes.

Errors: `INVALID_ARGUMENT` with `field: 'optionName'` or `field: 'imageFileSha256'`.

## `buildImagePollContent(spec)`

`spec`: `name`, `options` (at least two, each `{ text, imageSha256 }`), optional `selectableCount`
(default 1, never more than the option count), `toAnnouncementGroup`, `messageSecret` (32 random
bytes are generated when absent). Returns `{ poll: { name, values, selectableCount, contentType:
'IMAGE', optionImageHashes, toAnnouncementGroup, messageSecret } }`, ready for `sendMessage`.

Errors: `INVALID_ARGUMENT` with `field` `name`, `options`, `options[i].text` or `selectableCount`.

## `sendHDMedia(sock, jid, content, options?)`

`content` carries exactly one of `image` or `video`, an optional `caption`, an optional `hd` source
(the standard source is reused when absent), and an optional `parent` key to skip the first send.
Returns `{ parent, hd }`. Emits `association.hd.sent` with `{ jid, parentKey, hdKey, mediaType }`.

Errors: `INVALID_ARGUMENT` with `field` `jid`, `content` or `parent`, and when both or neither of
`image` and `video` are given.

## `sendImagePoll(sock, jid, spec, options?)`

`spec`: `name`, `options` (each `{ text, image }`, with `imageSha256` when `image` is a URL or
stream), optional `selectableCount`, `toAnnouncementGroup`, `delayMs` (default 200 ms between option
images). Sends the poll, then one associated picture per option. Returns `{ poll, options }`. Emits
`image-poll.option.sent` per picture and `image-poll.sent` at the end.

Errors: `INVALID_ARGUMENT` with `field` `jid`, `options`, `options[i].text`, `options[i].image` or
`options[i].imageSha256`.
