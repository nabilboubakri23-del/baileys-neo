// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Sticker pack messages: converts stickers to WebP, zips them with the tray icon,
 * uploads the pack (encrypted, or raw for channels) and its thumbnail.
 *
 * Content shape is what makeStickerPack() returns:
 *   { stickerPack: { name, publisher, description, packId?, stickers: [{ sticker, emojis, accessibilityLabel, isLottie? }], cover } }
 */
import { Rift } from '../Rift/index.js';
import { promises as fs } from 'fs';
import { proto } from '#vendor/protococktail';
import { isJidNewsletter } from '../WABinary/index.js';
import { sha256 } from './crypto.js';
import { generateMessageIDV2, unixTimestampSeconds } from './generics.js';
import { getImageProcessingLibrary } from './media-image.js';
import { encryptedStream, getRawMediaUploadData, getStream, toBuffer } from './messages-media.js';
import { createZip } from './zip.js';

export const STICKER_PACK_MAX_STICKERS = 60;
const MAX_STICKER_BYTES = 1024 * 1024;
const THUMBNAIL_SIZE = 252;

/** RIFF....WEBP */
export const isWebP = (buffer) => buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';

/** Animated WebP: VP8X chunk with the animation flag, or an ANIM chunk. */
export const isAnimatedWebP = (buffer) => {
    if (!isWebP(buffer)) return false;
    if (buffer.toString('ascii', 12, 16) === 'VP8X' && (buffer[20] & 0x02)) return true;
    return buffer.includes(Buffer.from('ANIM'));
};

const readMedia = async (media) => {
    if (Buffer.isBuffer(media)) return media;
    const { stream } = await getStream(media);
    return toBuffer(stream);
};

const toWebP = async (buffer) => {
    if (isWebP(buffer)) return buffer;
    const lib = await getImageProcessingLibrary();
    if (lib.sharp) {
        return lib.sharp.default(buffer).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 80 }).toBuffer();
    }
    if (lib.image) {
        return new lib.image.Transformer(buffer).resize(512, 512, lib.image.ResizeFilterType.Lanczos3, lib.image.ResizeFit.Inside).webp(80);
    }
    throw new Rift('DEPENDENCY_MISSING', 'Converting stickers to WebP needs sharp or @napi-rs/image (or pass WebP stickers)', { operation: 'makeStickerPack' });
};

const toThumbnail = async (buffer) => {
    const lib = await getImageProcessingLibrary();
    if (lib.sharp) return lib.sharp.default(buffer).resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE).jpeg().toBuffer();
    if (lib.image) return new lib.image.Transformer(buffer).resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE).jpeg();
    const image = await lib.jimp.Jimp.read(buffer);
    return image.resize({ w: THUMBNAIL_SIZE, h: THUMBNAIL_SIZE }).getBuffer('image/jpeg');
};

const uploadFile = async (buffer, mediaType, { isNewsletter, mediaKey, options }) => {
    const prepared = isNewsletter
        ? await getRawMediaUploadData(buffer, mediaType, options.logger)
        : await encryptedStream(buffer, mediaType, { logger: options.logger, opts: options.options, mediaKey });
    const path = prepared.encFilePath || prepared.filePath;
    try {
        const result = await options.upload(path, {
            fileEncSha256B64: (prepared.fileEncSha256 || prepared.fileSha256).toString('base64'),
            mediaType,
            timeoutMs: options.mediaUploadTimeoutMs,
            newsletter: isNewsletter
        });
        return { ...prepared, result };
    }
    finally {
        await fs.unlink(path).catch(() => options.logger?.warn('failed to remove temporary sticker pack file'));
    }
};

/**
 * Build a stickerPackMessage.
 * @param {object} pack the `stickerPack` field of makeStickerPack()
 * @param {{ upload: Function, jid?: string, logger?: object, options?: object, mediaUploadTimeoutMs?: number }} options
 */
export const prepareStickerPackMessage = async (pack, options) => {
    const { name, publisher = '', description = '', packId, stickers = [], cover } = pack || {};
    if (!name) throw new Rift('INVALID_ARGUMENT', 'Sticker pack needs a name', { operation: 'prepareStickerPackMessage' });
    if (!stickers.length) throw new Rift('INVALID_ARGUMENT', 'Sticker pack needs at least one sticker', { operation: 'prepareStickerPackMessage' });
    if (stickers.length > STICKER_PACK_MAX_STICKERS) {
        throw new Rift('INVALID_ARGUMENT', `Sticker pack holds at most ${STICKER_PACK_MAX_STICKERS} stickers`, { operation: 'prepareStickerPackMessage' });
    }
    const isNewsletter = !!options.jid && isJidNewsletter(options.jid);
    const stickerPackId = packId || generateMessageIDV2();

    const files = [];
    const metadata = [];
    await Promise.all(stickers.map(async (entry, index) => {
        const source = await readMedia(entry.sticker ?? entry.data);
        const webp = await toWebP(source);
        if (webp.length > MAX_STICKER_BYTES) {
            throw new Rift('INVALID_ARGUMENT', `Sticker ${index} is larger than 1 MB`, { operation: 'prepareStickerPackMessage' });
        }
        const fileName = `${sha256(webp).toString('base64').replace(/\//g, '-')}.webp`;
        files[index] = { name: fileName, data: webp };
        metadata[index] = {
            fileName,
            mimetype: 'image/webp',
            isAnimated: isAnimatedWebP(webp),
            isLottie: !!entry.isLottie,
            emojis: entry.emojis?.length ? entry.emojis : ['✨'],
            accessibilityLabel: entry.accessibilityLabel || ''
        };
    }));

    const coverSource = await readMedia(cover ?? stickers[0].sticker ?? stickers[0].data);
    const trayIconFileName = `${stickerPackId}.webp`;
    files.push({ name: trayIconFileName, data: await toWebP(coverSource) });

    const zip = createZip(files);
    const packUpload = await uploadFile(zip, 'sticker-pack', { isNewsletter, options });
    const message = {
        stickerPackId,
        name,
        publisher,
        packDescription: description,
        stickerPackOrigin: proto.Message.StickerPackMessage.StickerPackOrigin.USER_CREATED,
        stickerPackSize: zip.length,
        stickers: metadata,
        fileSha256: packUpload.fileSha256,
        fileEncSha256: packUpload.fileEncSha256,
        mediaKey: packUpload.mediaKey,
        directPath: packUpload.result.directPath,
        fileLength: packUpload.fileLength,
        mediaKeyTimestamp: unixTimestampSeconds(),
        trayIconFileName
    };

    // The thumbnail is optional: WhatsApp shows the pack without it.
    try {
        const thumbnail = await toThumbnail(coverSource);
        const thumbUpload = await uploadFile(thumbnail, 'thumbnail-sticker-pack', { isNewsletter, mediaKey: packUpload.mediaKey, options });
        Object.assign(message, {
            thumbnailDirectPath: thumbUpload.result.directPath,
            thumbnailSha256: thumbUpload.fileSha256,
            thumbnailEncSha256: thumbUpload.fileEncSha256,
            thumbnailHeight: THUMBNAIL_SIZE,
            thumbnailWidth: THUMBNAIL_SIZE,
            imageDataHash: sha256(thumbnail).toString('base64')
        });
    }
    catch (error) {
        options.logger?.warn({ trace: error?.stack }, 'sticker pack thumbnail failed');
    }

    return { stickerPackMessage: proto.Message.StickerPackMessage.fromObject(message) };
};
