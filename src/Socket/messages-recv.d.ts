// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeMessagesSocket } from './messages-send.js';
import NodeCache from '#vendor/node-cache';
import type { Rift } from '../Rift/index.js';
import type Long from '#vendor/long';
import { proto } from '#vendor/protococktail';
import type { MessageReceiptType, MessageRelayOptions, NewChatMessageCapInfo, SocketConfig, WAMessage, WAMessageKey } from '../Types/index.js';
import { type BinaryNode, type JidWithDevice } from '../WABinary/index.js';
export declare const makeMessagesRecvSocket: (config: SocketConfig) => Omit<ReturnType<typeof makeMessagesSocket>, 'messageRetryManager'> & {
    sendMessageAck: (node: BinaryNode, errorCode?: number) => Promise<void>;
    sendRetryRequest: (node: BinaryNode, forceIncludeKeys?: boolean) => Promise<void>;
    rejectCall: (callId: string, callFrom: string) => Promise<void>;
    fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | Long) => Promise<string>;
    requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<WAMessage>) => Promise<string | undefined>;
    messageRetryManager: import("../index.js").MessageRetryManager | null;
};
