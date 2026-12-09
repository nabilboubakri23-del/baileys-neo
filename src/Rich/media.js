// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: media specs (image, video, audio, document, sticker, album).
 */
import { fail, isPlainObject, nonEmptyString, optionalString, requireArray, requireString, toMediaSource, mediaOf, headerMedia, validateButtons, validateSections, vcardOf, LIMITS, MEDIA_TYPES } from './shared.js';

export const MEDIA_SPECS = {
    ...Object.fromEntries(MEDIA_TYPES.map(kind => [kind, spec => {
        const content = { [kind]: mediaOf(spec, kind) };
        const caption = optionalString(spec, 'caption');
        if (caption !== undefined && kind !== 'audio' && kind !== 'sticker') content.caption = caption;
        if (spec.mimetype) content.mimetype = spec.mimetype;
        if (kind === 'document') {
            content.mimetype = spec.mimetype || 'application/octet-stream';
            if (spec.fileName) content.fileName = spec.fileName;
        }
        if (kind === 'audio' && spec.ptt) content.ptt = true;
        if (kind === 'video' && spec.gif) content.gifPlayback = true;
        if (kind === 'video' && spec.ptv) content.ptv = true;
        if ((kind === 'image' || kind === 'video' || kind === 'audio') && spec.viewOnce) content.viewOnce = true;
        return content;
    }])),

    album: spec => {
        const album = requireArray(spec, 'items', 2, LIMITS.albumItems).map((item, index) => {
            if (!isPlainObject(item) || (item.type !== 'image' && item.type !== 'video')) fail(`album: item ${index} needs type "image" or "video"`);
            const entry = { [item.type]: mediaOf(item, `album: item ${index}`) };
            if (item.caption) entry.caption = item.caption;
            return entry;
        });
        return { album };
    }
};
