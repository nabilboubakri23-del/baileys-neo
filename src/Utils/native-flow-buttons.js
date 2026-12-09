// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';

/**
 * Native flow buttons with custom icons.
 *
 * A button is either raw ({ name, buttonParamsJson }) or a shorthand:
 *
 *   { text, id, icon }               quick reply
 *   { text, copy, icon }             copy code
 *   { text, url, useWebview, icon }  open link
 *   { text, call, icon }             call number
 *   { text, sections, icon }         list (single_select)
 *
 * `icon` is sent upper-case in buttonParamsJson (e.g. 'DOCUMENT', 'PROMOTION', 'REVIEW').
 * Raw buttons keep their params; only their icon is normalized.
 */

const normalizeIcon = (icon) => (typeof icon === 'string' && icon.trim() ? icon.trim().toUpperCase() : undefined);

const withIcon = (params, icon) => {
    const value = normalizeIcon(icon ?? params.icon);
    const { icon: _drop, ...rest } = params;
    return value ? { ...rest, icon: value } : rest;
};

const SHORTHANDS = [
    ['id', 'quick_reply', (b) => ({ display_text: b.text, id: b.id })],
    ['copy', 'cta_copy', (b) => ({ display_text: b.text, copy_code: b.copy })],
    ['url', 'cta_url', (b) => ({ display_text: b.text, url: b.url, merchant_url: b.url, webview_interaction: !!b.useWebview })],
    ['call', 'cta_call', (b) => ({ display_text: b.text, phone_number: b.call })],
    ['sections', 'single_select', (b) => ({ title: b.text, sections: b.sections })]
];

/**
 * Turn one button (raw or shorthand) into a native flow button.
 * @returns {{ name: string, buttonParamsJson: string }}
 */
export const toNativeFlowButton = (button) => {
    if (!button || typeof button !== 'object') {
        throw new Rift('INVALID_ARGUMENT', 'Button must be an object', { operation: 'toNativeFlowButton', field: 'button' });
    }
    if (button.name) {
        const raw = button.buttonParamsJson;
        if (typeof raw === 'string' && button.icon === undefined && !raw.includes('"icon"')) {
            return { name: button.name, buttonParamsJson: raw };
        }
        let params;
        try {
            params = typeof raw === 'string' ? (raw ? JSON.parse(raw) : {}) : { ...(raw || {}) };
        }
        catch (error) {
            // Baileys-Neo (NABIL): a malformed buttonParamsJson is a caller error, not a SyntaxError
            throw new Rift('INVALID_ARGUMENT', `Button "${button.name}": buttonParamsJson is not valid JSON`, { operation: 'toNativeFlowButton', field: 'buttonParamsJson', cause: error });
        }
        return { name: button.name, buttonParamsJson: JSON.stringify(withIcon(params, button.icon)) };
    }
    const text = button.text ?? button.buttonText ?? button.displayText;
    for (const [field, name, build] of SHORTHANDS) {
        if (button[field] !== undefined && button[field] !== null && button[field] !== '') {
            if (!text) {
                throw new Rift('INVALID_ARGUMENT', `Button "${field}" needs a text`, { operation: 'toNativeFlowButton', field: 'text' });
            }
            return { name, buttonParamsJson: JSON.stringify(withIcon(build({ ...button, text }), button.icon)) };
        }
    }
    throw new Rift('INVALID_ARGUMENT', 'Button needs a name, or one of: id, copy, url, call, sections', { operation: 'toNativeFlowButton', field: 'button' });
};

/** Normalize a list of buttons (raw or shorthand). */
export const toNativeFlowButtons = (buttons = []) => {
    if (!Array.isArray(buttons)) {
        throw new Rift('INVALID_ARGUMENT', 'buttons must be an array', { operation: 'toNativeFlowButtons', field: 'buttons' });
    }
    return buttons.map(toNativeFlowButton);
};
