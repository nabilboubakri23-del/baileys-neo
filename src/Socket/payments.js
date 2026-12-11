// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Socket/payment.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
/**
 * Payments socket layer: request a payment, pay a request, decline or cancel one, and invite a
 * contact to WhatsApp payments. The payloads come from the builders in
 * src/Utils/payment-requests.js and src/Utils/payment-messages.js; this layer validates the chat,
 * adds the message secret, sends through the socket's single send step and emits an event.
 *
 * Compared with toxic: integer amounts in thousandths checked against the currency's minor unit,
 * ISO 4217 codes, a Money object WhatsApp reads (offset is the divisor), `requestFrom` defaulting to
 * the payer instead of yourself, user / group jid checks, key side checks (decline vs cancel) and
 * group keys tied to their chat, bounded notes and expiries, Rift errors with operation and field, `payment.*` events, own-message events and a
 * result carrying the sent key.
 */
import { randomBytes } from 'crypto';
import { Rift } from '../Rift/index.js';
import { paymentInternals, PAYMENT_LIMITS } from '../Utils/payment-requests.js';
import { buildPaymentInviteMessage } from '../Utils/payment-messages.js';
import { makeChatThemeSocket } from './chat-theme.js';

const INVITE_FIELDS = new Set(['service', 'serviceType', 'inviteType', 'expiry', 'expiryTimestamp', 'incentiveEligible', 'referralId']);

const emit = (ev, event, payload, logger) => {
    try {
        ev?.emit?.(event, payload);
    }
    catch (error) {
        // a listener that throws must not turn a sent payment into a failed call
        logger?.warn?.({ err: error, event }, 'payment event listener failed');
    }
};

/**
 * Bind the payment methods onto a socket that has `sendPreparedMessage` (or `relayMessage`).
 * Exposed for tests and for custom socket stacks.
 */
export const bindPaymentSuite = (sock, options = {}) => {
    if (!sock || (typeof sock.sendPreparedMessage !== 'function' && typeof sock.relayMessage !== 'function')) {
        throw new Rift('INVALID_ARGUMENT', 'bindPaymentSuite needs a socket with sendPreparedMessage or relayMessage', { operation: 'bindPaymentSuite', field: 'sock' });
    }
    const logger = options.logger ?? sock.logger;
    const now = options.now ?? Date.now;
    const isGroup = (jid) => typeof jid === 'string' && jid.endsWith('@g.us');

    // a request key from a group must come from that group: paying or cancelling a request of
    // another group through this chat would point at a message the members never saw. (A user chat
    // is not compared: the same person can be addressed by phone number or by LID.)
    const assertKeyInChat = (operation, field, jid, key) => {
        if (key.remoteJid && (isGroup(jid) || isGroup(key.remoteJid)) && key.remoteJid !== jid) {
            throw new Rift('INVALID_JID', `${operation}: ${field}.remoteJid is ${key.remoteJid}, not the chat ${jid}`, { operation, field: `${field}.remoteJid` });
        }
    };

    const send = async (operation, jid, content) => {
        const message = { messageContextInfo: { messageSecret: randomBytes(32) }, ...content };
        try {
            if (typeof sock.sendPreparedMessage === 'function') {
                return await sock.sendPreparedMessage(jid, message);
            }
            // a bare relay socket (tests, custom stacks): relay and hand back a minimal WAMessage
            const messageId = await sock.relayMessage(jid, message, {});
            return { key: { remoteJid: jid, fromMe: true, id: messageId }, message };
        }
        catch (error) {
            throw Rift.wrap(error, 'MESSAGE_REJECTED', { operation, jid });
        }
    };

    const requestPayment = async (jid, request) => {
        const operation = 'requestPayment';
        paymentInternals.chatJid(operation, jid);
        // requestFrom is who is asked to pay: in a user chat that is the other person unless told
        // otherwise; in a group the payer has to be named
        const options = request && typeof request === 'object' && !Array.isArray(request) && request.from === undefined && !isGroup(jid)
            ? { ...request, from: jid }
            : request;
        const content = paymentInternals.request(operation, options, now());
        const message = await send(operation, jid, content);
        const sent = content.requestPaymentMessage;
        emit(sock.ev, 'payment.requested', {
            jid,
            key: message.key,
            amount1000: sent.amount1000,
            currency: sent.currencyCodeIso4217,
            from: sent.requestFrom,
            expiryTimestamp: sent.expiryTimestamp
        }, logger);
        return { message, key: message.key };
    };

    const sendPayment = async (jid, payment) => {
        const operation = 'sendPayment';
        paymentInternals.chatJid(operation, jid);
        const content = paymentInternals.send(operation, payment);
        assertKeyInChat(operation, 'requestMessageKey', jid, content.sendPaymentMessage.requestMessageKey);
        const message = await send(operation, jid, content);
        emit(sock.ev, 'payment.sent', { jid, key: message.key, requestKey: content.sendPaymentMessage.requestMessageKey }, logger);
        return { message, key: message.key };
    };

    const declinePaymentRequest = async (jid, requestKey) => {
        const operation = 'declinePaymentRequest';
        paymentInternals.chatJid(operation, jid);
        const content = paymentInternals.decline(operation, requestKey);
        assertKeyInChat(operation, 'key', jid, content.declinePaymentRequestMessage.key);
        const message = await send(operation, jid, content);
        emit(sock.ev, 'payment.declined', { jid, key: message.key, requestKey: content.declinePaymentRequestMessage.key }, logger);
        return { message, key: message.key };
    };

    const cancelPaymentRequest = async (jid, requestKey) => {
        const operation = 'cancelPaymentRequest';
        paymentInternals.chatJid(operation, jid);
        const content = paymentInternals.cancel(operation, requestKey);
        assertKeyInChat(operation, 'key', jid, content.cancelPaymentRequestMessage.key);
        const message = await send(operation, jid, content);
        emit(sock.ev, 'payment.cancelled', { jid, key: message.key, requestKey: content.cancelPaymentRequestMessage.key }, logger);
        return { message, key: message.key };
    };

    const sendPaymentInvite = async (jid, invite = {}) => {
        const operation = 'sendPaymentInvite';
        paymentInternals.chatJid(operation, jid);
        if (invite === null || typeof invite !== 'object' || Array.isArray(invite)) {
            throw new Rift('INVALID_ARGUMENT', `${operation}: options must be an object such as { service: 'UPI' }`, { operation, field: 'options' });
        }
        for (const name of Object.keys(invite)) {
            if (!INVITE_FIELDS.has(name)) {
                throw new Rift('INVALID_ARGUMENT', `${operation}: unknown option "${name}"`, { operation, field: `options.${name}` });
            }
        }
        // the invite expires like a request: 7 days unless told otherwise, never in the past
        const expiryTimestamp = paymentInternals.expiry(operation, invite, now());
        let content;
        try {
            content = buildPaymentInviteMessage({ ...invite, expiry: undefined, expiryTimestamp });
        }
        catch (error) {
            // the invite builder names itself; report it under this method with the same field
            if (!Rift.isRift(error, 'INVALID_ARGUMENT')) throw Rift.wrap(error, 'INVALID_ARGUMENT', { operation, field: 'options' });
            const field = String(error.field ?? 'options').replace(/^paymentInvite\./, '');
            throw new Rift('INVALID_ARGUMENT', `${operation}: ${error.message.replace(/^paymentInvite\./, '')}`, { operation, field: field === operation ? 'options' : field, cause: error });
        }
        const message = await send(operation, jid, content);
        const sent = content.paymentInviteMessage;
        emit(sock.ev, 'payment.invite', { jid, key: message.key, serviceType: sent.serviceType, expiryTimestamp: sent.expiryTimestamp }, logger);
        return { message, key: message.key };
    };

    return {
        requestPayment,
        sendPayment,
        declinePaymentRequest,
        cancelPaymentRequest,
        sendPaymentInvite,
        PAYMENT_LIMITS
    };
};

/**
 * Socket layer: the payment methods bound onto Chat wallpaper and themes, the layer below. It is
 * the top layer, so every socket from makeWASocket has them.
 */
export const makePaymentSocket = (config) => {
    const sock = makeChatThemeSocket(config);
    return { ...sock, ...bindPaymentSuite(sock, { logger: config.logger }) };
};
