# Media

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Uploading, downloading and preparing media: the media connection, the unified media engine, thumbnails and image backends, FFmpeg, audio metadata, sticker packs, sound stickers and link previews. The APIs on this page are covered by `test/media-api.test.mjs`, `test/media-engine.test.mjs`, `test/media-image.test.mjs`, `test/ffmpeg.test.mjs`, `test/library-fixes.test.mjs` and `test/sound-sticker.test.mjs`. Errors are Rift errors with a stable code and retry advice; see [Errors](errors.md).

- [Media connection](#media-connection): `refreshMediaConn`, `getMediaHost`, `getMediaUrl`, `waUploadToServer`, `getWAUploadToServer`, `isWhatsAppMediaHost`
- [Preparing and downloading](#preparing-and-downloading): `prepareWAMessageMedia`, `downloadMediaMessage`, `downloadContentFromMessage`, `updateMediaMessage`, `assertMediaContent`, `extensionForMediaMessage`
- [Media engine](#media-engine): `createMediaEngine`, `createMediaEngineFromSocket`, `detectMediaType`, `detectMessageMediaType`, `normalizeMediaContent`, `describeMediaSource`, `toMediaSource`, `MEDIA_ENGINE_TYPES`, `ALBUM_MEDIA_TYPES`, `DEFAULT_MAX_ALBUM_ITEMS`
- [Images](#images): `extractImageThumb`, `generateThumbnail`, `generateProfilePicture`, `setImageProcessingLibrary`, `getImageProcessingLibrary`, `getImageProcessingLibraryName`, `IMAGE_PROCESSING_LIBRARIES`
- [Video, audio and FFmpeg](#video-audio-and-ffmpeg): `runFFmpeg`, `FFMPEG_TIMEOUT_MS`, `extractVideoThumb`, `getAudioDuration`, `getAudioWaveform`
- [Stickers](#stickers): `makeStickerPack`, `prepareStickerPackMessage`, `STICKER_PACK_MAX_STICKERS`, `isWebP`, `isAnimatedWebP`, `buildSoundStickerContent`, `extractSoundStickerSpec`, `getSoundStickerAudio`, `isSoundSticker`, `isPremiumSticker`, `SOUND_STICKER_MAX_SECONDS`
- [Link previews](#link-previews): `extractUrlFromText`, `getUrlInfo`, `generateLinkPreviewIfRequired`, `assertPublicHttpUrl`

## Media connection

| API | Returns |
| --- | --- |
| `refreshMediaConn(force?)` | `{ hosts: [{ hostname, maxContentLengthBytes }], auth, ttl, fetchDate }`, the upload credentials for this connection. Cached for `ttl` seconds; `force` fetches again. The cache is dropped when the connection ends |
| `getMediaHost()` | The media host WhatsApp assigned this connection (`mmg.whatsapp.net` until the first media connection) |
| `getMediaUrl(directPath)` | The https URL of a `directPath` on that host. Throws 400 for a path that is not a path |
| `waUploadToServer(path, { mediaType, fileEncSha256B64, timeoutMs })` | `{ mediaUrl, directPath, handle? }`; the socket's upload function |
| `getWAUploadToServer(config, refreshMediaConn)` | Builds an upload function like the socket's |
| `isWhatsAppMediaHost(host)` | Whether a host is a WhatsApp media host (`*.whatsapp.net`, not the `a.whatsapp.net` placeholder) |

## Preparing and downloading

### `prepareWAMessageMedia(content, options)`

Encrypts the media in `content` (`{ image | video | audio | sticker | document: buffer | stream | { url }, mimetype?, fileName?, … }`), uploads it with `options.upload` and returns the `proto.Message` (`{ imageMessage }` …). A channel jid in `options.jid` uploads unencrypted, as channels require. A document without a name is called `file`; the mimetype defaults by type. Throws 400 when `content` holds no media.

### `downloadMediaMessage(message, type, options, ctx?)`

The decrypted media of a received message, as a `'buffer'` or a `'stream'`. With `ctx.reuploadRequest` (for example `sock.updateMediaMessage`), media that expired on the server (404, 410) is re-requested from the sender's phone and downloaded again.

### `downloadContentFromMessage(media, type, options?)`

The decrypted stream of one media content (`{ mediaKey, directPath, url }`). Only https URLs on WhatsApp media hosts are fetched: the URL and path come from the sender, so anything else throws 400 rather than reaching another server. `options.startByte` and `endByte` read a range.

### `updateMediaMessage(message)`

Asks the sender's phone to upload expired media again and returns the message with its new `directPath` and `url`. Throws with the status the phone reports (404 when it no longer has the media).

### `assertMediaContent(content)` and `extensionForMediaMessage(content)`

`assertMediaContent` returns the media content (image, video, audio, document or sticker) inside wrappers, or throws 400. `extensionForMediaMessage` returns the file extension from the mimetype without a dot (`'jpeg'`, `'mp4'`, `'ogg'`); `'jpeg'` for location and product thumbnails; `undefined` without a mimetype.

## Media engine

`createMediaEngineFromSocket(sock, options)` and `createMediaEngine({ upload, reupload, send, … })` build the engine described in the README under [Unified Media Engine](../../README.md#unified-media-engine): validation, ordered albums with bounded concurrency, downloads that recover expired media, rehosting and lifecycle hooks.

| API | Meaning |
| --- | --- |
| `detectMediaType(content)` | `'image'`, `'video'`, `'audio'`, `'sticker'` or `'document'` for sendable content |
| `detectMessageMediaType(message)` | The same for a received message, through wrappers |
| `normalizeMediaContent(content)` | The engine's `{ type, source }` shape converted to the classic shape |
| `describeMediaSource(source)` | A loggable description: `{ kind: 'buffer', size }`, `{ kind: 'remote', url }` … |
| `toMediaSource(value)` | A string URL, path, buffer or stream as a media source |
| `MEDIA_ENGINE_TYPES` | `['image', 'video', 'audio', 'sticker', 'document']` |
| `ALBUM_MEDIA_TYPES` | `['image', 'video']` |
| `DEFAULT_MAX_ALBUM_ITEMS` | `30` |

Engine errors: 400 for invalid content or albums (fewer than 2 or more than `DEFAULT_MAX_ALBUM_ITEMS` items, or a type other than image and video), 404 for a missing file, 413 for media over a limit, 428 for an action the engine was built without (`send`, `reupload`).

## Images

Thumbnails and profile pictures need one image library: `sharp`, `@napi-rs/image` or `jimp`, the first one installed (see the README under [Image Processing](../../README.md#image-processing)).

| API | Meaning |
| --- | --- |
| `extractImageThumb(image, width?)` | `{ buffer, original: { width, height } }`: a JPEG thumbnail (32 px wide by default) |
| `generateThumbnail(file, mediaType, options)` | The thumbnail `sendMessage` attaches to an image or video |
| `generateProfilePicture(image, { width, height }?)` | `{ img }`: a JPEG cropped to cover 640 × 640 by default |
| `setImageProcessingLibrary(name)` | Forces `'sharp'`, `'@napi-rs/image'` (or `'napi'`) or `'jimp'`; `null` returns to automatic. An unknown name throws 400; a library that is not installed throws 501 when it is first needed |
| `getImageProcessingLibrary()`, `getImageProcessingLibraryName()` | The loaded library and its name |
| `IMAGE_PROCESSING_LIBRARIES` | `['sharp', '@napi-rs/image', 'jimp']`, in the order they are tried |

## Video, audio and FFmpeg

| API | Meaning |
| --- | --- |
| `runFFmpeg(args, { input, timeoutMs, signal, ffmpegPath })` | Runs FFmpeg without a shell and returns its stdout as a Buffer. Times out after `timeoutMs`, can be cancelled with `signal` (499); a time-out is 408; a failure (500) carries the exit code and the end of FFmpeg's log; a missing binary is 501 |
| `FFMPEG_TIMEOUT_MS` | `30000`, the default time limit |
| `extractVideoThumb(path, time?, size?)` | A JPEG frame from a video |
| `getAudioDuration(audio)` | The duration in seconds of a buffer, path or stream |
| `getAudioWaveform(audio, logger?)` | The 64 values from 0 to 100 WhatsApp draws on a voice note. Decodes with the optional `audio-decode` package when it is installed, otherwise with FFmpeg; `undefined` (logged at debug level) when neither can decode the audio |

`sendMessage` fills `seconds` and, for voice notes (`ptt: true`), `waveform` with these.

## Stickers

| API | Meaning |
| --- | --- |
| `makeStickerPack({ name, publisher, stickers, cover? })` | Content for `sendMessage` that sends a sticker pack; see the README under [Sticker Pack](../../README.md#sticker-pack) |
| `prepareStickerPackMessage(pack, options)` | Builds and uploads the pack's zip and returns the `stickerPackMessage` |
| `STICKER_PACK_MAX_STICKERS` | `60` |
| `isWebP(buffer)`, `isAnimatedWebP(buffer)` | Whether a buffer is WebP, and animated WebP |

A pack with no stickers, more than 60, or a sticker over 1 MB throws 400.

### Sound stickers and premium metadata

A sound sticker is a sticker that carries an audio track. On the wire it rides in `audioStickerMessage` (field 134), a `FutureProofMessage` whose inner `stickerMessage` holds the sticker fields plus an `audioMessage`.

| API | Meaning |
| --- | --- |
| `SOUND_STICKER_MAX_SECONDS` | `10`; the longest audio WhatsApp accepts on a sound sticker |
| `buildSoundStickerContent({ stickerMessage, audioMessage, premium?, emojis?, accessibilityLabel? })` | Wraps an already prepared `stickerMessage` and `audioMessage` in the `audioStickerMessage` envelope. `premium` accepts `1`/`0` or a boolean; `emojis` accepts one string or a list and is joined, because the wire field is a single string. Missing parts throw 400 |
| `extractSoundStickerSpec(content)` | Reads `{ soundSticker: { sticker, audio, premium?, emojis?, accessibilityLabel?, seconds?, mimetype?, audioMimetype? } }` into a plain spec. A `soundSticker` that is not an object, or has no `sticker` or `audio`, throws 400 |
| `isSoundSticker(message)` | Whether a raw or unwrapped message is a sound sticker |
| `getSoundStickerAudio(message)` | The embedded `AudioMessage`, or `undefined` |
| `isPremiumSticker(messageOrSticker)` | Whether the sticker carries the premium flag (official or store pack) |

To send one, pass the spec to `sendMessage`:

```js
await sock.sendMessage(jid, {
    soundSticker: { sticker: webpBuffer, audio: oggBuffer, premium: true, emojis: ['🔥'], seconds: 3 }
})
```

`generateWAMessageContent` uploads the sticker and the audio, then builds the `audioStickerMessage` envelope. Only the explicit `soundSticker` key takes that path: a plain `{ sticker, audio }` content keeps its usual meaning, one media message. Premium metadata also rides on an ordinary sticker send (`{ sticker, premium: 1, emojis: '✨', accessibilityLabel: 'spark' }`), since `stickerMessage` carries the `premium`, `emojis` and `accessibilityLabel` fields. Incoming sound stickers are peeled by `unwrapMessage`, so the sticker type and its media are readable like any other sticker.

The wire shape is checked against the bundled proto and the built content is round-tripped through protobuf in `test/sound-sticker.test.mjs`; whether WhatsApp's server accepts the envelope is not something a test can establish.

## Link previews

| API | Meaning |
| --- | --- |
| `extractUrlFromText(text)` | The first URL in a text, or `undefined` |
| `getUrlInfo(url, options?)` | `{ 'canonical-url', 'matched-text', title, description, jpegThumbnail, highQualityThumbnail? }`, or `undefined` for a page without a title or an empty text. Needs the optional `link-preview-js` package (501 without it) |
| `generateLinkPreviewIfRequired(text, getUrlInfo, logger?)` | Runs `getUrlInfo` on the first URL of `text`; a failure is logged and gives `undefined` |
| `assertPublicHttpUrl(url)` | The first address `url` resolves to. Throws 400 for a URL that is not http(s) and 403 when any address is private, loopback or link-local |

Every request a preview makes, redirects and the preview image included, goes through `assertPublicHttpUrl`, so a message cannot make the bot fetch a service on its own network.
