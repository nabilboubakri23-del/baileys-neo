/**
 * Baileys-Neo Message Aliases.
 *
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 * Other Baileys forks name some contents differently. These aliases are translated to the
 * Baileys-Neo shape before a message is built, so code written for those forks keeps working:
 *
 *   { keep: key, type: 1 | 2 }                       -> { keepInChat: key, undo: type === 2 }
 *   { paymentInviteServiceType: 3 }                  -> { paymentInvite: { service: 3 } }
 *   { image | document, invoiceNote }                -> { invoice: { note, attachment } }
 *   { text, requestPaymentFrom }                     -> { requestPaymentMessage: { note, from } }
 *   { flowReply: { name, paramsJson, text, format } } -> accepted by buildFlowReply as is
 *
 * Content that uses none of these names is returned unchanged (same object).
 */

/** Alias names this module understands. */
export const MESSAGE_ALIASES = Object.freeze(['keep', 'paymentInviteServiceType', 'invoiceNote', 'requestPaymentFrom']);

const omit = (object, keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

/** Translate alias names to the Baileys-Neo content shape. */
export const normalizeMessageAliases = (content) => {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
        return content;
    }
    if (content.keep && !content.keepInChat) {
        return { ...omit(content, ['keep', 'type']), keepInChat: content.keep, undo: content.type === 2 };
    }
    if (content.paymentInviteServiceType !== undefined && !content.paymentInvite) {
        return { ...omit(content, ['paymentInviteServiceType']), paymentInvite: { service: content.paymentInviteServiceType } };
    }
    if (content.invoiceNote !== undefined && !content.invoice) {
        const isPdf = !!content.document;
        const attachment = content.document ?? content.image;
        return {
            ...omit(content, ['invoiceNote', 'image', 'document', 'mimetype', 'caption']),
            invoice: {
                note: content.invoiceNote,
                ...(attachment ? { attachment, attachmentType: isPdf ? 'pdf' : 'image' } : {}),
                ...(content.mimetype ? { mimetype: content.mimetype } : {})
            }
        };
    }
    if (content.requestPaymentFrom && !content.requestPaymentMessage) {
        return {
            ...omit(content, ['requestPaymentFrom', 'text', 'amount', 'currency', 'expiry']),
            requestPaymentMessage: {
                from: content.requestPaymentFrom,
                ...(content.text ? { note: content.text } : {}),
                ...(content.amount !== undefined ? { amount: content.amount } : {}),
                ...(content.currency ? { currency: content.currency } : {}),
                ...(content.expiry !== undefined ? { expiry: content.expiry } : {})
            }
        };
    }
    return content;
};
