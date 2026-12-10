/**
 * Baileys-Neo Flow Reply Helpers.
 *
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 * One reader and one builder for every kind of interactive reply WhatsApp delivers:
 *   - classic buttons        buttonsResponseMessage
 *   - list rows              listResponseMessage
 *   - template buttons       templateButtonReplyMessage
 *   - native flow buttons    interactiveResponseMessage (quick_reply, single_select, cta_*, ...)
 *   - WhatsApp Flows         interactiveResponseMessage named `flow` / nfm, with the form fields
 *
 *   const reply = parseFlowReply(msg)          // { kind, id, text, params, flow, quoted, ... }
 *   const router = createFlowReplyRouter()
 *       .on('.menu', reply => ...)
 *       .on(/^buy:/, reply => ...)
 *       .onFlow('signup_token', reply => ...)
 *   sock.ev.on('messages.upsert', ({ messages }) => messages.forEach(m => router.handle(m)))
 *
 *   await sock.sendMessage(jid, { flowReply: { name: 'quick_reply', id: '.menu', text: 'Menu' } }, { quoted })
 */
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import { unwrapMessage } from './message-inspector.js';

/** The reply kinds `parseFlowReply` reports. */
export const FLOW_REPLY_KINDS = Object.freeze(['buttons', 'list', 'template', 'native_flow']);

/** Native flow response names WhatsApp uses for form submissions. */
const FLOW_SUBMISSION_NAMES = new Set(['flow', 'galaxy_message', 'nfm_reply']);

const parseJson = (text) => {
    if (typeof text !== 'string' || !text) {
        return {};
    }
    try {
        const value = JSON.parse(text);
        return value && typeof value === 'object' && !Array.isArray(value) ? value : { value };
    }
    catch {
        return { raw: text };
    }
};

const dropEmpty = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== null && value !== ''));

const quotedOf = (contextInfo) => contextInfo?.stanzaId
    ? dropEmpty({ id: contextInfo.stanzaId, participant: contextInfo.participant, remoteJid: contextInfo.remoteJid })
    : undefined;

/** Accept a WAMessage, a proto.IMessage, or already unwrapped content. */
const contentOf = (input) => {
    const message = input && typeof input === 'object' && 'message' in input && input.key ? input.message : input;
    return message ? unwrapMessage(message).content : undefined;
};

/**
 * Read any interactive reply into one shape, or `undefined` when the message is not a reply.
 * @param {import('../Types/index.js').WAMessage | import('#vendor/protococktail').proto.IMessage} input
 */
export const parseFlowReply = (input) => {
    const node = contentOf(input);
    if (!node) {
        return undefined;
    }
    if (node.buttonsResponseMessage) {
        const r = node.buttonsResponseMessage;
        return dropEmpty({ kind: 'buttons', id: r.selectedButtonId, text: r.selectedDisplayText, params: {}, quoted: quotedOf(r.contextInfo) });
    }
    if (node.listResponseMessage) {
        const r = node.listResponseMessage;
        return dropEmpty({ kind: 'list', id: r.singleSelectReply?.selectedRowId, text: r.title, description: r.description, params: {}, quoted: quotedOf(r.contextInfo) });
    }
    if (node.templateButtonReplyMessage) {
        const r = node.templateButtonReplyMessage;
        return dropEmpty({
            kind: 'template',
            id: r.selectedId,
            text: r.selectedDisplayText,
            index: r.selectedIndex ?? undefined,
            cardIndex: r.selectedCarouselCardIndex ?? undefined,
            params: {},
            quoted: quotedOf(r.contextInfo)
        });
    }
    if (node.interactiveResponseMessage) {
        const r = node.interactiveResponseMessage;
        const flow = r.nativeFlowResponseMessage;
        const params = parseJson(flow?.paramsJson);
        const name = flow?.name || undefined;
        const isSubmission = FLOW_SUBMISSION_NAMES.has(name ?? '') || 'flow_token' in params;
        let flowData;
        if (isSubmission) {
            const { flow_token: token, ...fields } = params;
            flowData = dropEmpty({ token, fields });
        }
        return dropEmpty({
            kind: 'native_flow',
            name,
            id: params.id ?? params.selected_row_id ?? params.selected_id,
            text: r.body?.text,
            version: flow?.version ?? undefined,
            params,
            flow: flowData,
            quoted: quotedOf(r.contextInfo)
        });
    }
    return undefined;
};

/** Whether a message is any kind of interactive reply. */
export const isFlowReply = (input) => parseFlowReply(input) !== undefined;

/** The selected id of an interactive reply, or `undefined`. */
export const getFlowReplyId = (input) => parseFlowReply(input)?.id;

/**
 * Build the content of an interactive reply, for tests, simulators and bot-to-bot flows.
 * `kind` defaults to `native_flow`; `name` defaults to `quick_reply`.
 */
export const buildFlowReply = (spec = {}) => {
    const kind = spec.kind ?? 'native_flow';
    if (!FLOW_REPLY_KINDS.includes(kind)) {
        throw new Rift('INVALID_ARGUMENT', `flowReply.kind must be one of ${FLOW_REPLY_KINDS.join(', ')}`, { operation: 'buildFlowReply', field: 'flowReply.kind' });
    }
    if (kind !== 'native_flow' && !spec.id) {
        throw new Rift('INVALID_ARGUMENT', `flowReply.id is required for ${kind} replies`, { operation: 'buildFlowReply', field: 'flowReply.id' });
    }
    switch (kind) {
        case 'buttons':
            return {
                buttonsResponseMessage: {
                    selectedButtonId: String(spec.id),
                    selectedDisplayText: spec.text ?? String(spec.id),
                    type: proto.Message.ButtonsResponseMessage.Type.DISPLAY_TEXT
                }
            };
        case 'list':
            return {
                listResponseMessage: {
                    title: spec.text ?? String(spec.id),
                    ...(spec.description ? { description: spec.description } : {}),
                    listType: proto.Message.ListResponseMessage.ListType.SINGLE_SELECT,
                    singleSelectReply: { selectedRowId: String(spec.id) }
                }
            };
        case 'template':
            return {
                templateButtonReplyMessage: {
                    selectedId: String(spec.id),
                    selectedDisplayText: spec.text ?? String(spec.id),
                    selectedIndex: spec.index ?? 0,
                    ...(spec.cardIndex !== undefined ? { selectedCarouselCardIndex: spec.cardIndex } : {})
                }
            };
        default: {
            const name = spec.name ?? 'quick_reply';
            // `paramsJson` (the proto field name) is accepted for compatibility with other forks
            const params = { ...(typeof spec.paramsJson === 'string' ? parseJson(spec.paramsJson) : {}), ...(spec.params ?? {}) };
            if (spec.id !== undefined && params.id === undefined) {
                params.id = String(spec.id);
            }
            if (spec.flowToken !== undefined) {
                params.flow_token = spec.flowToken;
            }
            return {
                interactiveResponseMessage: {
                    body: { text: spec.text ?? '', format: spec.format ?? proto.Message.InteractiveResponseMessage.Body.Format.DEFAULT },
                    nativeFlowResponseMessage: {
                        name,
                        paramsJson: JSON.stringify(params),
                        version: spec.version ?? (FLOW_SUBMISSION_NAMES.has(name) ? 3 : 1)
                    }
                }
            };
        }
    }
};

/**
 * Route interactive replies to handlers by id, pattern, kind or flow token.
 * Handlers run in registration order; the first match wins. `handle` resolves to `true`
 * when a handler ran.
 */
export const createFlowReplyRouter = () => {
    const routes = [];
    let fallback;
    const router = {
        /** Match a reply id exactly (string) or by pattern (RegExp), or with a predicate. */
        on(matcher, handler) {
            if (typeof handler !== 'function') {
                throw new Rift('INVALID_ARGUMENT', 'createFlowReplyRouter().on needs a handler function', { operation: 'FlowReplyRouter.on', field: 'handler' });
            }
            const test = typeof matcher === 'function'
                ? matcher
                : matcher instanceof RegExp
                    ? (reply) => reply.id !== undefined && matcher.test(reply.id)
                    : (reply) => reply.id === matcher;
            routes.push({ test, handler });
            return router;
        },
        /** Match every reply of one kind (`buttons`, `list`, `template`, `native_flow`). */
        onKind(kind, handler) {
            return router.on((reply) => reply.kind === kind, handler);
        },
        /** Match a WhatsApp Flow submission, optionally by its flow token. */
        onFlow(token, handler) {
            if (typeof token === 'function') {
                return router.on((reply) => !!reply.flow, token);
            }
            return router.on((reply) => reply.flow?.token === token, handler);
        },
        /** Run for replies no route matched. */
        otherwise(handler) {
            fallback = handler;
            return router;
        },
        /** Route one message. Non-reply messages are ignored. */
        async handle(message, ...extra) {
            const reply = parseFlowReply(message);
            if (!reply) {
                return false;
            }
            const route = routes.find(({ test }) => test(reply));
            const handler = route?.handler ?? fallback;
            if (!handler) {
                return false;
            }
            await handler(reply, message, ...extra);
            return true;
        }
    };
    return router;
};
