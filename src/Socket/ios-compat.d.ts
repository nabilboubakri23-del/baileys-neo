// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// iOS interactive compatibility — safe fallback when buttons won't render.

import { makeUsernameSocket } from './username.js';
import type { SocketConfig, WAMessage } from '../Types/index.js';

export declare const IOS_PLATFORMS: readonly string[];

export declare const getPairedPlatform: (creds?: { platform?: string }) => string;
export declare const isIOSDevice: (creds?: { platform?: string }) => boolean;

export type InteractiveButtonLike = {
    text?: string;
    displayText?: string;
    id?: string;
    name?: string;
    url?: string;
    copyCode?: string;
    phoneNumber?: string;
    buttonParamsJson?: string;
};

export type InteractiveContent = {
    text?: string;
    body?: string;
    title?: string;
    subtitle?: string;
    footer?: string;
    buttons?: InteractiveButtonLike[];
    interactiveButtons?: InteractiveButtonLike[];
    header?: { title?: string; subtitle?: string };
};

export declare const formatInteractiveAsText: (content?: InteractiveContent) => string;

export type SendInteractiveMode = 'auto' | 'forceInteractive' | 'forceText';

export type SendInteractiveOptions = {
    title?: string;
    subtitle?: string;
    footer?: string;
    buttonName?: string;
    buttons?: InteractiveButtonLike[];
    interactiveButtons?: InteractiveButtonLike[];
    quoted?: WAMessage;
    mode?: SendInteractiveMode;
};

export type SendInteractiveResult = {
    mode: 'interactive' | 'text';
    iosFallback: boolean;
    errorFallback?: boolean;
    platform: string | null;
    message: WAMessage | unknown;
    error?: unknown;
};

export declare const makeIOSCompatSocket: (config: SocketConfig) => ReturnType<typeof makeUsernameSocket> & {
    isIOSDevice: () => boolean;
    getPairedPlatform: () => string;
    formatInteractiveAsText: typeof formatInteractiveAsText;
    sendInteractive: (jid: string, contentOrText: string | InteractiveContent, options?: SendInteractiveOptions) => Promise<SendInteractiveResult>;
    sendInteractiveButtons: (jid: string, content: InteractiveContent, options?: SendInteractiveOptions) => Promise<SendInteractiveResult>;
    inappsignup: (jid: string, text: string, options?: SendInteractiveOptions) => Promise<SendInteractiveResult>;
    inapp_signup: (jid: string, text: string, options?: SendInteractiveOptions) => Promise<SendInteractiveResult>;
    IOS_PLATFORMS: typeof IOS_PLATFORMS;
};

export type IOSCompatSocket = ReturnType<typeof makeIOSCompatSocket>;
