/**
 * Baileys-Neo Keep in Chat.
 *
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 *
 * WhatsApp lets any participant keep a message in a chat with disappearing messages, so it
 * stays after the timer expires; keeping it again with `undo` releases it.
 *
 *   await sock.sendMessage(jid, { keepInChat: msg.key })                  // keep
 *   await sock.sendMessage(jid, { keepInChat: msg.key, undo: true })      // un-keep
 *
 * Received keeps are emitted as `messages.update` with `update.keepInChat`, using the
 * `proto.KeepInChat` shape that WhatsApp stores on `WebMessageInfo.keepInChat`.
 */
import { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';

export const KeepType = proto.KeepType;

const assertKey = (key) => {
    if (!key || typeof key !== 'object' || !key.id || !key.remoteJid) {
        throw new Rift('INVALID_ARGUMENT', 'keepInChat needs the key of the target message (id and remoteJid)', { operation: 'sendMessage', field: 'keepInChat' });
    }
};

/**
 * Build the `keepInChatMessage` payload for a target message.
 * @param {import('../Types/index.js').WAMessageKey} key key of the message to keep
 * @param {{ undo?: boolean, timestampMs?: number }} [options]
 */
export const buildKeepInChatMessage = (key, { undo = false, timestampMs = Date.now() } = {}) => {
    assertKey(key);
    return {
        keepInChatMessage: {
            key: {
                remoteJid: key.remoteJid,
                fromMe: !!key.fromMe,
                id: key.id,
                ...(key.participant ? { participant: key.participant } : {})
            },
            keepType: undo ? KeepType.UNDO_KEEP_FOR_ALL : KeepType.KEEP_FOR_ALL,
            timestampMs
        }
    };
};

/**
 * Read a received keep-in-chat message.
 * Returns `undefined` when the message is not a keep.
 * @param {import('#vendor/protococktail').proto.IMessage | null | undefined} message normalized content
 */
export const parseKeepInChat = (message) => {
    const keep = message?.keepInChatMessage;
    if (!keep?.key) {
        return undefined;
    }
    const keepType = keep.keepType ?? KeepType.UNKNOWN;
    return {
        key: keep.key,
        keepType,
        kept: keepType === KeepType.KEEP_FOR_ALL,
        timestampMs: keep.timestampMs != null ? Number(keep.timestampMs) : undefined
    };
};

/**
 * Turn a received keep into the update applied to the target message.
 * @param {import('../Types/index.js').WAMessage} message the keep message as received
 * @param {import('#vendor/protococktail').proto.IMessage} [content] its normalized content (unwrapped)
 */
export const keepInChatUpdate = (message, content = message.message) => {
    const parsed = parseKeepInChat(content);
    if (!parsed) {
        return undefined;
    }
    return {
        key: parsed.key,
        update: {
            keepInChat: {
                key: message.key,
                keepType: parsed.keepType,
                deviceJid: message.key.participant || message.key.remoteJid,
                clientTimestampMs: parsed.timestampMs,
                serverTimestamp: message.messageTimestamp
            }
        }
    };
};

/** Whether a message has been kept in its chat (from `WebMessageInfo.keepInChat`). */
export const isKeptInChat = (message) => message?.keepInChat?.keepType === KeepType.KEEP_FOR_ALL;

/**
 * Baileys-Neo (NABIL): the stanza `edit` attribute a keep needs. Releasing a keep on one's own
 * message is a sender revoke ('7'), as WhatsApp Web and whatsmeow send it; a keep has none.
 * @param {object} message the generated WhatsApp message
 * @returns {'7' | undefined}
 */
export const getKeepInChatEditAttribute = (message) => {
    const keep = message?.keepInChatMessage;
    return keep?.keepType === KeepType.UNDO_KEEP_FOR_ALL && keep.key?.fromMe ? '7' : undefined;
};
