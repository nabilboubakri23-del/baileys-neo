// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: the spec engine. One builder per message type turns `{ type, ...fields }` into
 * `sendMessage` content; `Rich.*` and the deprecated `sendAdvancedMessage` both use it, so every
 * type has a single implementation.
 */
import { toNativeFlowButton } from '../Utils/native-flow-buttons.js';
import { CARD_SPECS } from './cards.js';
import { INTERACTIVE_SPECS } from './interactive.js';
import { MEDIA_SPECS } from './media.js';
import { AI_SPECS, buildAiRichMessage } from './rich-response.js';
import { COMMON_FIELDS, fail, isPlainObject, nonEmptyString, toMediaSource } from './shared.js';
import { TEXT_SPECS } from './text.js';

/** Built-in spec builders, in the order `ADVANCED_MESSAGE_TYPES` lists them. */
export const BUILDERS = Object.freeze({
    text: TEXT_SPECS.text,
    image: MEDIA_SPECS.image,
    video: MEDIA_SPECS.video,
    audio: MEDIA_SPECS.audio,
    document: MEDIA_SPECS.document,
    sticker: MEDIA_SPECS.sticker,
    interactive: INTERACTIVE_SPECS.interactive,
    list: INTERACTIVE_SPECS.list,
    carousel: CARD_SPECS.carousel,
    poll: TEXT_SPECS.poll,
    location: TEXT_SPECS.location,
    contact: TEXT_SPECS.contact,
    reaction: TEXT_SPECS.reaction,
    album: MEDIA_SPECS.album,
    html: AI_SPECS.html,
    table: AI_SPECS.table,
    code: AI_SPECS.code,
    raw: TEXT_SPECS.raw
});

export const ALIASES = Object.freeze({ buttons: 'interactive', contacts: 'contact', react: 'reaction', voice: 'audio' });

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
 * AI rich types (`table`, `code`, or a custom type returning `rich`) are `rich` plans.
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
    if (typeof result.rich === 'function' || result.aiRich) {
        if (COMMON_FIELDS.some(field => spec[field] !== undefined)) fail(`${type}: AI rich messages do not take ${COMMON_FIELDS.join(', ')}`);
        // built-in AI types return `aiRich` content (as Rich.ai does); the plan builds it with the quoted message
        const build = typeof result.rich === 'function' ? result.rich : quoted => buildAiRichMessage(result.aiRich, quoted);
        return { type, kind: 'rich', build };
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
