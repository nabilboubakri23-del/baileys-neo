/**
 * Baileys-Neo group and community argument checks.
 * Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
 */
import type { BinaryNode } from '../WABinary/index.js';
import type { GroupParticipant } from '../Types/index.js';
export declare const PARTICIPANT_ACTIONS: readonly ['add', 'remove', 'promote', 'demote'];
export declare const REQUEST_ACTIONS: readonly ['approve', 'reject'];
export declare const GROUP_SETTINGS: readonly ['announcement', 'not_announcement', 'locked', 'unlocked'];
export declare const MEMBER_ADD_MODES: readonly ['admin_add', 'all_member_add'];
export declare const JOIN_APPROVAL_MODES: readonly ['on', 'off'];
export declare const assertGroupJid: (method: string, jid: unknown, name?: string) => void;
export declare const assertParticipants: (method: string, participants: unknown) => void;
export declare const assertOptionalParticipants: (method: string, participants: unknown) => void;
export declare const assertOneOf: <T>(method: string, name: string, value: unknown, allowed: readonly T[]) => void;
export declare const assertText: (method: string, name: string, value: unknown) => void;
export declare const assertExpiration: (method: string, value: unknown) => void;
export declare const normalizeInviteCode: (method: string, code: unknown) => string;
export declare const assertInviteMessage: (method: string, inviteMessage: unknown) => void;
export declare const parseGroupParticipant: (node: BinaryNode) => GroupParticipant;
export declare const parseParticipantResults: (result: BinaryNode, parentTag: string | undefined, actionTag: string) => BinaryNode[];
