// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rich: native flow specs (interactive buttons, single-select lists).
 */
import { fail, isPlainObject, nonEmptyString, optionalString, requireArray, requireString, toMediaSource, mediaOf, headerMedia, validateButtons, validateSections, vcardOf, LIMITS, MEDIA_TYPES } from './shared.js';

export const INTERACTIVE_SPECS = {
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
        return INTERACTIVE_SPECS.interactive({ ...spec, type: 'interactive', buttons: [{ text: buttonText, sections }] });
    }
};
