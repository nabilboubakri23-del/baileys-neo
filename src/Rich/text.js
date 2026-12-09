// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: text and plain content specs (text, poll, location, contact, reaction, raw).
 * Each spec builder turns `{ type, ...fields }` into `sendMessage` content.
 */
import { fail, isPlainObject, nonEmptyString, optionalString, requireArray, requireString, toMediaSource, mediaOf, headerMedia, validateButtons, validateSections, vcardOf, LIMITS, MEDIA_TYPES } from './shared.js';

export const TEXT_SPECS = {
    text: spec => {
        const text = spec.text ?? spec.body;
        if (!nonEmptyString(text)) fail('text: "text" must be a non-empty string');
        return { text };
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

    raw: spec => {
        if (!isPlainObject(spec.content)) fail('raw: "content" must be a sendMessage content object');
        return { ...spec.content };
    }
};
