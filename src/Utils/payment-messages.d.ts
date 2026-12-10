/**
 * Baileys-Neo Payment Invitation and Invoice messages.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import { proto } from '#vendor/protococktail';
import type { WAMediaUpload } from '../Types/index.js';

export declare const PaymentServiceType: typeof proto.Message.PaymentInviteMessage.ServiceType;
export declare const PaymentInviteType: typeof proto.Message.PaymentInviteMessage.InviteType;
export declare const InvoiceAttachmentType: typeof proto.Message.InvoiceMessage.AttachmentType;

export type PaymentServiceName = 'UPI' | 'PIX' | 'FBPAY' | 'NOVI';

export type PaymentServiceInfo = {
    type: proto.Message.PaymentInviteMessage.ServiceType;
    /** ISO 3166 country codes where the service renders. */
    regions: readonly string[];
    currency?: string;
    status: 'active' | 'legacy' | 'discontinued' | 'unknown';
};

export declare const PAYMENT_SERVICES: Readonly<Record<PaymentServiceName, Readonly<PaymentServiceInfo>>>;

export declare const getPaymentSupport: (service: PaymentServiceName | Lowercase<PaymentServiceName> | number) => PaymentServiceInfo & { name: PaymentServiceName | 'UNKNOWN' };

export type PaymentInviteContent = {
    /** Payment service (default `UPI`). */
    service?: PaymentServiceName | Lowercase<PaymentServiceName> | proto.Message.PaymentInviteMessage.ServiceType;
    /** Proto name for `service`. */
    serviceType?: proto.Message.PaymentInviteMessage.ServiceType;
    inviteType?: 'DEFAULT' | 'MAPPER' | proto.Message.PaymentInviteMessage.InviteType;
    /** Seconds from now until the invite expires. */
    expiry?: number;
    /** Absolute expiry as a unix time in seconds. Wins over `expiry`. */
    expiryTimestamp?: number;
    incentiveEligible?: boolean;
    referralId?: string;
};

export type InvoiceContent = {
    note?: string;
    token?: string;
    /** Image or PDF; uploaded before sending. */
    attachment?: WAMediaUpload;
    /** `image` or `pdf` (inferred from `mimetype` when omitted). */
    attachmentType?: 'image' | 'pdf' | 'IMAGE' | 'PDF' | proto.Message.InvoiceMessage.AttachmentType;
    mimetype?: string;
};

export type ParsedPaymentMessage = {
    type: 'payment-invite';
    service: PaymentServiceName | 'UNKNOWN';
    inviteType: 'DEFAULT' | 'MAPPER';
    expiryTimestamp?: number;
    incentiveEligible?: boolean;
    referralId?: string;
} | {
    type: 'invoice';
    note?: string;
    token?: string;
    attachment?: { kind: 'image' | 'pdf'; mimetype?: string; directPath: string };
};

export declare const buildPaymentInviteMessage: (invite?: PaymentInviteContent) => {
    paymentInviteMessage: proto.Message.IPaymentInviteMessage;
};
export declare const resolveInvoiceAttachmentType: (attachmentType?: InvoiceContent['attachmentType'] | null, mimetype?: string | null) => proto.Message.InvoiceMessage.AttachmentType;
export declare const buildInvoiceMessage: (invoice?: Pick<InvoiceContent, 'note' | 'token'>, media?: proto.Message.IImageMessage | proto.Message.IDocumentMessage, attachmentType?: proto.Message.InvoiceMessage.AttachmentType) => {
    invoiceMessage: proto.Message.IInvoiceMessage;
};
export declare const parsePaymentMessage: (message: proto.IMessage | null | undefined) => ParsedPaymentMessage | undefined;
export declare const getInvoiceAttachment: (invoice: proto.Message.IInvoiceMessage | null | undefined) => {
    mediaType: 'image' | 'document';
    media: { mediaKey: Uint8Array; directPath: string; fileSha256?: Uint8Array | null; fileEncSha256?: Uint8Array | null; mimetype?: string | null };
} | undefined;
