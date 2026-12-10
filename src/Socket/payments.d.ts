// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Socket/payment.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
import type { proto } from '#vendor/protococktail';
import type { SocketConfig, WAMessage, WAMessageKey } from '../Types/index.js';
import type { ILogger } from '../Utils/logger.js';
import type {
    PaymentRequestKey,
    PAYMENT_LIMITS,
    RequestPaymentOptions,
    SendPaymentInviteOptions,
    SendPaymentOptions
} from '../Utils/payment-requests.js';
import type { makeChatThemeSocket } from './chat-theme.js';

/** What every payment method resolves to: the sent message and its key. */
export type PaymentResult = {
    message: WAMessage;
    key: WAMessageKey;
};

export type PaymentSocketHost = {
    sendPreparedMessage?: (jid: string, message: proto.IMessage) => Promise<WAMessage>;
    relayMessage?: (jid: string, message: proto.IMessage, options: object) => Promise<string>;
    authState?: { creds?: { me?: { id?: string } | null } };
    user?: { id?: string } | null;
    ev?: { emit?: (event: string, payload: unknown) => unknown };
    logger?: ILogger;
};

export type PaymentSocketMethods = {
    /** Ask for a payment. `from` defaults to the signed-in account. Emits `payment.requested`. */
    requestPayment: (jid: string, options: RequestPaymentOptions) => Promise<PaymentResult>;
    /** Pay a request you received. Emits `payment.sent`. */
    sendPayment: (jid: string, options: SendPaymentOptions) => Promise<PaymentResult>;
    /** Decline a request you received. Emits `payment.declined`. */
    declinePaymentRequest: (jid: string, requestKey: PaymentRequestKey) => Promise<PaymentResult>;
    /** Cancel a request you sent. Emits `payment.cancelled`. */
    cancelPaymentRequest: (jid: string, requestKey: PaymentRequestKey) => Promise<PaymentResult>;
    /** Invite a contact to WhatsApp payments (UPI by default, 7-day expiry). Emits `payment.invite`. */
    sendPaymentInvite: (jid: string, options?: SendPaymentInviteOptions) => Promise<PaymentResult>;
    PAYMENT_LIMITS: typeof PAYMENT_LIMITS;
};

export declare const bindPaymentSuite: (sock: PaymentSocketHost, options?: { logger?: ILogger; now?: () => number }) => PaymentSocketMethods;

export declare const makePaymentSocket: (config: SocketConfig) => ReturnType<typeof makeChatThemeSocket> & PaymentSocketMethods;
