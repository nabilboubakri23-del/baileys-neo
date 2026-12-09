// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

export interface RichContextProfile {
    readonly botJid: string;
    readonly forwardingScore: number;
}

export interface QuotedContextOptions {
    includeQuotedType?: boolean;
}

export interface RichContextOptions extends QuotedContextOptions {
    profile?: 'legacy' | 'v2' | 'builder';
    includeBotMessageSharingInfo?: boolean;
    includeForwardMetadata?: boolean;
    extra?: Record<string, unknown>;
}

export interface TableMetadataRow {
    cells: string[];
    is_header?: boolean;
}

export interface RichResponseEnvelopeOptions {
    submessages?: Record<string, unknown>[];
    contextInfo?: Record<string, unknown>;
    unifiedResponse?: Record<string, unknown>;
    messageType?: number;
    messageContextInfo?: Record<string, unknown>;
    extraPayload?: Record<string, unknown>;
}

export declare const RICH_CONTEXT_PROFILES: Readonly<Record<'legacy' | 'v2' | 'builder', RichContextProfile>>;
export declare const quotedContext: (quoted?: Record<string, unknown>, options?: QuotedContextOptions) => Record<string, unknown>;
export declare const buildRichContextInfoCore: (quoted?: Record<string, unknown>, options?: RichContextOptions) => Record<string, unknown>;
export declare const encodeUnifiedResponse: (sections: Record<string, unknown>[]) => {
    data: string;
};
export declare const buildRichResponseEnvelope: (options?: RichResponseEnvelopeOptions) => Record<string, unknown>;
export declare const tableRowsFromMetadata: (rows: TableMetadataRow[]) => Record<string, unknown>[];
