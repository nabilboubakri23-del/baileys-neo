// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Username — WhatsApp @username management API.

import { makeInteropSocket } from './interop.js';
import type { SocketConfig } from '../Types/index.js';

export declare const USERNAME_QUERY_IDS: {
    CHECK: string;
    CHECK_MULTI: string;
    SET: string;
    GET: string;
    GET_RECOMMENDATIONS: string;
    PIN_SET: string;
};

export type UsernameQueryIds = typeof USERNAME_QUERY_IDS;

export declare const setUsernameQueryIds: (ids: Partial<UsernameQueryIds>) => UsernameQueryIds;

export declare const USERNAME_CHECK_RESULT: {
    readonly SUCCESS: 'SUCCESS';
    readonly INVALID: 'INVALID';
};

export declare const USERNAME_SOURCE: {
    readonly FB: 'FB';
    readonly IG: 'IG';
    readonly USER_INPUT: 'USER_INPUT';
    readonly SUGGESTION: 'SUGGESTION';
};

export type UsernameSource = (typeof USERNAME_SOURCE)[keyof typeof USERNAME_SOURCE];

export type UsernameCheckResult = {
    available: boolean;
    username: string;
    session_id: string;
    suggestions: string[];
    rejectionReasons: string[];
    suggestionsEligible?: boolean;
};

export type SetUsernameOptions = {
    source?: UsernameSource;
    sessionId?: string;
    pin?: string;
    reserved?: boolean;
};

export type ClaimUsernameResult = {
    claimed: boolean;
    check: UsernameCheckResult;
    setResult: unknown;
};

export declare const normalizeUsername: (method: string, raw: string, field?: string) => string;

export declare const makeUsernameSocket: (config: SocketConfig) => ReturnType<typeof makeInteropSocket> & {
    checkUsername: (username: string, includeSuggestions?: boolean, sessionId?: string) => Promise<UsernameCheckResult>;
    checkUsernameMulti: (usernames: string[]) => Promise<unknown>;
    setUsername: (username: string, options?: SetUsernameOptions) => Promise<unknown>;
    deleteUsername: () => Promise<unknown>;
    getMyUsername: () => Promise<string | null>;
    getUsernameRecommendations: (source?: UsernameSource | null) => Promise<unknown>;
    setUsernamePin: (pin: string | null) => Promise<unknown>;
    claimUsername: (username: string, options?: SetUsernameOptions & { includeSuggestions?: boolean }) => Promise<ClaimUsernameResult>;
    normalizeUsername: (raw: string) => string;
    setUsernameQueryIds: typeof setUsernameQueryIds;
    USERNAME_QUERY_IDS: typeof USERNAME_QUERY_IDS;
    USERNAME_CHECK_RESULT: typeof USERNAME_CHECK_RESULT;
    USERNAME_SOURCE: typeof USERNAME_SOURCE;
};

export type UsernameSocket = ReturnType<typeof makeUsernameSocket>;
