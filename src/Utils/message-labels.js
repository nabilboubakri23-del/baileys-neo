// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';
import { BIZ_BOT_SUPPORT_PAYLOAD } from '../Defaults/index.js';
import { getAdditionalNode, isLidUser, isPnUser } from '../WABinary/index.js';

/**
 * Message labels: sendMessage options that add stanza nodes.
 *
 *   ai: true                     AI icon on the message. Private chats only. Opt-in: Baileys-Neo
 *                                never adds the bot node to private chats on its own.
 *   secureMetaServiceLabel: true business (biz) node, shown by WhatsApp as a Meta-secured
 *                                service label. Skipped when the message already gets a biz node.
 *
 *
 * @param {string} jid destination chat
 * @param {object} content the content passed to sendMessage
 * @param {object} message the generated message; `ai` sets messageContextInfo.supportPayload on it
 * @param {{ hasBizNode?: boolean }} [options]
 * @returns {import('../Types/index.js').BinaryNode[]}
 */
export const getMessageLabelNodes = (jid, content, message, { hasBizNode = false } = {}) => {
    const nodes = [];
    if (content?.ai === true) {
        if (!(isPnUser(jid) || isLidUser(jid))) {
            throw new Rift('INVALID_ARGUMENT', 'The AI icon is only allowed in private chats', { operation: 'getMessageLabelNodes' });
        }
        message.messageContextInfo = { ...(message.messageContextInfo || {}), supportPayload: BIZ_BOT_SUPPORT_PAYLOAD };
        nodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });
    }
    if (content?.secureMetaServiceLabel === true && !hasBizNode) {
        nodes.push(...getAdditionalNode('label'));
    }
    return nodes;
};
