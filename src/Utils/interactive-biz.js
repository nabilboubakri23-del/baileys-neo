// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Which <biz> node an outgoing message needs. WhatsApp clients ignore interactive messages
// (native flow buttons, carousels, lists, reply buttons) sent without it.
// Found by the live check (2026-12-08): carousels reached the receiver as interactiveMessage
// but were not displayed on Android, because no <biz> node was attached to them.
import { normalizeMessageContent } from './messages.js';
/** Native flow button names that map to an order or payment flow node. */
export const NATIVE_FLOW_BUTTON_MAP = Object.freeze({
    review_and_pay: 'order_details',
    review_order: 'order_status',
    payment_info: 'payment_info',
    payment_status: 'payment_status',
    payment_method: 'payment_method'
});
/**
 * The biz node type for a message, or null when it needs none.
 * @param {object} message WAMessage content (wrappers such as viewOnceMessage are unwrapped)
 * @returns {'list' | 'buttons' | 'interactive' | string | null}
 */
export const getInteractiveBizType = (message) => {
    const msg = normalizeMessageContent(message) || message;
    if (msg?.buttonsMessage || msg?.listMessage) {
        return msg.listMessage ? 'list' : 'buttons';
    }
    const inner = msg?.viewOnceMessage?.message || msg?.viewOnceMessageV2?.message;
    const im = inner?.interactiveMessage || msg?.interactiveMessage || msg?.templateMessage?.interactiveMessageTemplate;
    // a carousel is a native flow message whose buttons live on its cards
    if (im?.carouselMessage) {
        const name = im.carouselMessage.cards?.[0]?.nativeFlowMessage?.buttons?.[0]?.name;
        return Object.hasOwn(NATIVE_FLOW_BUTTON_MAP, name ?? '') ? NATIVE_FLOW_BUTTON_MAP[name] : 'interactive';
    }
    if (!im?.nativeFlowMessage) {
        return null;
    }
    const name = im.nativeFlowMessage.buttons?.[0]?.name;
    return Object.hasOwn(NATIVE_FLOW_BUTTON_MAP, name ?? '') ? NATIVE_FLOW_BUTTON_MAP[name] : 'interactive';
};
/**
 * Indexes of carousel cards without an image or video header.
 * Live check (2026-12-08, Android): a carousel whose cards have no media header is delivered
 * but shown as an empty bubble; cards with image headers are displayed and their buttons work.
 * @param {Array<object>} cards carousel cards as passed to sendMessage
 * @returns {number[]}
 */
export const getCarouselCardsWithoutMedia = (cards) => {
    if (!Array.isArray(cards)) {
        return [];
    }
    const missing = [];
    cards.forEach((card, index) => {
        const header = card?.header;
        if (!header?.imageMessage && !header?.videoMessage) {
            missing.push(index);
        }
    });
    return missing;
};
