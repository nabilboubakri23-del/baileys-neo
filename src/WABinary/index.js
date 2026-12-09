// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Unchanged from upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
export * from './encode.js';
export * from './decode.js';
export * from './generic-utils.js';
export {
    S_WHATSAPP_NET,
    OFFICIAL_BIZ_JID,
    SERVER_JID,
    PSA_WID,
    STORIES_JID,
    META_AI_JID,
    WAJIDDomains,
    getServerFromDomainType,
    jidEncode,
    jidDecode,
    areJidsSameUser,
    isJidMetaAI,
    isPnUser,
    isLidUser,
    isJidBroadcast,
    isJidGroup,
    isJidStatusBroadcast,
    isJidNewsletter,
    isHostedPnUser,
    isHostedLidUser,
    isJidBot,
    jidNormalizedUser,
    transferDevice
} from './jid-utils.js';
export * from './types.js';
