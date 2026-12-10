/**
 * Baileys-Neo Keep in Chat.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import { proto } from '#vendor/protococktail';
import type { WAMessage, WAMessageKey, WAMessageUpdate } from '../Types/index.js';

export declare const KeepType: typeof proto.KeepType;

export type KeepInChatOptions = {
    /** Release a kept message instead of keeping it. */
    undo?: boolean;
    /** Client timestamp in ms (default `Date.now()`). */
    timestampMs?: number;
};

export type ParsedKeepInChat = {
    /** Key of the message that was kept or released. */
    key: proto.IMessageKey;
    keepType: proto.KeepType;
    /** `true` for a keep, `false` for an un-keep. */
    kept: boolean;
    timestampMs?: number;
};

export declare const buildKeepInChatMessage: (key: WAMessageKey, options?: KeepInChatOptions) => {
    keepInChatMessage: proto.Message.IKeepInChatMessage;
};
export declare const parseKeepInChat: (message: proto.IMessage | null | undefined) => ParsedKeepInChat | undefined;
export declare const keepInChatUpdate: (message: WAMessage, content?: proto.IMessage | null) => WAMessageUpdate | undefined;
export declare const isKeptInChat: (message: Pick<WAMessage, 'keepInChat'> | null | undefined) => boolean;

/** The stanza `edit` attribute a keep needs: '7' when releasing a keep on one's own message. */
export declare const getKeepInChatEditAttribute: (message: proto.IMessage | null | undefined) => '7' | undefined;
