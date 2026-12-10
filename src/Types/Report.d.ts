// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { BinaryNode } from '../WABinary/index.js';
import type { WAMessage } from './Message.js';

export declare const SPAM_FLOWS: Readonly<Record<string, string>>;
export type SpamFlow = (typeof SPAM_FLOWS)[keyof typeof SPAM_FLOWS];

export declare const SPAM_REPORT_REASONS: {
	readonly NO_LONGER_INTERESTED: 1;
	readonly NO_SIGN_UP: 2;
	readonly SPAM: 3;
	readonly OFFENSIVE_MESSAGES: 4;
	readonly OTP_DID_NOT_REQUEST: 5;
	readonly SCAM_OR_FRAUD: 6;
};
export type SpamReportReason = (typeof SPAM_REPORT_REASONS)[keyof typeof SPAM_REPORT_REASONS];

export type SpamReportOptions = {
	spamFlow?: SpamFlow;
	flow?: SpamFlow;
	traceId?: string;
	groupJid?: string;
	groupSubject?: string;
	source?: string;
	messages?: WAMessage[];
	reason?: SpamReportReason;
};

export type SpamReportResult = {
	reportId: string | null;
	messageId: string;
};

export type SpamReportTargetResult = {
	jid: string;
	flow: SpamFlow;
	reported: boolean;
	reportId: string | null;
	node: BinaryNode;
};
