// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { BinaryNode } from '../WABinary/index.js';
import type { SocketConfig, WAMessage } from '../Types/index.js';
import type { makeGroupStatusSocket } from './group-status.js';
import type {
    SpamReportOptions,
    SpamReportResult,
    SpamReportTargetResult
} from '../Types/Report.js';
import { SPAM_FLOWS, SPAM_REPORT_REASONS } from '../Types/Report.js';

export type ReportDeps = {
    query: (node: BinaryNode) => Promise<BinaryNode>;
    meJid?: string;
    updateBlockStatus?: (jid: string, action: 'block' | 'unblock') => Promise<void>;
    sock?: { ev?: { emit?: (event: string, payload: unknown) => void } };
};

export declare const buildSpamMessageNode: (message: WAMessage, meJid?: string) => BinaryNode;
export declare const buildSpamReportNode: (
    message: WAMessage,
    options?: SpamReportOptions,
    meJid?: string
) => BinaryNode;
export declare const buildTargetReportNode: (
    jid: string,
    options?: SpamReportOptions,
    meJid?: string
) => BinaryNode;

export declare const reportSpamMessages: (
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportTarget: (
    jid: string,
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportTargetResult>;

export declare const reportContact: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportGroup: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportStatus: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportNewsletter: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportChannelStatus: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportEvent: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportAndBlock: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[]>;

export declare const reportSmart: (
    jid: string,
    messages: WAMessage[],
    deps: ReportDeps,
    options?: SpamReportOptions
) => Promise<SpamReportResult[] | SpamReportTargetResult>;

export type ReportSocketHost = {
    query: (node: BinaryNode) => Promise<BinaryNode>;
    authState?: { creds?: { me?: { id?: string } } };
    user?: { id?: string };
    updateBlockStatus?: (jid: string, action: 'block' | 'unblock') => Promise<void>;
    ev?: { emit?: (event: string, payload: unknown) => void };
};

export type ReportSocketMethods = {
    reportSpam: {
        (jid: string, options?: SpamReportOptions): Promise<SpamReportTargetResult>;
        (messages: WAMessage[], options?: SpamReportOptions): Promise<SpamReportResult[]>;
    };
    reportTarget: (jid: string, options?: SpamReportOptions) => Promise<SpamReportTargetResult>;
    reportContact: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportGroup: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportStatus: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportNewsletter: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportChannelStatus: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportEvent: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportAndBlock: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[]>;
    reportSmart: (jid: string, messages: WAMessage[], options?: SpamReportOptions) => Promise<SpamReportResult[] | SpamReportTargetResult>;
    SPAM_FLOWS: typeof SPAM_FLOWS;
    SPAM_REPORT_REASONS: typeof SPAM_REPORT_REASONS;
};

export declare const bindReportingSuite: (sock: ReportSocketHost) => ReportSocketMethods;

export declare const makeReportSocket: (config: SocketConfig) => ReturnType<typeof makeGroupStatusSocket> & ReportSocketMethods;
