/**
 * Baileys-Neo Message Aliases.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import type { WAMessageKey, WAMediaUpload } from '../Types/index.js';

export declare const MESSAGE_ALIASES: readonly string[];

/** Content names used by other Baileys forks, translated to the Baileys-Neo shape. */
export type MessageAliasContent = {
    /** Keep in chat: `type` 1 keeps (default), 2 releases. */
    keep: WAMessageKey;
    type?: 1 | 2;
} | {
    /** Payment invitation service (1 FBPAY, 2 NOVI, 3 UPI, 4 PIX). */
    paymentInviteServiceType: number;
} | {
    invoiceNote: string;
    image?: WAMediaUpload;
    document?: WAMediaUpload;
    mimetype?: string;
} | {
    requestPaymentFrom: string;
    text?: string;
    amount?: number;
    currency?: string;
    expiry?: number;
};

export declare const normalizeMessageAliases: <T>(content: T) => T;
