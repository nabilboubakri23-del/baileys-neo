// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { proto } from '#vendor/protococktail';
import type { WAMessageContent, WAMessageKey } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
export type ReportingField = {
    f: number;
    m?: boolean;
    s?: ReportingField[];
};
export declare const shouldIncludeReportingToken: (message: proto.IMessage) => boolean;
export declare const extractReportingTokenContentForMessage: (msgProtobuf: Buffer) => Buffer | null;
export declare const getMessageReportingToken: (msgProtobuf: Buffer, message: WAMessageContent, key: WAMessageKey) => Promise<BinaryNode | null>;
