// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: carousel spec (cards with header media, body, footer and buttons).
 */
import { fail, isPlainObject, nonEmptyString, optionalString, requireArray, requireString, toMediaSource, mediaOf, headerMedia, validateButtons, validateSections, vcardOf, LIMITS, MEDIA_TYPES } from './shared.js';
import { toNativeFlowButton } from '../Utils/native-flow-buttons.js';

export const CARD_SPECS = {
    carousel: spec => {
        const cards = requireArray(spec, 'cards', 1, LIMITS.cards).map((card, index) => {
            const where = `carousel: card ${index}`;
            if (!isPlainObject(card)) fail(`${where} must be an object`);
            const media = headerMedia(card, where);
            const header = { title: card.title ?? '' };
            if (media.image) header.imageMessage = media.image;
            if (media.video) header.videoMessage = media.video;
            if (media.document) header.documentMessage = media.document;
            const buttons = validateButtons(card.buttons ?? [], where);
            return {
                header,
                body: { text: card.body ?? '' },
                footer: { text: card.footer ?? '' },
                ...(buttons.length ? { nativeFlowMessage: { buttons: buttons.map(toNativeFlowButton) } } : {})
            };
        });
        return {
            interactiveMessage: {
                body: { text: spec.body ?? spec.text ?? '' },
                footer: { text: spec.footer ?? '' },
                header: { title: spec.title ?? '', hasMediaAttachment: false },
                carouselMessage: { cards }
            }
        };
    }
};
