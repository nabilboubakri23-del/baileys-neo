// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0.
// iOS interactive compatibility: interactive buttons often fail when the
// bot account is paired from iPhone (platform ios / smbi). This layer detects
// the paired device and falls back to a readable text menu instead of a payload
// that never shows buttons on the recipient side.
// Adapted from toxic/Baileys sendInteractive and extended for Neo.

import { Rift } from '../Rift/index.js';
import { makeUsernameSocket } from './username.js';

/** Platforms treated as iOS for interactive fallback. */
export const IOS_PLATFORMS = Object.freeze(['ios', 'smbi', 'iphone', 'ipad']);

/**
 * Normalize and read the paired-device platform from auth creds.
 * @param {{ platform?: string } | undefined} creds
 */
export const getPairedPlatform = (creds) => {
    const raw = creds?.platform;
    if (typeof raw !== 'string' || !raw.trim()) return '';
    return raw.trim().toLowerCase();
};

/**
 * True when the linked primary device is iOS / iPhone-family.
 * @param {{ platform?: string } | undefined} creds
 */
export const isIOSDevice = (creds) => {
    const platform = getPairedPlatform(creds);
    if (!platform) return false;
    return IOS_PLATFORMS.some((p) => platform === p || platform.includes(p));
};

/**
 * Turn interactive content into a plain text block that still lists every action.
 * Useful as iOS fallback so the user always sees options.
 *
 * @param {object} content
 * @param {string} [content.text]
 * @param {string} [content.body]
 * @param {string} [content.title]
 * @param {string} [content.subtitle]
 * @param {string} [content.footer]
 * @param {Array<{ text?: string; id?: string; name?: string; url?: string; copyCode?: string; phoneNumber?: string; buttonParamsJson?: string }>} [content.buttons]
 * @param {Array<{ text?: string; id?: string; name?: string; buttonParamsJson?: string }>} [content.interactiveButtons]
 */
export const formatInteractiveAsText = (content = {}) => {
    const lines = [];
    const title = content.title || content.header?.title;
    const subtitle = content.subtitle || content.header?.subtitle;
    const body = content.text || content.body || '';
    const footer = content.footer;

    if (title) lines.push(String(title));
    if (subtitle) lines.push(String(subtitle));
    if (body) lines.push(String(body));

    const buttons = [...(Array.isArray(content.buttons) ? content.buttons : []), ...(Array.isArray(content.interactiveButtons) ? content.interactiveButtons : [])];

    if (buttons.length) {
        lines.push('');
        lines.push('— options —');
        buttons.forEach((btn, index) => {
            const n = index + 1;
            let label = btn.text || btn.displayText || btn.name || `Option ${n}`;
            let extra = '';

            let params = {};
            if (typeof btn.buttonParamsJson === 'string') {
                try {
                    params = JSON.parse(btn.buttonParamsJson);
                } catch {
                    params = {};
                }
            }

            const display = params.display_text || params.displayText || label;
            const url = btn.url || params.url || params.landing_page_url;
            const copy = btn.copyCode || params.copy_code || params.copyCode;
            const phone = btn.phoneNumber || params.phone_number || params.phoneNumber;
            const id = btn.id || params.id;

            label = display;
            if (url) extra = ` → ${url}`;
            else if (copy) extra = ` → copy: ${copy}`;
            else if (phone) extra = ` → call: ${phone}`;
            else if (id) extra = ` [${id}]`;

            lines.push(`${n}. ${label}${extra}`);
        });
    }

    if (footer) {
        lines.push('');
        lines.push(String(footer));
    }

    return lines.join('\n').trim() || body || '';
};

/** His button shape (text plus buttonParamsJson params) becomes the shorthand this library builds. */
const toSendableButtons = (buttons = []) =>
    buttons.map((button, index) => {
        if (!button || typeof button !== 'object') return button;
        if (button.name) return button;
        let params = {};
        if (typeof button.buttonParamsJson === 'string') {
            try {
                params = JSON.parse(button.buttonParamsJson);
            } catch {
                params = {};
            }
        }
        const text = button.text || params.display_text || params.displayText || `Option ${index + 1}`;
        const url = button.url || params.url || params.landing_page_url;
        const copy = button.copyCode || params.copy_code || params.copyCode;
        const call = button.phoneNumber || params.phone_number || params.phoneNumber;
        const id = button.id || params.id;
        if (url) return { text, url };
        if (copy) return { text, copy };
        if (call) return { text, call };
        return { text, id: id || `option-${index + 1}` };
    });

const fail = (method, message, field) => {
    throw new Rift('INVALID_ARGUMENT', `${method}: ${message}`, { ...{ operation: method }, ...(field ? { field } : {}) });
};

/**
 * Baileys-Neo iOS interactive compatibility layer.
 *
 * @param {import('../Types/index.js').SocketConfig} config
 */
export const makeIOSCompatSocket = (config) => {
    const sock = makeUsernameSocket(config);
    const { authState } = sock;
    const logger = config.logger;

    const pairedIsIOS = () => isIOSDevice(authState.creds);

    const getPlatform = () => getPairedPlatform(authState.creds);

    /**
     * Send interactive content with automatic iOS-safe fallback.
     *
     * Modes:
     * - auto (default): interactive on non-iOS, text menu on iOS
     * - forceInteractive: always try interactive payload
     * - forceText: always send text menu
     *
     * @param {string} jid
     * @param {string|object} contentOrText — plain text body, or full interactive content object
     * @param {object} [options]
     * @param {string} [options.title]
     * @param {string} [options.subtitle]
     * @param {string} [options.footer]
     * @param {string} [options.buttonName='inapp_signup'] — single native-flow button name when using text shortcut
     * @param {Array} [options.buttons]
     * @param {Array} [options.interactiveButtons]
     * @param {object} [options.quoted]
     * @param {'auto'|'forceInteractive'|'forceText'} [options.mode='auto']
     * @param {boolean} [options.includeButtonIdsInText=true]
     */
    const sendInteractive = async (jid, contentOrText, options = {}) => {
        if (typeof jid !== 'string' || !jid.includes('@')) {
            fail('sendInteractive', 'jid must be a valid chat jid', 'jid');
        }

        const { title = 'Bot', subtitle = '', footer = '', buttonName = 'inapp_signup', buttons, interactiveButtons, quoted, mode = 'auto', ...rest } = options;

        if (!['auto', 'forceInteractive', 'forceText'].includes(mode)) {
            fail('sendInteractive', "mode must be 'auto' | 'forceInteractive' | 'forceText'", 'mode');
        }

        let content;
        if (typeof contentOrText === 'string') {
            content = {
                text: contentOrText,
                title,
                subtitle,
                footer,
                interactiveButtons: interactiveButtons ||
                    buttons || [
                        {
                            name: buttonName,
                            buttonParamsJson: JSON.stringify({ display_text: contentOrText }),
                        },
                    ],
            };
        } else if (contentOrText && typeof contentOrText === 'object') {
            content = {
                ...contentOrText,
                title: contentOrText.title ?? title,
                subtitle: contentOrText.subtitle ?? subtitle,
                footer: contentOrText.footer ?? footer,
                interactiveButtons: contentOrText.interactiveButtons || interactiveButtons || contentOrText.buttons || buttons,
            };
        } else {
            fail('sendInteractive', 'contentOrText must be a string body or content object', 'contentOrText');
        }

        const ios = pairedIsIOS();
        const useText = mode === 'forceText' || (mode === 'auto' && ios);

        if (useText) {
            const text = formatInteractiveAsText(content);
            logger?.debug({ jid, platform: getPlatform(), mode }, 'ios-compat: sending interactive as text fallback');
            const msg = await sock.sendMessage(jid, { text }, { quoted, ...rest });
            return {
                mode: 'text',
                iosFallback: ios && mode === 'auto',
                platform: getPlatform() || null,
                message: msg,
            };
        }

        // Prefer Neo native interactive shape when available
        const payload = {
            text: content.text || content.body || '',
            title: content.title || '',
            subtitle: content.subtitle || '',
            footer: content.footer || '',
            interactiveButtons: toSendableButtons(content.interactiveButtons || content.buttons || []),
        };

        logger?.debug({ jid, platform: getPlatform(), mode, buttons: payload.interactiveButtons?.length }, 'ios-compat: sending interactive payload');

        try {
            const msg = await sock.sendMessage(
                jid,
                {
                    text: payload.text,
                    title: payload.title,
                    subtitle: payload.subtitle,
                    footer: payload.footer,
                    interactiveButtons: payload.interactiveButtons,
                },
                { quoted, ...rest },
            );
            return {
                mode: 'interactive',
                iosFallback: false,
                platform: getPlatform() || null,
                message: msg,
            };
        } catch (err) {
            // Last-resort: if interactive send fails for any reason, fall back to text
            logger?.warn({ err, jid }, 'ios-compat: interactive send failed, falling back to text');
            const text = formatInteractiveAsText(content);
            const msg = await sock.sendMessage(jid, { text }, { quoted, ...rest });
            return {
                mode: 'text',
                iosFallback: true,
                errorFallback: true,
                platform: getPlatform() || null,
                message: msg,
                error: err,
            };
        }
    };

    /** Alias used in toxic docs / bots. */
    const inappsignup = (jid, text, options) => sendInteractive(jid, text, options);
    const inapp_signup = inappsignup;

    /**
     * Send a multi-button interactive message with the same iOS policy.
     */
    const sendInteractiveButtons = async (jid, content, options = {}) => {
        if (!content || typeof content !== 'object') {
            fail('sendInteractiveButtons', 'content must be an object with text/buttons', 'content');
        }
        return sendInteractive(jid, content, options);
    };

    return {
        ...sock,

        isIOSDevice: pairedIsIOS,
        getPairedPlatform: getPlatform,
        formatInteractiveAsText,

        sendInteractive,
        sendInteractiveButtons,
        inappsignup,
        inapp_signup,

        IOS_PLATFORMS,
    };
};
