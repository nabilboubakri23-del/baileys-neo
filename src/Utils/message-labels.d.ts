// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { NeoMessageOptions } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
/**
 * Stanza nodes for the `ai` and `secureMetaServiceLabel` options.
 * `ai` also sets `messageContextInfo.supportPayload` on `message`, and throws outside private chats.
 *
 * @param jid destination chat
 * @param content the content passed to sendMessage
 * @param message the generated message
 */
export declare const getMessageLabelNodes: (jid: string, content: Pick<NeoMessageOptions, 'ai' | 'secureMetaServiceLabel'> | null | undefined, message: proto.IMessage, options?: {
    /** The message already gets a biz node (skips the secure label node) */
    hasBizNode?: boolean;
}) => BinaryNode[];
