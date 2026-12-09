// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Internal rich-message construction primitives. Public builders remain thin compatibility layers.
import { randomUUID } from 'crypto';

const RICH_CONTEXT_PROFILES = Object.freeze({
    legacy: Object.freeze({ botJid: '867051314767696@bot', forwardingScore: 1 }),
    v2: Object.freeze({ botJid: '259786046210223@bot', forwardingScore: 2 }),
    builder: Object.freeze({ botJid: '0@bot', forwardingScore: 1 })
});

const quotedContext = (quoted, { includeQuotedType = false } = {}) => {
    if (!quoted) return {};
    const key = quoted.key || {};
    const context = {
        stanzaId: key.id || quoted.id,
        participant: key.participant || quoted.sender || key.remoteJid,
        quotedMessage: quoted.message ?? quoted
    };
    if (includeQuotedType) context.quotedType = 0;
    return context;
};

const buildRichContextInfoCore = (quoted, {
    profile = 'legacy',
    includeBotMessageSharingInfo = false,
    includeForwardMetadata = true,
    includeQuotedType = false,
    extra = {}
} = {}) => {
    const selected = RICH_CONTEXT_PROFILES[profile] || RICH_CONTEXT_PROFILES.legacy;
    const context = {
        ...(includeForwardMetadata
            ? {
                forwardingScore: selected.forwardingScore,
                isForwarded: true,
                forwardedAiBotMessageInfo: { botJid: selected.botJid },
                forwardOrigin: 4
            }
            : {}),
        ...(includeBotMessageSharingInfo
            ? { botMessageSharingInfo: { botEntryPointOrigin: 1, forwardScore: selected.forwardingScore } }
            : {}),
        ...quotedContext(quoted, { includeQuotedType }),
        ...extra
    };
    return context;
};

const tableRowsFromMetadata = (rows) => rows.map((row) => ({
    items: row.cells,
    ...(row.is_header ? { isHeading: true } : {})
}));

/**
 * Build the stable rich-response envelope shared by legacy, V2 and AIRich paths.
 * The helper only owns the envelope; callers continue to own their payload values.
 */
const buildRichResponseEnvelope = ({
    submessages = [],
    contextInfo,
    unifiedResponse,
    messageType = 1,
    messageContextInfo,
    extraPayload = {}
} = {}) => ({
    ...extraPayload,
    ...(messageContextInfo ? { messageContextInfo } : {}),
    botForwardedMessage: {
        message: {
            richResponseMessage: {
                messageType,
                submessages,
                ...(unifiedResponse ? { unifiedResponse } : {}),
                contextInfo
            }
        }
    }
});


/**
 * Encode the `unifiedResponse` payload every rich-response generator sends: one JSON document with
 * a fresh response id and the sections, base64 encoded. The id is generated here so no caller can
 * forget it or encode the document a different way.
 */
const encodeUnifiedResponse = (sections) => ({
    data: Buffer.from(JSON.stringify({ response_id: randomUUID(), sections })).toString('base64')
});

export { RICH_CONTEXT_PROFILES, buildRichContextInfoCore, buildRichResponseEnvelope, encodeUnifiedResponse, quotedContext, tableRowsFromMetadata };
