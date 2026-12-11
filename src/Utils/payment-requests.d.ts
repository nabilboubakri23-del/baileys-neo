// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Socket/payment.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
import type { proto } from '#vendor/protococktail';
import type { PaymentInviteContent } from './payment-messages.js';

/** Active ISO 4217 currencies a person can pay in. */
export declare const ISO_4217_CURRENCIES: readonly string[];

/** Bounds Baileys-Neo enforces on payment payloads: library guards, not WhatsApp rules. */
export declare const PAYMENT_LIMITS: Readonly<{
    noteMaxLength: number;
    transactionDataMaxLength: number;
    keyIdMaxLength: number;
    defaultExpirySeconds: number;
    maxExpirySeconds: number;
}>;

/** Card background of a payment message. Defaults to `{ id: 'DEFAULT', placeholderArgb: 0xfff0f0f0 }`. */
export type PaymentBackground = {
    id?: string;
    /** ARGB integers from 0 to 0xFFFFFFFF. */
    placeholderArgb?: number;
    textArgb?: number;
    subtextArgb?: number;
};

/** Key of a payment request message, as `message.key`. */
export type PaymentRequestKey = {
    id: string;
    remoteJid?: string | null;
    fromMe?: boolean | null;
    participant?: string | null;
};

export type RequestPaymentOptions = {
    /** The amount in thousandths of the currency unit, as an integer: 10.50 USD is `10500`. Must fit the currency's minor unit. */
    amount1000: number;
    /** ISO 4217 code, any case: `'USD'`, `'inr'`. */
    currency: string;
    /**
     * Who is asked to pay (the protocol's `requestFrom`): a user jid, phone number or LID; the
     * device part is dropped. Required by the builder and in a group; in a user chat the socket
     * method defaults it to that chat.
     */
    from?: string;
    /** Up to `PAYMENT_LIMITS.noteMaxLength` characters. */
    note?: string;
    /** Seconds from now, or a Date. Default 7 days. */
    expiry?: number | Date;
    /** Unix seconds or a Date; wins over `expiry`. At most `PAYMENT_LIMITS.maxExpirySeconds` (365 days) ahead. */
    expiryTimestamp?: number | Date;
    background?: PaymentBackground;
};

export type SendPaymentOptions = {
    /** Key of the request being paid: one you received (`fromMe` false); in a group it needs `participant`. */
    requestMessageKey: PaymentRequestKey;
    note?: string;
    /** Opaque transaction data, up to `PAYMENT_LIMITS.transactionDataMaxLength` characters. */
    transactionData?: string;
    background?: PaymentBackground;
};

export type SendPaymentInviteOptions = Omit<PaymentInviteContent, 'expiry' | 'expiryTimestamp'> & {
    /** Seconds from now, or a Date. Default 7 days. */
    expiry?: number | Date;
    /** Unix seconds or a Date; wins over `expiry`. */
    expiryTimestamp?: number | Date;
};

export declare const getCurrencyDecimals: (currency: string) => number;

export declare const buildRequestPaymentMessage: (options: RequestPaymentOptions) => {
    requestPaymentMessage: proto.Message.IRequestPaymentMessage;
};
export declare const buildSendPaymentMessage: (options: SendPaymentOptions) => {
    sendPaymentMessage: proto.Message.ISendPaymentMessage;
};
export declare const buildDeclinePaymentRequestMessage: (key: PaymentRequestKey) => {
    declinePaymentRequestMessage: proto.Message.IDeclinePaymentRequestMessage;
};
export declare const buildCancelPaymentRequestMessage: (key: PaymentRequestKey) => {
    cancelPaymentRequestMessage: proto.Message.ICancelPaymentRequestMessage;
};

/** Internal: the builders and checks under the caller's operation name. Not exported from Utils. */
export declare const paymentInternals: Readonly<{
    request: (operation: string, options: RequestPaymentOptions, now?: number) => { requestPaymentMessage: proto.Message.IRequestPaymentMessage };
    send: (operation: string, options: SendPaymentOptions) => { sendPaymentMessage: proto.Message.ISendPaymentMessage };
    decline: (operation: string, key: PaymentRequestKey) => { declinePaymentRequestMessage: proto.Message.IDeclinePaymentRequestMessage };
    cancel: (operation: string, key: PaymentRequestKey) => { cancelPaymentRequestMessage: proto.Message.ICancelPaymentRequestMessage };
    chatJid: (operation: string, jid: string) => string;
    expiry: (operation: string, options: { expiry?: number | Date; expiryTimestamp?: number | Date }, now?: number) => number;
}>;
