// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
const DEFAULT_EMOJIS = [
    '😀', '😂', '😍', '🔥', '👍',
    '🎉', '😎', '🤩', '💯', '🥳',
];

const normalizeSticker = (entry, index) => {
    if (
        Buffer.isBuffer(entry) ||
        (entry && typeof entry === 'object' && 'url' in entry && !('sticker' in entry))
    ) {
        return {
            sticker: entry,
            emojis: [DEFAULT_EMOJIS[index % DEFAULT_EMOJIS.length]],
            accessibilityLabel: '',
        };
    }
    return {
        sticker: entry.sticker || entry.data,
        emojis: entry.emojis || [DEFAULT_EMOJIS[index % DEFAULT_EMOJIS.length]],
        accessibilityLabel: entry.accessibilityLabel || '',
    };
};

export const makeStickerPack = ({
    name,
    publisher = '',
    description = '',
    packId,
    stickers = [],
    cover,
    contextInfo,
} = {}) => {
    if (!name) throw new Rift('INVALID_ARGUMENT', 'makeStickerPack: name is required', { operation: 'makeStickerPack', field: 'name' });
    if (!stickers.length) throw new Rift('INVALID_ARGUMENT', 'makeStickerPack: at least one sticker is required', { operation: 'makeStickerPack' });

    const normalizedStickers = stickers.map(normalizeSticker);
    const resolvedCover = cover ?? normalizedStickers[0].sticker;

    return {
        stickerPack: {
            name,
            publisher,
            description,
            ...(packId ? { packId } : {}),
            stickers: normalizedStickers,
            cover: resolvedCover,
        },
        ...(contextInfo ? { contextInfo } : {}),
    };
};
