// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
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
export type { JidServer, JidWithDevice, FullJid } from './jid-utils.js';
export * from './types.js';
