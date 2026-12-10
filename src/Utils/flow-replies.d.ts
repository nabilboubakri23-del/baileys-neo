/**
 * Baileys-Neo Flow Reply Helpers.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import type { proto } from '#vendor/protococktail';
import type { WAMessage } from '../Types/index.js';

export type FlowReplyKind = 'buttons' | 'list' | 'template' | 'native_flow';

export declare const FLOW_REPLY_KINDS: readonly FlowReplyKind[];

export type FlowReply = {
    kind: FlowReplyKind;
    /** Native flow response name (`quick_reply`, `single_select`, `flow`, ...). */
    name?: string;
    /** Selected button, row or option id. */
    id?: string;
    /** Display text of the selection. */
    text?: string;
    /** List row description. */
    description?: string;
    /** Template button index and carousel card index. */
    index?: number;
    cardIndex?: number;
    version?: number;
    /** Native flow params, parsed from `paramsJson`. */
    params: Record<string, unknown>;
    /** WhatsApp Flow submission: its token and the submitted form fields. */
    flow?: { token?: string; fields?: Record<string, unknown> };
    /** The interactive message this reply answers. */
    quoted?: { id: string; participant?: string; remoteJid?: string };
};

export type FlowReplySpec = {
    /** Default `native_flow`. */
    kind?: FlowReplyKind;
    /** Native flow name (default `quick_reply`). */
    name?: string;
    id?: string;
    text?: string;
    description?: string;
    index?: number;
    cardIndex?: number;
    params?: Record<string, unknown>;
    /** Params as a JSON string (proto field name); merged under `params`. */
    paramsJson?: string;
    /** Body format (proto `InteractiveResponseMessage.Body.Format`). */
    format?: number;
    flowToken?: string;
    version?: number;
};

type ReplyInput = WAMessage | proto.IMessage | null | undefined;

export declare const parseFlowReply: (input: ReplyInput) => FlowReply | undefined;
export declare const isFlowReply: (input: ReplyInput) => boolean;
export declare const getFlowReplyId: (input: ReplyInput) => string | undefined;
export declare const buildFlowReply: (spec?: FlowReplySpec) => proto.IMessage;

export type FlowReplyHandler = (reply: FlowReply, message: ReplyInput, ...extra: unknown[]) => unknown;

export interface FlowReplyRouter {
    on(matcher: string | RegExp | ((reply: FlowReply) => boolean), handler: FlowReplyHandler): FlowReplyRouter;
    onKind(kind: FlowReplyKind, handler: FlowReplyHandler): FlowReplyRouter;
    onFlow(token: string, handler: FlowReplyHandler): FlowReplyRouter;
    onFlow(handler: FlowReplyHandler): FlowReplyRouter;
    otherwise(handler: FlowReplyHandler): FlowReplyRouter;
    handle(message: ReplyInput, ...extra: unknown[]): Promise<boolean>;
}

export declare const createFlowReplyRouter: () => FlowReplyRouter;
