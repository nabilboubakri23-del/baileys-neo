// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Socket/payment.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
/**
 * Baileys-Neo WhatsApp payment requests: the payloads of a request, a payment against a request,
 * a decline, a cancel and a payment invite, built without a socket so they can be checked as data.
 *
 *   buildRequestPaymentMessage({ amount1000: 10500, currency: 'USD', from: me, note: 'lunch' })
 *   buildSendPaymentMessage({ requestMessageKey: request.key, note: 'paid' })
 *   buildDeclinePaymentRequestMessage(request.key)
 *   buildCancelPaymentRequestMessage(myRequest.key)
 *
 * Amounts are integers in thousandths of the currency unit (`amount1000`, as in the protocol),
 * never floats; the currency is an ISO 4217 code and the amount must fit its minor unit
 * (JPY has none, USD two, KWD three). The socket methods live in src/Socket/payments.js.
 */
import { Rift } from '../Rift/index.js';
import { jidDecode, jidNormalizedUser } from '../WABinary/index.js';

/** ISO 4217 minor units for the currencies that do not use two decimals. */
const MINOR_UNITS = Object.freeze({
    BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
    BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3
});

/**
 * Active ISO 4217 currencies a person can pay in (fund codes, precious metals and test codes are
 * left out). Checked against ISO 4217 List One published 2026-09-17: BGN (Bulgaria joined the euro)
 * and ANG (replaced by XCG) are withdrawn, VED is active.
 */
export const ISO_4217_CURRENCIES = Object.freeze([
    'AED', 'AFN', 'ALL', 'AMD', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN', 'BAM', 'BBD', 'BDT', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
    'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY', 'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
    'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD', 'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'INR',
    'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS', 'KHR', 'KMF', 'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL',
    'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR', 'MVR', 'MWK', 'MXN', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR',
    'NZD', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR', 'PLN', 'PYG', 'QAR', 'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR', 'SDG', 'SEK', 'SGD',
    'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SVC', 'SYP', 'SZL', 'THB', 'TJS', 'TMT', 'TND', 'TOP', 'TRY', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX',
    'USD', 'UYU', 'UZS', 'VED', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD', 'XCG', 'XOF', 'XPF', 'YER', 'ZAR', 'ZMW', 'ZWG'
]);
const CURRENCY_SET = new Set(ISO_4217_CURRENCIES);

/**
 * Bounds Baileys-Neo enforces on payment payloads. They are library guards against runaway or
 * mistaken input, not WhatsApp rules, and are set loose enough not to get in the way of real use.
 */
export const PAYMENT_LIMITS = Object.freeze({
    /** Longest note, in characters (the size of a long WhatsApp text). */
    noteMaxLength: 65536,
    /** Longest `transactionData`, in characters. */
    transactionDataMaxLength: 65536,
    /** Longest message id in a request key. */
    keyIdMaxLength: 128,
    /** Default lifetime of a request or an invite: 7 days. */
    defaultExpirySeconds: 7 * 24 * 60 * 60,
    /**
     * Latest expiry accepted: 365 days ahead. A millisecond timestamp passed as seconds lands
     * thousands of years ahead, so this still catches it.
     */
    maxExpirySeconds: 365 * 24 * 60 * 60
});

const DEFAULT_BACKGROUND = Object.freeze({ id: 'DEFAULT', placeholderArgb: 0xfff0f0f0 });
const BACKGROUND_FIELDS = new Set(['id', 'placeholderArgb', 'textArgb', 'subtextArgb']);
const REQUEST_FIELDS = new Set(['amount1000', 'currency', 'from', 'note', 'expiry', 'expiryTimestamp', 'background']);
const SEND_FIELDS = new Set(['requestMessageKey', 'note', 'transactionData', 'background']);

const fail = (operation, field, message, code = 'INVALID_ARGUMENT') => {
    if (code === 'INVALID_JID') {
        throw new Rift('INVALID_JID', `${operation}: ${field} ${message}`, { operation, field });
    }
    throw new Rift('INVALID_ARGUMENT', `${operation}: ${message}`, { operation, field });
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value);

const rejectUnknown = (operation, prefix, value, allowed) => {
    for (const name of Object.keys(value)) {
        if (!allowed.has(name)) {
            if (name === 'amount' && allowed.has('amount1000')) {
                fail(operation, 'amount', 'use amount1000, an integer in thousandths of the currency unit (10.50 is 10500)');
            }
            fail(operation, `${prefix}.${name}`, `unknown option "${name}"`);
        }
    }
};

/** Minor unit (decimals) of an ISO 4217 currency: 0 for JPY, 2 for USD, 3 for KWD. */
export const getCurrencyDecimals = (currency) => normalizeCurrency('getCurrencyDecimals', currency).decimals;

const normalizeCurrency = (operation, currency) => {
    if (typeof currency !== 'string' || !currency.trim()) {
        fail(operation, 'currency', 'currency must be an ISO 4217 code such as "USD"');
    }
    const code = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || !CURRENCY_SET.has(code)) {
        fail(operation, 'currency', `"${currency}" is not an active ISO 4217 currency code`);
    }
    return { code, decimals: MINOR_UNITS[code] ?? 2 };
};

const toMoney = (operation, amount1000, currency) => {
    if (amount1000 === undefined || amount1000 === null) {
        fail(operation, 'amount1000', 'amount1000 is required: the amount in thousandths of the currency unit (10.50 is 10500)');
    }
    if (typeof amount1000 !== 'number' || !Number.isSafeInteger(amount1000) || amount1000 <= 0) {
        fail(operation, 'amount1000', 'amount1000 must be a positive safe integer in thousandths of the currency unit (10.50 is 10500)');
    }
    const { code, decimals } = normalizeCurrency(operation, currency);
    const step = 10 ** (3 - decimals);
    if (amount1000 % step !== 0) {
        fail(operation, 'amount1000', `${code} has ${decimals} decimal${decimals === 1 ? '' : 's'}, so amount1000 must be a multiple of ${step}`);
    }
    // Money is `value / offset` units: offset is the divisor (100 for two decimals, as in WhatsApp's
    // own payment amounts), not the number of decimals toxic writes there
    return { currencyCode: code, amount1000, money: { value: amount1000 / step, offset: 10 ** decimals, currencyCode: code } };
};

const assertUserJid = (operation, field, jid) => {
    const decoded = typeof jid === 'string' ? jidDecode(jid) : undefined;
    if (!decoded || !/^\d+$/.test(decoded.user ?? '') || !['s.whatsapp.net', 'lid'].includes(decoded.server)) {
        fail(operation, field, 'must be a user jid (phone number @s.whatsapp.net or @lid)', 'INVALID_JID');
    }
    return jidNormalizedUser(jid);
};

// the chat a payment message goes to: a user (phone number or LID) or a group, without a device
// or agent part
const assertPaymentChatJid = (operation, jid) => {
    const decoded = typeof jid === 'string' ? jidDecode(jid) : undefined;
    const user = decoded?.user ?? '';
    const ok = decoded && decoded.device === undefined && !jid.slice(0, jid.indexOf('@')).includes('_') && (
        (decoded.server === 's.whatsapp.net' && /^\d+$/.test(user)) ||
        (decoded.server === 'lid' && /^\d+$/.test(user)) ||
        (decoded.server === 'g.us' && /^\d+(-\d+)?$/.test(user))
    );
    if (!ok) {
        fail(operation, 'jid', 'must be a user (@s.whatsapp.net or @lid) or a group (@g.us) without a device part', 'INVALID_JID');
    }
    return jid;
};

const toNote = (operation, note) => {
    if (note === undefined || note === null) return undefined;
    if (typeof note !== 'string' || !note.trim()) {
        fail(operation, 'note', 'note must be a non-empty string');
    }
    if (note.length > PAYMENT_LIMITS.noteMaxLength) {
        fail(operation, 'note', `note is longer than ${PAYMENT_LIMITS.noteMaxLength} characters`);
    }
    return { extendedTextMessage: { text: note } };
};

const toArgb = (operation, field, value) => {
    if (value === undefined) return undefined;
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
        fail(operation, field, `${field} must be an ARGB integer from 0 to 0xFFFFFFFF`);
    }
    return value;
};

const toBackground = (operation, background) => {
    if (background === undefined || background === null) return { ...DEFAULT_BACKGROUND };
    if (!isPlainObject(background)) {
        fail(operation, 'background', 'background must be an object such as { id, placeholderArgb }');
    }
    rejectUnknown(operation, 'background', background, BACKGROUND_FIELDS);
    if (background.id !== undefined && (typeof background.id !== 'string' || !background.id)) {
        fail(operation, 'background.id', 'background.id must be a non-empty string');
    }
    const out = {};
    if (background.id !== undefined) out.id = background.id;
    for (const name of ['placeholderArgb', 'textArgb', 'subtextArgb']) {
        const argb = toArgb(operation, `background.${name}`, background[name]);
        if (argb !== undefined) out[name] = argb;
    }
    return out;
};

/*
 * Resolve an expiry to unix seconds. `expiry` is seconds from now or a Date; `expiryTimestamp`
 * is unix seconds or a Date and wins. The result must be in the future and at most
 * `PAYMENT_LIMITS.maxExpirySeconds` ahead.
 */
const resolvePaymentExpiry = (operation, { expiry, expiryTimestamp } = {}, now = Date.now()) => {
    const nowSeconds = Math.floor(now / 1000);
    let seconds;
    let field = 'expiryTimestamp';
    if (expiryTimestamp !== undefined && expiryTimestamp !== null) {
        if (expiryTimestamp instanceof Date) seconds = Math.floor(expiryTimestamp.getTime() / 1000);
        else if (Number.isInteger(expiryTimestamp)) seconds = expiryTimestamp;
        else fail(operation, field, 'expiryTimestamp must be unix seconds (an integer) or a Date');
    }
    else if (expiry !== undefined && expiry !== null) {
        field = 'expiry';
        if (expiry instanceof Date) seconds = Math.floor(expiry.getTime() / 1000);
        else if (typeof expiry === 'number' && Number.isFinite(expiry) && expiry > 0) seconds = nowSeconds + Math.floor(expiry);
        else fail(operation, field, 'expiry must be a positive number of seconds from now or a Date');
    }
    else {
        return nowSeconds + PAYMENT_LIMITS.defaultExpirySeconds;
    }
    if (!Number.isSafeInteger(seconds) || seconds <= nowSeconds) {
        fail(operation, field, `${field} must be in the future`);
    }
    if (seconds > nowSeconds + PAYMENT_LIMITS.maxExpirySeconds) {
        fail(operation, field, `${field} is more than ${PAYMENT_LIMITS.maxExpirySeconds / 86400} days ahead (was a millisecond timestamp passed as seconds?)`);
    }
    return seconds;
};

/*
 * Check a payment request key and return a clean copy (`remoteJid`, `fromMe`, `id`,
 * `participant`). `expectFromMe` rejects a key from the wrong side: a request you declined or paid
 * was sent to you (`fromMe: false`), one you cancel was sent by you (`fromMe: true`).
 */
const normalizePaymentKey = (operation, field, key, expectFromMe) => {
    if (!isPlainObject(key)) {
        fail(operation, field, `${field} must be the key of the payment request message`);
    }
    if (typeof key.id !== 'string' || !key.id || key.id.length > PAYMENT_LIMITS.keyIdMaxLength) {
        fail(operation, `${field}.id`, `${field}.id must be a non-empty message id of at most ${PAYMENT_LIMITS.keyIdMaxLength} characters`);
    }
    if (key.remoteJid !== undefined && key.remoteJid !== null && (typeof key.remoteJid !== 'string' || !key.remoteJid.includes('@'))) {
        fail(operation, `${field}.remoteJid`, 'must be a jid', 'INVALID_JID');
    }
    if (key.participant !== undefined && key.participant !== null && (typeof key.participant !== 'string' || !key.participant.includes('@'))) {
        fail(operation, `${field}.participant`, 'must be a jid', 'INVALID_JID');
    }
    if (key.fromMe !== undefined && key.fromMe !== null && typeof key.fromMe !== 'boolean') {
        fail(operation, `${field}.fromMe`, `${field}.fromMe must be a boolean`);
    }
    if (expectFromMe !== undefined && typeof key.fromMe === 'boolean' && key.fromMe !== expectFromMe) {
        fail(operation, `${field}.fromMe`, expectFromMe
            ? 'only a request you sent can be cancelled (fromMe must be true); decline a request you received instead'
            : 'this applies to a request you received (fromMe must be false); cancel a request you sent instead');
    }
    // in a group the request is identified by its sender too: a received one needs participant
    if (typeof key.remoteJid === 'string' && key.remoteJid.endsWith('@g.us') && key.fromMe !== true && !key.participant) {
        fail(operation, `${field}.participant`, `${field}.participant is required for a request received in a group (the member who sent it)`);
    }
    const clean = {};
    if (key.remoteJid) clean.remoteJid = key.remoteJid;
    if (typeof key.fromMe === 'boolean') clean.fromMe = key.fromMe;
    clean.id = key.id;
    if (key.participant) clean.participant = key.participant;
    return clean;
};

const requestPaymentContent = (operation, options, now) => {
    if (!isPlainObject(options)) {
        fail(operation, 'options', 'options must be an object such as { amount1000, currency, from }');
    }
    rejectUnknown(operation, 'options', options, REQUEST_FIELDS);
    const { currencyCode, amount1000, money } = toMoney(operation, options.amount1000, options.currency);
    if (options.from === undefined || options.from === null) {
        fail(operation, 'from', 'from is required: the user jid asked to pay (requestFrom)');
    }
    const requestFrom = assertUserJid(operation, 'from', options.from);
    const noteMessage = toNote(operation, options.note);
    return {
        requestPaymentMessage: {
            currencyCodeIso4217: currencyCode,
            amount1000,
            requestFrom,
            expiryTimestamp: resolvePaymentExpiry(operation, options, now),
            amount: money,
            ...(noteMessage ? { noteMessage } : {}),
            background: toBackground(operation, options.background)
        }
    };
};

const sendPaymentContent = (operation, options) => {
    if (!isPlainObject(options)) {
        fail(operation, 'options', 'options must be an object such as { requestMessageKey }');
    }
    rejectUnknown(operation, 'options', options, SEND_FIELDS);
    const requestMessageKey = normalizePaymentKey(operation, 'requestMessageKey', options.requestMessageKey, false);
    const noteMessage = toNote(operation, options.note);
    let transactionData;
    if (options.transactionData !== undefined && options.transactionData !== null) {
        if (typeof options.transactionData !== 'string' || !options.transactionData || options.transactionData.length > PAYMENT_LIMITS.transactionDataMaxLength) {
            fail(operation, 'transactionData', `transactionData must be a non-empty string of at most ${PAYMENT_LIMITS.transactionDataMaxLength} characters`);
        }
        transactionData = options.transactionData;
    }
    return {
        sendPaymentMessage: {
            requestMessageKey,
            ...(noteMessage ? { noteMessage } : {}),
            background: toBackground(operation, options.background),
            ...(transactionData !== undefined ? { transactionData } : {})
        }
    };
};

/**
 * Internal: the same builders and checks with the public operation name of the caller, so an error
 * from `sock.sendPayment` says `operation: 'sendPayment'`. Used by src/Socket/payments.js.
 */
export const paymentInternals = Object.freeze({
    request: (operation, options, now = Date.now()) => requestPaymentContent(operation, options, now),
    send: (operation, options) => sendPaymentContent(operation, options),
    decline: (operation, key) => ({ declinePaymentRequestMessage: { key: normalizePaymentKey(operation, 'key', key, false) } }),
    cancel: (operation, key) => ({ cancelPaymentRequestMessage: { key: normalizePaymentKey(operation, 'key', key, true) } }),
    chatJid: (operation, jid) => assertPaymentChatJid(operation, jid),
    expiry: (operation, options, now = Date.now()) => resolvePaymentExpiry(operation, options, now)
});

/** Build a `requestPaymentMessage`: ask `from` (the payer, `requestFrom`) for `amount1000` thousandths of `currency`. */
export const buildRequestPaymentMessage = (options) => requestPaymentContent('buildRequestPaymentMessage', options, Date.now());

/** Build a `sendPaymentMessage` that pays the request `requestMessageKey` points at. */
export const buildSendPaymentMessage = (options) => sendPaymentContent('buildSendPaymentMessage', options);

/** Build a `declinePaymentRequestMessage` for a request you received. */
export const buildDeclinePaymentRequestMessage = (key) => paymentInternals.decline('buildDeclinePaymentRequestMessage', key);

/** Build a `cancelPaymentRequestMessage` for a request you sent. */
export const buildCancelPaymentRequestMessage = (key) => paymentInternals.cancel('buildCancelPaymentRequestMessage', key);
