/**
 * Baileys-Neo Payment Invitation and Invoice messages.
 *
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 *   await sock.sendMessage(jid, { paymentInvite: { service: 'UPI', expiry: 86400 } })
 *   await sock.sendMessage(jid, { invoice: { note: 'Order #123', token: 'INV-123', attachment: pdfBuffer, attachmentType: 'pdf' } })
 *
 * Compatibility: WhatsApp renders these only on accounts where its payments service is
 * active (UPI in India, PIX in Brazil). Other clients receive them but show an
 * "unsupported message" placeholder. `getPaymentSupport()` documents the known matrix;
 * verify on the target accounts before relying on them in production.
 */
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';

export const PaymentServiceType = proto.Message.PaymentInviteMessage.ServiceType;
export const PaymentInviteType = proto.Message.PaymentInviteMessage.InviteType;
export const InvoiceAttachmentType = proto.Message.InvoiceMessage.AttachmentType;

/** Known WhatsApp payment services and where they render. Informational, not enforced. */
export const PAYMENT_SERVICES = Object.freeze({
    UPI: Object.freeze({ type: PaymentServiceType.UPI, regions: Object.freeze(['IN']), currency: 'INR', status: 'active' }),
    PIX: Object.freeze({ type: PaymentServiceType.PIX, regions: Object.freeze(['BR']), currency: 'BRL', status: 'active' }),
    FBPAY: Object.freeze({ type: PaymentServiceType.FBPAY, regions: Object.freeze([]), currency: undefined, status: 'legacy' }),
    NOVI: Object.freeze({ type: PaymentServiceType.NOVI, regions: Object.freeze([]), currency: undefined, status: 'discontinued' })
});

const enumValue = (enumObject, value, field, fallback) => {
    if (value === undefined || value === null) {
        return fallback;
    }
    if (typeof value === 'number' && Object.values(enumObject).includes(value)) {
        return value;
    }
    const named = typeof value === 'string' ? enumObject[value.toUpperCase()] : undefined;
    if (named === undefined) {
        throw new Rift('INVALID_ARGUMENT', `${field} must be one of ${Object.keys(enumObject).join(', ')}`, { field, operation: field.startsWith('paymentInvite.') ? 'buildPaymentInviteMessage' : field.startsWith('invoice.') ? 'buildInvoiceMessage' : 'getPaymentSupport' });
    }
    return named;
};

/**
 * Support information for a payment service, by name or enum value.
 * @param {keyof typeof PAYMENT_SERVICES | number} service
 */
export const getPaymentSupport = (service) => {
    const type = enumValue(PaymentServiceType, service, 'service', PaymentServiceType.UNKNOWN);
    const name = Object.keys(PAYMENT_SERVICES).find(key => PAYMENT_SERVICES[key].type === type);
    return name ? { name, ...PAYMENT_SERVICES[name] } : { name: 'UNKNOWN', type, regions: [], currency: undefined, status: 'unknown' };
};

/**
 * Build a `paymentInviteMessage`.
 * `expiry` is seconds from now; `expiryTimestamp` is an absolute unix time in seconds.
 */
export const buildPaymentInviteMessage = (invite = {}) => {
    const serviceType = enumValue(PaymentServiceType, invite.service ?? invite.serviceType, 'paymentInvite.service', PaymentServiceType.UPI);
    const inviteType = enumValue(PaymentInviteType, invite.inviteType, 'paymentInvite.inviteType', PaymentInviteType.DEFAULT);
    let expiryTimestamp = invite.expiryTimestamp;
    if (expiryTimestamp === undefined && invite.expiry !== undefined) {
        if (!Number.isFinite(invite.expiry) || invite.expiry <= 0) {
            throw new Rift('INVALID_ARGUMENT', 'paymentInvite.expiry must be a positive number of seconds', { operation: 'buildPaymentInviteMessage', field: 'paymentInvite.expiry' });
        }
        expiryTimestamp = Math.floor(Date.now() / 1000) + Math.floor(invite.expiry);
    }
    return {
        paymentInviteMessage: {
            serviceType,
            inviteType,
            ...(expiryTimestamp !== undefined ? { expiryTimestamp } : {}),
            ...(invite.incentiveEligible !== undefined ? { incentiveEligible: !!invite.incentiveEligible } : {}),
            ...(invite.referralId ? { referralId: String(invite.referralId) } : {})
        }
    };
};

/** Resolve the invoice attachment kind from a name, an enum value or a mimetype. */
export const resolveInvoiceAttachmentType = (attachmentType, mimetype) => {
    if (attachmentType !== undefined && attachmentType !== null) {
        return enumValue(InvoiceAttachmentType, attachmentType === 'image' ? 'IMAGE' : attachmentType === 'pdf' ? 'PDF' : attachmentType, 'invoice.attachmentType');
    }
    return mimetype === 'application/pdf' ? InvoiceAttachmentType.PDF : InvoiceAttachmentType.IMAGE;
};

/**
 * Build an `invoiceMessage` from an already uploaded attachment.
 * @param {{ note?: string, token?: string }} invoice
 * @param {import('#vendor/protococktail').proto.Message.IImageMessage | import('#vendor/protococktail').proto.Message.IDocumentMessage} [media]
 * @param {number} [attachmentType]
 */
export const buildInvoiceMessage = (invoice = {}, media, attachmentType) => {
    if (!invoice.note && !invoice.token && !media) {
        throw new Rift('INVALID_ARGUMENT', 'invoice needs a note, a token or an attachment', { operation: 'buildInvoiceMessage', field: 'invoice' });
    }
    const message = {
        ...(invoice.note ? { note: String(invoice.note) } : {}),
        ...(invoice.token ? { token: String(invoice.token) } : {})
    };
    if (media) {
        Object.assign(message, {
            attachmentType: attachmentType ?? resolveInvoiceAttachmentType(undefined, media.mimetype),
            attachmentMimetype: media.mimetype,
            attachmentMediaKey: media.mediaKey,
            attachmentMediaKeyTimestamp: media.mediaKeyTimestamp,
            attachmentFileSha256: media.fileSha256,
            attachmentFileEncSha256: media.fileEncSha256,
            attachmentDirectPath: media.directPath,
            ...(media.jpegThumbnail ? { attachmentJpegThumbnail: media.jpegThumbnail } : {})
        });
    }
    return { invoiceMessage: message };
};

/** Read a received payment invite or invoice into a plain object, or `undefined`. */
export const parsePaymentMessage = (message) => {
    if (message?.paymentInviteMessage) {
        const invite = message.paymentInviteMessage;
        return {
            type: 'payment-invite',
            service: getPaymentSupport(invite.serviceType ?? PaymentServiceType.UNKNOWN).name,
            inviteType: invite.inviteType === PaymentInviteType.MAPPER ? 'MAPPER' : 'DEFAULT',
            expiryTimestamp: invite.expiryTimestamp != null ? Number(invite.expiryTimestamp) : undefined,
            incentiveEligible: invite.incentiveEligible ?? undefined,
            referralId: invite.referralId || undefined
        };
    }
    if (message?.invoiceMessage) {
        const invoice = message.invoiceMessage;
        return {
            type: 'invoice',
            note: invoice.note || undefined,
            token: invoice.token || undefined,
            attachment: invoice.attachmentDirectPath ? {
                kind: invoice.attachmentType === InvoiceAttachmentType.PDF ? 'pdf' : 'image',
                mimetype: invoice.attachmentMimetype || undefined,
                directPath: invoice.attachmentDirectPath
            } : undefined
        };
    }
    return undefined;
};

/**
 * Media fields of an invoice attachment, ready for `downloadContentFromMessage(media, mediaType)`.
 * Returns `undefined` when the invoice carries no attachment.
 */
export const getInvoiceAttachment = (invoice) => {
    if (!invoice?.attachmentDirectPath || !invoice.attachmentMediaKey) {
        return undefined;
    }
    return {
        mediaType: invoice.attachmentType === InvoiceAttachmentType.PDF ? 'document' : 'image',
        media: {
            mediaKey: invoice.attachmentMediaKey,
            directPath: invoice.attachmentDirectPath,
            fileSha256: invoice.attachmentFileSha256,
            fileEncSha256: invoice.attachmentFileEncSha256,
            mimetype: invoice.attachmentMimetype
        }
    };
};
