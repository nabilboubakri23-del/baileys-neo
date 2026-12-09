// Baileys-Neo - Built by NABIL (NEO)
// Clean, Organized, Professional.
import { generateMessageIDV2 } from './generics.js';
import { buildRichContextInfoCore, buildRichResponseEnvelope, encodeUnifiedResponse, quotedContext } from './rich-message-core.js';

const RICH_BUILDER_PROFILES = Object.freeze({
    v1: Object.freeze({ contextProfile: 'legacy' }),
    v2: Object.freeze({ contextProfile: 'v2', includeBotMessageSharingInfo: true }),
    airich: Object.freeze({ contextProfile: 'builder', includeQuotedType: true })
});

const buildRich = ({
    profile = 'v1',
    quoted,
    contextInfo,
    contextOptions = {},
    submessages = [],
    sections,
    unifiedResponse,
    messageContextInfo,
    extraPayload,
    includeUnifiedResponse = true
} = {}) => {
    const selected = RICH_BUILDER_PROFILES[profile] || RICH_BUILDER_PROFILES.v1;
    const resolvedContextInfo = contextInfo ?? buildRichContextInfoCore(quoted, {
        profile: selected.contextProfile,
        ...selected,
        ...contextOptions
    });
    const encodedResponse = unifiedResponse || (sections ? encodeUnifiedResponse(sections) : undefined);
    const message = buildRichResponseEnvelope({
        messageContextInfo,
        extraPayload,
        submessages,
        unifiedResponse: includeUnifiedResponse ? encodedResponse : { data: '' },
        contextInfo: resolvedContextInfo
    });
    return { message, messageId: generateMessageIDV2() };
};

const buildRichQuotedContext = (quoted) => quotedContext(quoted, { includeQuotedType: true });

export { RICH_BUILDER_PROFILES, buildRich, buildRichQuotedContext };
