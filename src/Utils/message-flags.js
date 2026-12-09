// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';
import { randomUUID } from 'crypto';

/**
 * Message flags: options on sendMessage content that wrap or mark the message.
 *
 *   spoiler: true                 hide the content behind a spoiler (contextInfo.isSpoiler + spoilerMessage)
 *   groupStatus: true             post as a group status (contextInfo.isGroupStatus + groupStatusMessageV2)
 *   isLottie: true                send a sticker as a Lottie (animated vector) sticker
 *   viewOnceV2: true              view once through viewOnceMessageV2
 *   viewOnceV2Extension: true     view once through viewOnceMessageV2Extension
 *   interactiveAsTemplate: true   send an interactive message as templateMessage.interactiveMessageTemplate
 *   templateId: string            template id used with interactiveAsTemplate (optional)
 *
 * Context flags are set on the real content first, then wrappers are applied from
 * the inside out: template > lottie > view once > spoiler > group status.
 */

export const MESSAGE_FLAGS = Object.freeze([
    'spoiler',
    'groupStatus',
    'isLottie',
    'viewOnceV2',
    'viewOnceV2Extension',
    'interactiveAsTemplate'
]);

const VIEW_ONCE_MEDIA = ['imageMessage', 'videoMessage', 'audioMessage'];

const contentKey = (m) => Object.keys(m).find((key) => key !== 'messageContextInfo' && m[key] != null);

const isOn = (content, flag) => !!content && typeof content === 'object' && content[flag] === true;

/** True when the content asks for at least one flag. */
export const hasMessageFlags = (content) => MESSAGE_FLAGS.some((flag) => isOn(content, flag));

/** The real content, inside any { message } wrapper such as viewOnceMessage. */
const innermost = (m) => {
    let current = m;
    for (let depth = 0; depth < 5; depth++) {
        const key = contentKey(current);
        const next = key && current[key]?.message;
        if (!next || typeof next !== 'object' || Object.keys(current[key]).length !== 1) {
            return current;
        }
        current = next;
    }
    return current;
};

/** Set a contextInfo field on the message's own content. */
const setContextFlag = (m, field) => {
    const target = innermost(m);
    const key = contentKey(target);
    const inner = key && target[key];
    if (!inner || typeof inner !== 'object') {
        throw new Rift('INVALID_ARGUMENT', `Cannot set ${field} on this message type`, { operation: 'setContextFlag' });
    }
    inner.contextInfo = { ...(inner.contextInfo || {}), [field]: true };
};

/** Move messageContextInfo to the outside so it stays on the top-level message. */
const wrap = (m, wrapper) => {
    const { messageContextInfo, ...message } = m;
    return {
        [wrapper]: { message },
        ...(messageContextInfo ? { messageContextInfo } : {})
    };
};

/**
 * Apply the flags in `content` to the generated message `m`.
 * Returns `m` unchanged when no flag is set.
 * @param {object} m generated message content (e.g. { imageMessage })
 * @param {object} content the content passed to sendMessage
 */
export const applyMessageFlags = (m, content) => {
    if (!hasMessageFlags(content) || !m || typeof m !== 'object') {
        return m;
    }
    if (m.protocolMessage) {
        throw new Rift('INVALID_ARGUMENT', 'Message flags cannot be combined with edit, delete or other protocol messages', { operation: 'applyMessageFlags' });
    }
    const viewOnceFlags = ['viewOnce', 'viewOnceV2', 'viewOnceV2Extension'].filter((flag) => isOn(content, flag));
    if (viewOnceFlags.length > 1) {
        throw new Rift('INVALID_ARGUMENT', `Use only one of: ${viewOnceFlags.join(', ')}`, { operation: 'applyMessageFlags' });
    }
    let message = m;
    // 1. context flags on the real content
    if (isOn(content, 'spoiler')) {
        setContextFlag(message, 'isSpoiler');
    }
    if (isOn(content, 'groupStatus')) {
        setContextFlag(message, 'isGroupStatus');
    }
    // 2. interactive message as template
    if (isOn(content, 'interactiveAsTemplate')) {
        // Baileys-Neo (NABIL): interactive builders wrap their output in viewOnceMessage; convert inside
        // the wrapper (found by the live check: `interactiveButtons` + `interactiveAsTemplate` threw)
        const wrapperKey = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']
            .find((key) => message[key]?.message?.interactiveMessage);
        const holder = wrapperKey ? message[wrapperKey].message : message;
        if (!holder.interactiveMessage) {
            throw new Rift('INVALID_ARGUMENT', 'interactiveAsTemplate needs an interactive message', { operation: 'applyMessageFlags', field: 'interactiveAsTemplate' });
        }
        const { interactiveMessage, ...rest } = holder;
        const converted = {
            ...rest,
            templateMessage: {
                templateId: typeof content.templateId === 'string' && content.templateId ? content.templateId : randomUUID(),
                interactiveMessageTemplate: interactiveMessage
            }
        };
        message = wrapperKey ? { ...message, [wrapperKey]: { ...message[wrapperKey], message: converted } } : converted;
    }
    // 3. Lottie sticker
    if (isOn(content, 'isLottie')) {
        if (!message.stickerMessage) {
            throw new Rift('INVALID_ARGUMENT', 'isLottie is only for stickers', { operation: 'applyMessageFlags', field: 'isLottie' });
        }
        message.stickerMessage.isLottie = true;
        message = wrap(message, 'lottieStickerMessage');
    }
    // 4. view once V2 / V2 extension
    const viewOnceWrapper = isOn(content, 'viewOnceV2')
        ? 'viewOnceMessageV2'
        : isOn(content, 'viewOnceV2Extension')
            ? 'viewOnceMessageV2Extension'
            : undefined;
    if (viewOnceWrapper) {
        const key = contentKey(message);
        if (!VIEW_ONCE_MEDIA.includes(key)) {
            throw new Rift('INVALID_ARGUMENT', 'View once is only for image, video and audio messages', { operation: 'applyMessageFlags' });
        }
        message[key].viewOnce = true;
        message = wrap(message, viewOnceWrapper);
    }
    // 5. spoiler, then group status as the outermost wrapper
    if (isOn(content, 'spoiler')) {
        message = wrap(message, 'spoilerMessage');
    }
    if (isOn(content, 'groupStatus')) {
        message = wrap(message, 'groupStatusMessageV2');
    }
    return message;
};
