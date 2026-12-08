// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Message Compatibility Layer.
 *
 * One shape for every kind of message:
 *
 *   await sock.sendAdvancedMessage(jid, {
 *       type: 'interactive',
 *       title: 'NEO BOT',
 *       body: 'Choose an option',
 *       footer: 'Baileys-Neo',
 *       buttons: [{ text: 'Menu', id: '.menu' }, { text: 'Site', url: 'https://example.com' }]
 *   }, { quoted: msg })
 *
 * The layer validates the spec, picks the payload the library already knows how to send
 * (sendMessage content, or an AI rich response), and always resolves to a WAMessage.
 *
 * `parseAdvancedMessage(msg)` reads a received message back into the same shape, so a bot
 * can handle interactive, list, carousel, poll and button replies without knowing protobuf.
 *
 * Custom types: `registerType(name, build)` on a compat instance (or `sock.messageCompat`).
 */
import { Boom } from '@hapi/boom';
import { generateCodeBlockContent, generateTableContent } from './rich-messages.js';
import { toNativeFlowButton } from './native-flow-buttons.js';
import { unwrapMessage } from './message-inspector.js';

const LIMITS = Object.freeze({ buttons: 10, cards: 10, pollOptions: 12, albumItems: 30, listRows: 100 });
const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];
const COMMON_FIELDS = ['mentions', 'contextInfo', 'externalAdReply', 'flags'];

const fail = message => {
    throw new Boom(message, { statusCode: 400 });
};

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array);
const nonEmptyString = value => typeof value === 'string' && value.trim() !== '';

const requireString = (spec, field, label = field) => {
    if (!nonEmptyString(spec[field])) fail(`${spec.type}: "${label}" must be a non-empty string`);
    return spec[field];
};

const optionalString = (spec, field) => {
    const value = spec[field];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') fail(`${spec.type}: "${field}" must be a string`);
    return value;
};

const requireArray = (spec, field, min, max) => {
    const value = spec[field];
    if (!Array.isArray(value)) fail(`${spec.type}: "${field}" must be an array`);
    if (value.length < min || value.length > max) fail(`${spec.type}: "${field}" needs ${min === max ? min : `${min} to ${max}`} items, got ${value.length}`);
    return value;
};

/** A media source: URL or path string, Buffer, { url }, or { stream }. */
export const toMediaSource = (source, where = 'media') => {
    if (source instanceof Uint8Array) return Buffer.isBuffer(source) ? source : Buffer.from(source);
    if (nonEmptyString(source)) return { url: source };
    if (source instanceof URL) return { url: source.toString() };
    if (isPlainObject(source) && (nonEmptyString(source.url) || source.url instanceof URL)) return { url: source.url.toString() };
    if (isPlainObject(source) && source.stream && typeof source.stream.pipe === 'function') return { stream: source.stream };
    return fail(`${where}: expected a URL, path, Buffer, { url } or { stream }`);
};

const mediaOf = (spec, where) => toMediaSource(spec.media ?? spec.url ?? spec.buffer ?? spec.path ?? spec.source, where);

/** Header media for interactive messages: { image | video | document }. */
const headerMedia = (spec, where) => {
    const present = ['image', 'video', 'document'].filter(key => spec[key] !== undefined && spec[key] !== null);
    if (present.length > 1) fail(`${where}: use only one of image, video, document`);
    if (!present.length) return {};
    const [key] = present;
    const media = toMediaSource(spec[key], `${where}.${key}`);
    return { [key]: media, ...(key === 'document' && spec.mimetype ? { mimetype: spec.mimetype } : {}) };
};

const validateButtons = (buttons, where) => {
    if (!Array.isArray(buttons)) fail(`${where}: "buttons" must be an array`);
    if (buttons.length > LIMITS.buttons) fail(`${where}: at most ${LIMITS.buttons} buttons, got ${buttons.length}`);
    buttons.forEach((button, index) => {
        try {
            toNativeFlowButton(button);
        }
        catch (error) {
            fail(`${where}: button ${index}: ${error.message}`);
        }
    });
    return buttons;
};

const validateSections = (sections, where) => {
    if (!Array.isArray(sections) || sections.length === 0) fail(`${where}: "sections" must be a non-empty array`);
    const ids = new Set();
    let rows = 0;
    const clean = sections.map((section, s) => {
        if (!isPlainObject(section) || !Array.isArray(section.rows) || section.rows.length === 0) fail(`${where}: section ${s} needs a non-empty "rows" array`);
        return {
            title: section.title ?? '',
            ...(section.highlight_label ? { highlight_label: section.highlight_label } : {}),
            rows: section.rows.map((row, r) => {
                if (!isPlainObject(row) || !nonEmptyString(row.id) || !nonEmptyString(row.title)) fail(`${where}: section ${s} row ${r} needs "id" and "title"`);
                if (ids.has(row.id)) fail(`${where}: duplicate row id "${row.id}"`);
                ids.add(row.id);
                rows++;
                return { id: row.id, title: row.title, ...(row.description ? { description: row.description } : {}), ...(row.header ? { header: row.header } : {}) };
            })
        };
    });
    if (rows > LIMITS.listRows) fail(`${where}: at most ${LIMITS.listRows} rows, got ${rows}`);
    return clean;
};

const vcardOf = (contact, index) => {
    if (!isPlainObject(contact) || !nonEmptyString(contact.name) || !(nonEmptyString(contact.phone) || typeof contact.phone === 'number')) fail(`contact: contact ${index} needs "name" and "phone"`);
    const digits = String(contact.phone).replace(/[^\d]/g, '');
    if (!digits) fail(`contact: contact ${index} has no digits in "phone"`);
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${contact.name}`];
    if (contact.org) lines.push(`ORG:${contact.org}`);
    lines.push(`TEL;type=CELL;type=VOICE;waid=${digits}:+${digits}`);
    if (contact.email) lines.push(`EMAIL:${contact.email}`);
    lines.push('END:VCARD');
    return { displayName: contact.name, vcard: lines.join('\n') };
};

// ---------- built-in types ----------

const BUILDERS = {
    text: spec => {
        const text = spec.text ?? spec.body;
        if (!nonEmptyString(text)) fail('text: "text" must be a non-empty string');
        return { text };
    },

    ...Object.fromEntries(MEDIA_TYPES.map(kind => [kind, spec => {
        const content = { [kind]: mediaOf(spec, kind) };
        const caption = optionalString(spec, 'caption');
        if (caption !== undefined && kind !== 'audio' && kind !== 'sticker') content.caption = caption;
        if (spec.mimetype) content.mimetype = spec.mimetype;
        if (kind === 'document') {
            content.mimetype = spec.mimetype || 'application/octet-stream';
            if (spec.fileName) content.fileName = spec.fileName;
        }
        if (kind === 'audio' && spec.ptt) content.ptt = true;
        if (kind === 'video' && spec.gif) content.gifPlayback = true;
        if (kind === 'video' && spec.ptv) content.ptv = true;
        if ((kind === 'image' || kind === 'video' || kind === 'audio') && spec.viewOnce) content.viewOnce = true;
        return content;
    }])),

    interactive: spec => {
        const body = spec.body ?? spec.text ?? '';
        if (typeof body !== 'string') fail('interactive: "body" must be a string');
        const buttons = validateButtons(spec.buttons ?? [], 'interactive');
        return {
            text: body,
            title: optionalString(spec, 'title') ?? '',
            subtitle: optionalString(spec, 'subtitle') ?? '',
            footer: optionalString(spec, 'footer') ?? '',
            interactiveButtons: buttons,
            ...headerMedia(spec, 'interactive')
        };
    },

    list: spec => {
        const sections = validateSections(spec.sections, 'list');
        const buttonText = spec.buttonText ?? 'Select';
        if (!nonEmptyString(buttonText)) fail('list: "buttonText" must be a non-empty string');
        return BUILDERS.interactive({ ...spec, type: 'interactive', buttons: [{ text: buttonText, sections }] });
    },

    carousel: spec => {
        const cards = requireArray(spec, 'cards', 1, LIMITS.cards).map((card, index) => {
            const where = `carousel: card ${index}`;
            if (!isPlainObject(card)) fail(`${where} must be an object`);
            const media = headerMedia(card, where);
            const header = { title: card.title ?? '' };
            if (media.image) header.imageMessage = media.image;
            if (media.video) header.videoMessage = media.video;
            if (media.document) header.documentMessage = media.document;
            const buttons = validateButtons(card.buttons ?? [], where);
            return {
                header,
                body: { text: card.body ?? '' },
                footer: { text: card.footer ?? '' },
                ...(buttons.length ? { nativeFlowMessage: { buttons: buttons.map(toNativeFlowButton) } } : {})
            };
        });
        return {
            interactiveMessage: {
                body: { text: spec.body ?? spec.text ?? '' },
                footer: { text: spec.footer ?? '' },
                header: { title: spec.title ?? '', hasMediaAttachment: false },
                carouselMessage: { cards }
            }
        };
    },

    poll: spec => {
        const name = spec.name ?? spec.question;
        if (!nonEmptyString(name)) fail('poll: "name" (or "question") must be a non-empty string');
        const values = requireArray(spec, 'options', 2, LIMITS.pollOptions);
        if (!values.every(nonEmptyString)) fail('poll: every option must be a non-empty string');
        if (new Set(values).size !== values.length) fail('poll: options must be unique');
        const selectableCount = spec.selectableCount ?? 1;
        if (!Number.isInteger(selectableCount) || selectableCount < 0 || selectableCount > values.length) fail(`poll: "selectableCount" must be 0 to ${values.length} (0 means any)`);
        return { poll: { name, values, selectableCount } };
    },

    location: spec => {
        const { latitude, longitude } = spec;
        if (typeof latitude !== 'number' || latitude < -90 || latitude > 90) fail('location: "latitude" must be a number from -90 to 90');
        if (typeof longitude !== 'number' || longitude < -180 || longitude > 180) fail('location: "longitude" must be a number from -180 to 180');
        return { location: { degreesLatitude: latitude, degreesLongitude: longitude, ...(spec.name ? { name: spec.name } : {}), ...(spec.address ? { address: spec.address } : {}) } };
    },

    contact: spec => {
        const list = spec.contacts ?? [{ name: spec.name, phone: spec.phone, org: spec.org, email: spec.email }];
        if (!Array.isArray(list) || list.length === 0) fail('contact: "contacts" must be a non-empty array');
        const contacts = list.map(vcardOf);
        return { contacts: { displayName: contacts.length === 1 ? contacts[0].displayName : `${contacts.length} contacts`, contacts } };
    },

    reaction: spec => {
        if (!isPlainObject(spec.key) || !nonEmptyString(spec.key.id)) fail('reaction: "key" must be a message key with an id');
        if (typeof spec.emoji !== 'string') fail('reaction: "emoji" must be a string ("" removes the reaction)');
        return { react: { text: spec.emoji, key: spec.key } };
    },

    album: spec => {
        const album = requireArray(spec, 'items', 2, LIMITS.albumItems).map((item, index) => {
            if (!isPlainObject(item) || (item.type !== 'image' && item.type !== 'video')) fail(`album: item ${index} needs type "image" or "video"`);
            const entry = { [item.type]: mediaOf(item, `album: item ${index}`) };
            if (item.caption) entry.caption = item.caption;
            return entry;
        });
        return { album };
    },

    table: spec => {
        requireString(spec, 'title');
        const headers = requireArray(spec, 'headers', 1, 20);
        const rows = requireArray(spec, 'rows', 1, 200);
        rows.forEach((row, index) => {
            if (!Array.isArray(row)) fail(`table: row ${index} must be an array`);
            if (row.length !== headers.length) fail(`table: row ${index} has ${row.length} cells, headers have ${headers.length}`);
        });
        return { rich: quoted => generateTableContent(spec.title, headers.map(String), rows, quoted, { footer: spec.footer, headerText: spec.headerText }) };
    },

    code: spec => {
        const code = requireString(spec, 'code');
        return { rich: quoted => generateCodeBlockContent(code, quoted, { title: spec.title, footer: spec.footer, language: spec.language || 'javascript' }) };
    },

    raw: spec => {
        if (!isPlainObject(spec.content)) fail('raw: "content" must be a sendMessage content object');
        return { ...spec.content };
    }
};

const ALIASES = Object.freeze({ buttons: 'interactive', contacts: 'contact', react: 'reaction', voice: 'audio' });

/** Built-in types, aliases included. */
export const ADVANCED_MESSAGE_TYPES = Object.freeze([...Object.keys(BUILDERS), ...Object.keys(ALIASES)]);

const applyCommon = (content, spec) => {
    if (spec.mentions !== undefined) {
        if (!Array.isArray(spec.mentions) || !spec.mentions.every(nonEmptyString)) fail(`${spec.type}: "mentions" must be an array of jids`);
        content.mentions = [...spec.mentions];
    }
    if (spec.contextInfo !== undefined) {
        if (!isPlainObject(spec.contextInfo)) fail(`${spec.type}: "contextInfo" must be an object`);
        content.contextInfo = { ...content.contextInfo, ...spec.contextInfo };
    }
    if (spec.externalAdReply !== undefined) {
        if (!isPlainObject(spec.externalAdReply)) fail(`${spec.type}: "externalAdReply" must be an object`);
        content.contextInfo = { ...content.contextInfo, externalAdReply: { ...spec.externalAdReply } };
    }
    if (spec.flags !== undefined) {
        if (!isPlainObject(spec.flags)) fail(`${spec.type}: "flags" must be an object`);
        Object.assign(content, spec.flags);
    }
    return content;
};

/**
 * Build the payload plan for a spec, without sending.
 * @returns {{ type: string, kind: 'content', content: object } | { type: string, kind: 'rich', build: (quoted?: object) => { message: object, messageId: string } }}
 */
export const buildAdvancedMessage = (spec, { types = {} } = {}) => {
    if (!isPlainObject(spec)) fail('Advanced message must be an object with a "type"');
    if (!nonEmptyString(spec.type)) fail(`Advanced message needs a "type": ${[...ADVANCED_MESSAGE_TYPES, ...Object.keys(types)].join(', ')}`);
    const type = ALIASES[spec.type] ?? spec.type;
    const builder = types[type] ?? BUILDERS[type];
    if (!builder) fail(`Unknown message type "${spec.type}". Supported: ${[...ADVANCED_MESSAGE_TYPES, ...Object.keys(types)].join(', ')}`);
    const normalized = { ...spec, type, ...(spec.type === 'voice' ? { ptt: true } : {}) };
    const result = builder(normalized, { fail, toMediaSource, toNativeFlowButton });
    if (!isPlainObject(result)) fail(`${type}: builder must return an object`);
    if (typeof result.rich === 'function') {
        if (COMMON_FIELDS.some(field => spec[field] !== undefined)) fail(`${type}: AI rich messages do not take ${COMMON_FIELDS.join(', ')}`);
        return { type, kind: 'rich', build: result.rich };
    }
    const content = applyCommon(result, normalized);
    // carousel: the builder reads context from inside interactiveMessage
    if (content.interactiveMessage && (content.contextInfo || content.mentions)) {
        const { contextInfo = {}, mentions, ...rest } = content;
        rest.interactiveMessage = {
            ...rest.interactiveMessage,
            contextInfo: { ...contextInfo, ...(mentions ? { mentionedJid: mentions } : {}) }
        };
        return { type, kind: 'content', content: rest };
    }
    return { type, kind: 'content', content };
};

/**
 * Bind the layer to a socket (anything with sendMessage and relayMessage).
 */
export const createMessageCompat = (sock, { types: initialTypes = {} } = {}) => {
    if (!sock || typeof sock.sendMessage !== 'function' || typeof sock.relayMessage !== 'function') {
        throw new Boom('createMessageCompat needs a socket with sendMessage and relayMessage', { statusCode: 400 });
    }
    const types = {};
    const register = (name, build) => {
        if (!nonEmptyString(name)) throw new Boom('registerType needs a type name', { statusCode: 400 });
        if (typeof build !== 'function') throw new Boom(`registerType("${name}") needs a build function`, { statusCode: 400 });
        if (BUILDERS[name] || ALIASES[name]) throw new Boom(`"${name}" is a built-in type`, { statusCode: 400 });
        types[name] = build;
    };
    for (const [name, build] of Object.entries(initialTypes)) register(name, build);

    const build = spec => buildAdvancedMessage(spec, { types });

    const send = async (jid, spec, options = {}) => {
        if (!nonEmptyString(jid)) fail('sendAdvancedMessage needs a jid');
        const plan = build(spec);
        if (plan.kind === 'content') return sock.sendMessage(jid, plan.content, options);
        const { message, messageId } = plan.build(options.quoted);
        // Baileys-Neo (NABIL): the socket's single send step when it has one (a full WAMessage)
        if (typeof sock.sendPreparedMessage === 'function') return sock.sendPreparedMessage(jid, message, { messageId });
        await sock.relayMessage(jid, message, { messageId });
        return {
            key: { remoteJid: jid, fromMe: true, id: messageId },
            message,
            messageTimestamp: Math.floor(Date.now() / 1000)
        };
    };

    return {
        send,
        build,
        registerType: register,
        unregisterType: name => (Object.hasOwn(types, name) ? delete types[name] : false),
        hasType: name => !!(types[name] || BUILDERS[name] || ALIASES[name]),
        types: () => [...ADVANCED_MESSAGE_TYPES, ...Object.keys(types)]
    };
};

// ---------- reading back ----------

const parseJson = text => {
    try {
        return typeof text === 'string' && text ? JSON.parse(text) : {};
    }
    catch {
        return {};
    }
};

/** Native flow button back to the shorthand the layer accepts. */
const toShorthand = button => {
    const params = parseJson(button.buttonParamsJson);
    const icon = params.icon ? { icon: params.icon } : {};
    switch (button.name) {
        case 'quick_reply': return { text: params.display_text, id: params.id, ...icon };
        case 'cta_url': return { text: params.display_text, url: params.url, ...(params.webview_interaction ? { useWebview: true } : {}), ...icon };
        case 'cta_copy': return { text: params.display_text, copy: params.copy_code, ...icon };
        case 'cta_call': return { text: params.display_text, call: params.phone_number, ...icon };
        case 'single_select': return { text: params.title, sections: params.sections, ...icon };
        default: return { name: button.name, buttonParamsJson: button.buttonParamsJson };
    }
};

const stringOr = value => (typeof value === 'string' && value !== '' ? value : undefined);

const mediaSpec = (type, node) => {
    const spec = { type };
    if (stringOr(node.caption)) spec.caption = node.caption;
    if (stringOr(node.mimetype)) spec.mimetype = node.mimetype;
    if (type === 'document' && stringOr(node.fileName)) spec.fileName = node.fileName;
    if (type === 'audio' && node.ptt) spec.ptt = true;
    if (type === 'video' && node.gifPlayback) spec.gif = true;
    return spec;
};

const dropEmpty = spec => Object.fromEntries(Object.entries(spec).filter(([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)));

/**
 * Read a received (or generated) message into the layer's spec shape.
 * Replies come back as { type: 'reply', kind, id, text }.
 */
export const parseAdvancedMessage = msg => {
    if (!msg || typeof msg !== 'object') throw new Boom('parseAdvancedMessage expects a message object', { statusCode: 400 });
    const root = 'key' in msg || 'message' in msg ? msg.message : msg;
    const { content } = unwrapMessage(root || {});
    const node = content || {};
    if (stringOr(node.conversation)) return { type: 'text', text: node.conversation };
    if (node.extendedTextMessage) {
        const mentions = node.extendedTextMessage.contextInfo?.mentionedJid;
        return dropEmpty({ type: 'text', text: node.extendedTextMessage.text ?? '', mentions: mentions?.length ? [...mentions] : undefined });
    }
    for (const kind of MEDIA_TYPES) {
        if (node[`${kind}Message`]) return mediaSpec(kind, node[`${kind}Message`]);
    }
    if (node.interactiveMessage) {
        const im = node.interactiveMessage;
        if (im.carouselMessage) {
            return dropEmpty({
                type: 'carousel',
                body: im.body?.text,
                footer: im.footer?.text,
                cards: (im.carouselMessage.cards || []).map(card => dropEmpty({
                    title: card.header?.title,
                    body: card.body?.text,
                    footer: card.footer?.text,
                    buttons: (card.nativeFlowMessage?.buttons || []).map(toShorthand)
                }))
            });
        }
        const buttons = (im.nativeFlowMessage?.buttons || []).map(toShorthand);
        if (buttons.length === 1 && buttons[0].sections) {
            return dropEmpty({ type: 'list', title: im.header?.title, body: im.body?.text, footer: im.footer?.text, buttonText: buttons[0].text, sections: buttons[0].sections });
        }
        return dropEmpty({ type: 'interactive', title: im.header?.title, subtitle: im.header?.subtitle, body: im.body?.text, footer: im.footer?.text, buttons });
    }
    const poll = node.pollCreationMessage || node.pollCreationMessageV2 || node.pollCreationMessageV3;
    if (poll) return { type: 'poll', name: poll.name, options: (poll.options || []).map(o => o.optionName), selectableCount: poll.selectableOptionsCount ?? 0 };
    if (node.locationMessage) {
        const l = node.locationMessage;
        return dropEmpty({ type: 'location', latitude: l.degreesLatitude, longitude: l.degreesLongitude, name: stringOr(l.name), address: stringOr(l.address) });
    }
    if (node.contactMessage || node.contactsArrayMessage) {
        const list = node.contactMessage ? [node.contactMessage] : node.contactsArrayMessage.contacts || [];
        return {
            type: 'contact',
            contacts: list.map(c => dropEmpty({
                name: c.displayName,
                phone: (/waid=(\d+)/.exec(c.vcard || '') || [])[1],
                org: (/^ORG:(.*)$/m.exec(c.vcard || '') || [])[1]
            }))
        };
    }
    if (node.reactionMessage) return { type: 'reaction', key: node.reactionMessage.key, emoji: node.reactionMessage.text ?? '' };
    if (node.interactiveResponseMessage) {
        const flow = node.interactiveResponseMessage.nativeFlowResponseMessage;
        const params = parseJson(flow?.paramsJson);
        return dropEmpty({ type: 'reply', kind: flow?.name || 'native_flow', id: params.id ?? params.selected_row_id, text: node.interactiveResponseMessage.body?.text, params });
    }
    if (node.buttonsResponseMessage) return dropEmpty({ type: 'reply', kind: 'buttons', id: node.buttonsResponseMessage.selectedButtonId, text: node.buttonsResponseMessage.selectedDisplayText });
    if (node.listResponseMessage) return dropEmpty({ type: 'reply', kind: 'list', id: node.listResponseMessage.singleSelectReply?.selectedRowId, text: node.listResponseMessage.title });
    if (node.templateButtonReplyMessage) return dropEmpty({ type: 'reply', kind: 'template', id: node.templateButtonReplyMessage.selectedId, text: node.templateButtonReplyMessage.selectedDisplayText });
    if (node.richResponseMessage) return { type: 'ai-rich', submessages: (node.richResponseMessage.submessages || []).length };
    return { type: 'unknown', keys: Object.keys(node).filter(key => node[key] !== null && node[key] !== undefined) };
};
