// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: shared validation. Every builder fails with a 400 Rift naming the type and
 * the field, so a mistake is reported before anything is uploaded or sent.
 */
import { Rift } from '../Rift/index.js';
import { toNativeFlowButton } from '../Utils/native-flow-buttons.js';

export const LIMITS = Object.freeze({ buttons: 10, cards: 10, pollOptions: 12, albumItems: 30, listRows: 100 });
export const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];
export const COMMON_FIELDS = ['mentions', 'contextInfo', 'externalAdReply', 'flags'];

/**
 * Rich messages all read `<where>: "<field>" must ...` (or `<where>: ...`), so the type and the
 * field are taken from that fixed shape here, once, instead of being guessed by Rift.
 * test/rich.test.mjs checks the shape for every builder.
 */
const WHERE_PATTERN = /^([A-Za-z_$][\w$]*(?:\.[\w$]+)*): /;
const FIELD_PATTERN = /^[^:]+: "([\w$.]+)" /;
export const richLocation = message => ({
    operation: WHERE_PATTERN.exec(message)?.[1],
    field: FIELD_PATTERN.exec(message)?.[1]
});

export const fail = (message, details) => {
    throw new Rift('INVALID_ARGUMENT', message, { ...richLocation(message), ...details });
};

export const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array);
export const nonEmptyString = value => typeof value === 'string' && value.trim() !== '';

export const requireString = (spec, field, label = field) => {
    if (!nonEmptyString(spec[field])) fail(`${spec.type}: "${label}" must be a non-empty string`);
    return spec[field];
};

export const optionalString = (spec, field) => {
    const value = spec[field];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') fail(`${spec.type}: "${field}" must be a string`);
    return value;
};

export const requireArray = (spec, field, min, max) => {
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

export const mediaOf = (spec, where) => toMediaSource(spec.media ?? spec.url ?? spec.buffer ?? spec.path ?? spec.source, where);

/** Header media for interactive messages: { image | video | document }. */
export const headerMedia = (spec, where) => {
    const present = ['image', 'video', 'document'].filter(key => spec[key] !== undefined && spec[key] !== null);
    if (present.length > 1) fail(`${where}: use only one of image, video, document`);
    if (!present.length) return {};
    const [key] = present;
    const media = toMediaSource(spec[key], `${where}.${key}`);
    return { [key]: media, ...(key === 'document' && spec.mimetype ? { mimetype: spec.mimetype } : {}) };
};

export const validateButtons = (buttons, where) => {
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

export const validateSections = (sections, where) => {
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

export const vcardOf = (contact, index) => {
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
