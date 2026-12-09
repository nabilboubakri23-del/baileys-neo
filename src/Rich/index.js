// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: the one way to build a message.
 *
 * Every function is synchronous and returns plain `sendMessage` content; the socket uploads,
 * encrypts and sends it. Building and sending stay apart:
 *
 *   import { Rich } from 'baileys-neo'
 *
 *   await sock.sendMessage(jid, Rich.text('Salam'))
 *   await sock.sendMessage(jid, Rich.image(buffer, { caption: 'Image' }))
 *   await sock.sendMessage(jid, Rich.buttons('Choose', [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }]))
 *   await sock.sendMessage(jid, Rich.ai.table('Plans', ['Plan', 'Price'], [['Pro', '9']]), { quoted })
 *
 * Validated types (text, media, buttons, list, carousel, poll, location, contact, reaction,
 * album, AI rich) fail with a 400 Boom before anything is sent; the rest pass their fields to
 * `sendMessage` as they are. `docs/MESSAGES.md` lists every type with its Rich function.
 */
import { ai } from './rich-response.js';
import { buildAdvancedMessage } from './specs.js';
import { fail, isPlainObject } from './shared.js';

/** Options of a builder: absent is `{}`, anything but an object is a 400. */
const optionsOf = (name, value) => {
    if (value === undefined || value === null) return {};
    if (!isPlainObject(value)) fail(`Rich.${name}: options must be an object`);
    return value;
};

/** Content from the spec engine: `{ type, ...fields }` plus the common fields in `options`. */
const spec = (type, fields, options) => buildAdvancedMessage({ ...optionsOf(type, options), ...fields, type }).content;

const requireKey = (name, key) => {
    if (!isPlainObject(key) || typeof key.id !== 'string' || !key.id) fail(`Rich.${name}: expected a message key with an id`);
    return key;
};

const requireObject = (name, value) => {
    if (!isPlainObject(value)) fail(`Rich.${name}: expected an object`);
    return value;
};

const media = (type) => (source, options) => spec(type, { media: source }, options);

/** `Rich`: builders for every message type (see docs/api/rich.md). */
export const Rich = Object.freeze({
    // text and plain content
    text: (text, options) => spec('text', { text }, options),
    location: (latitude, longitude, options) => spec('location', { latitude, longitude }, options),
    contact: (contacts, options) => spec('contact', Array.isArray(contacts) ? { contacts } : { contacts: [contacts] }, options),
    reaction: (key, emoji) => spec('reaction', { key, emoji }),
    poll: (name, values, options) => spec('poll', { name, options: values }, options),
    edit: (key, text) => ({ text: spec('text', { text }).text, edit: requireKey('edit', key) }),
    delete: (key) => ({ delete: requireKey('delete', key) }),
    forward: (message, options) => ({ forward: requireObject('forward', message), ...(optionsOf('forward', options).force ? { force: true } : {}) }),
    pin: (key, options) => {
        const { time = 86400, unpin = false } = optionsOf('pin', options);
        if (!unpin && !(Number.isInteger(time) && time > 0)) fail('Rich.pin: "time" must be a positive whole number of seconds');
        return { pin: requireKey('pin', key), type: unpin ? 2 : 1, ...(unpin ? {} : { time }) };
    },
    keepInChat: (key, options) => ({ keepInChat: requireKey('keepInChat', key), ...(optionsOf('keepInChat', options).undo ? { undo: true } : {}) }),
    disappearing: (seconds) => ({ disappearingMessagesInChat: seconds }),
    event: (event) => ({ event: requireObject('event', event) }),
    groupInvite: (invite) => ({ groupInvite: requireObject('groupInvite', invite) }),
    paymentInvite: (invite) => ({ paymentInvite: requireObject('paymentInvite', invite) }),
    invoice: (invoice) => ({ invoice: requireObject('invoice', invoice) }),
    product: (product) => ({ product: requireObject('product', product) }),
    stickerPack: (pack) => ({ stickerPack: requireObject('stickerPack', pack) }),
    sharePhoneNumber: () => ({ sharePhoneNumber: true }),
    requestPhoneNumber: () => ({ requestPhoneNumber: true }),
    limitSharing: (enabled = true) => ({ limitSharing: enabled }),
    // replies
    buttonReply: (reply, type = 'template') => ({ buttonReply: requireObject('buttonReply', reply), type }),
    listReply: (reply) => ({ listReply: requireObject('listReply', reply) }),
    flowReply: (reply) => ({ flowReply: requireObject('flowReply', reply) }),
    // media
    image: media('image'),
    video: media('video'),
    audio: media('audio'),
    voice: (source, options) => spec('audio', { media: source, ptt: true }, options),
    document: media('document'),
    sticker: media('sticker'),
    ptv: (source) => ({ video: spec('video', { media: source }).video, ptv: true }),
    album: (items, options) => spec('album', {
        items: (Array.isArray(items) ? items : []).map((item) => {
            const type = isPlainObject(item) && (item.image ? 'image' : item.video ? 'video' : undefined);
            return type ? { type, media: item[type], ...(item.caption ? { caption: item.caption } : {}) } : item;
        })
    }, options),
    albumParent: (counts) => {
        const { expectedImageCount = 0, expectedVideoCount = 0 } = optionsOf('albumParent', counts);
        return { album: { expectedImageCount, expectedVideoCount } };
    },
    // native flow and cards
    buttons: (body, buttons, options) => spec('interactive', { body, buttons }, options),
    list: (body, buttonText, sections, options) => spec('list', { body, buttonText, sections }, options),
    carousel: (cards, options) => spec('carousel', { cards }, options),
    interactive: (message) => ({ interactiveMessage: requireObject('interactive', message) }),
    // Baileys-Neo commerce and group content
    requestPayment: (request) => ({ requestPaymentMessage: requireObject('requestPayment', request) }),
    productCard: (product) => ({ productMessage: requireObject('productCard', product) }),
    eventMessage: (event) => ({ eventMessage: requireObject('eventMessage', event) }),
    pollResult: (name, votes) => ({ pollResultMessage: { name, pollVotes: votes } }),
    groupStory: (content) => ({ groupStatusMessage: requireObject('groupStory', content) }),
    // AI rich responses
    ai
});
