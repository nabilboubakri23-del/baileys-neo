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
import { Rift } from '../Rift/index.js';
import { unwrapMessage } from './message-inspector.js';
// Baileys-Neo (NABIL): the spec builders moved to src/Rich, the single implementation behind
// Rich.* and this layer; this layer is deprecated in favour of Rich (removed in v4)
import { ADVANCED_MESSAGE_TYPES, ALIASES, BUILDERS, buildAdvancedMessage } from '../Rich/specs.js';
import { fail, MEDIA_TYPES, nonEmptyString, toMediaSource } from '../Rich/shared.js';
import { warnDeprecated } from '../Rich/deprecation.js';
export { ADVANCED_MESSAGE_TYPES, buildAdvancedMessage, toMediaSource };

/**
 * Bind the layer to a socket (anything with sendMessage and relayMessage).
 */
export const createMessageCompat = (sock, { types: initialTypes = {} } = {}) => {
    if (!sock || typeof sock.sendMessage !== 'function' || typeof sock.relayMessage !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'createMessageCompat needs a socket with sendMessage and relayMessage', { operation: 'createMessageCompat', field: 'sock' });
    }
    const types = {};
    const register = (name, build) => {
        if (!nonEmptyString(name)) throw new Rift('INVALID_ARGUMENT', 'registerType needs a type name', { operation: 'registerType', field: 'name' });
        if (typeof build !== 'function') throw new Rift('INVALID_ARGUMENT', `registerType("${name}") needs a build function`, { operation: 'registerType', field: 'build' });
        if (BUILDERS[name] || ALIASES[name]) throw new Rift('INVALID_ARGUMENT', `"${name}" is a built-in type`, { operation: 'registerType', field: 'name' });
        types[name] = build;
    };
    for (const [name, build] of Object.entries(initialTypes)) register(name, build);

    const build = spec => {
        warnDeprecated('NEO_DEP_COMPAT');
        return buildAdvancedMessage(spec, { types });
    };

    const send = async (jid, spec, options = {}) => {
        warnDeprecated('NEO_DEP_COMPAT');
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
    if (!msg || typeof msg !== 'object') throw new Rift('INVALID_ARGUMENT', 'parseAdvancedMessage expects a message object', { operation: 'parseAdvancedMessage', field: 'message' });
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
