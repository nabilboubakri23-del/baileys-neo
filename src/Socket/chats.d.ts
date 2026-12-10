// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeSocket } from './socket.js';
import type { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import type { BotListInfo, CacheStore, ChatModification, MessageUpsertType, SocketConfig, WABusinessProfile, WAMediaUpload, WAMessage, WAPatchCreate, WAPresence, WAPrivacyCallValue, WAPrivacyGroupAddValue, WAPrivacyMessagesValue, WAPrivacyOnlineValue, WAPrivacyValue, WAReadReceiptsValue } from '../Types/index.js';
import type { QuickReplyAction } from '../Types/Bussines.js';
import type { LabelActionBody } from '../Types/Label.js';
import { type BinaryNode } from '../WABinary/index.js';
import { USyncQuery } from '../WAUSync/index.js';
export declare const buildProfilePictureQueryContent: (type: "preview" | "image", tcTokenContent?: BinaryNode[]) => BinaryNode[];
/** Rich identity resolved from WhatsApp-provided identifiers and the local LID/PN mapping store. */
export interface ResolvedIdentity {
    /** The normalized identifier supplied or selected as the target. */
    id: string;
    /** Alias of id, retained for convenient JID-oriented code. */
    jid: string;
    /** International phone-number JID, when WhatsApp has supplied or mapped it. */
    phoneNumber?: string;
    /** LID JID, when supplied or mapped. */
    lid?: string;
    /** WhatsApp username, only when attached to the supplied contact/message metadata. */
    username?: string;
    /** Whether WhatsApp reports this username lookup as an existing contact. */
    isContact?: boolean;
    /** Mention text in WhatsApp's phone-number form, when a phone number is known. */
    mention?: string;
    /** JID suitable for the mentions array in sendMessage. */
    mentionJid?: string;
    /** Contact name or message push name, when available. */
    name?: string;
    notify?: string;
    verifiedName?: string;
    imgUrl?: string | null;
    status?: string;
    /** How the target was selected: input, contact, mention, quoted, or message-author. */
    source: 'input' | 'contact' | 'mention' | 'quoted' | 'message-author' | 'username';
    /** True when at least one recognized WhatsApp user identifier is available. */
    resolved: boolean;
}
export type IdentityInput = string | WAMessage | {
    id?: string;
    jid?: string;
    lid?: string;
    phoneNumber?: string;
    username?: string;
    name?: string;
    notify?: string;
    verifiedName?: string;
    imgUrl?: string | null;
    status?: string;
};
export declare const makeChatsSocket: (config: SocketConfig) => ReturnType<typeof makeSocket> & {
    serverProps: {
        /** AB prop 10518: gate tctoken on 1:1 messages. Default true (safe: avoids 463). */
        privacyTokenOn1to1: boolean;
        /** AB prop 9666: gate tctoken on profile picture IQs. WA Web default: true. */
        profilePicPrivacyToken: boolean;
        /** AB prop 14303: issue tctokens to LID instead of PN. WA Web default: false. */
        lidTrustedTokenIssueToLid: boolean;
    };
    /** Baileys-Neo (NABIL): the history-sync chunk queue (stats, idle, stop); null when `historySyncQueue: false`. */
    historySyncQueue: import('../Utils/history-chunk-queue.js').HistoryChunkQueue | null;
    createCallLink: (type: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string | undefined>;
    getBotListV2: () => Promise<BotListInfo[]>;
    messageMutex: import("../Utils/make-mutex.js").KeyedMutex;
    receiptMutex: import("../Utils/make-mutex.js").KeyedMutex;
    appStatePatchMutex: import("../Utils/make-mutex.js").KeyedMutex;
    notificationMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    fetchPrivacySettings: (force?: boolean) => Promise<{
        [_: string]: string;
    }>;
    upsertMessage: (msg: WAMessage, type: MessageUpsertType) => Promise<void>;
    appPatch: (patchCreate: WAPatchCreate) => Promise<void>;
    sendPresenceUpdate: (type: WAPresence, toJid?: string) => Promise<void>;
    presenceSubscribe: (toJid: string) => Promise<void>;
    profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
    fetchBlocklist: () => Promise<(string | undefined)[]>;
    fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[]>;
    fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[]>;
    updateProfilePicture: (jid: string, content: WAMediaUpload, dimensions?: {
        width: number;
        height: number;
    }) => Promise<void>;
    removeProfilePicture: (jid: string) => Promise<void>;
    updateProfileStatus: (status: string) => Promise<void>;
    updateProfileName: (name: string) => Promise<void>;
    /** Resolve a number, JID, contact, mention, quoted sender, or message author to a complete known identity. */
    resolveIdentity: (input?: IdentityInput, context?: WAMessage) => Promise<ResolvedIdentity>;
    /** Backward-compatible resolver returning only the phone-number/LID pair. */
    findUserId: (input?: IdentityInput, context?: WAMessage) => Promise<{ phoneNumber?: string; lid?: string }>;
    /** Resolve a WhatsApp username to its JID through the USync contact protocol. */
    findUserByUsername: (username: string, pin?: string) => Promise<{ jid: string; contact: boolean } | null>;
    /** Fetch usernames for known JIDs in one USync request. */
    fetchContactUsernames: (...jids: string[]) => Promise<Array<{ id: string; username?: string | null }>>;
    updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
    updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
    updateCallPrivacy: (value: WAPrivacyCallValue) => Promise<void>;
    updateMessagesPrivacy: (value: WAPrivacyMessagesValue) => Promise<void>;
    updateLastSeenPrivacy: (value: WAPrivacyValue) => Promise<void>;
    updateOnlinePrivacy: (value: WAPrivacyOnlineValue) => Promise<void>;
    updateProfilePicturePrivacy: (value: WAPrivacyValue) => Promise<void>;
    updateStatusPrivacy: (value: WAPrivacyValue) => Promise<void>;
    updateReadReceiptsPrivacy: (value: WAReadReceiptsValue) => Promise<void>;
    updateGroupsAddPrivacy: (value: WAPrivacyGroupAddValue) => Promise<void>;
    updateDefaultDisappearingMode: (duration: number) => Promise<void>;
    getBusinessProfile: (jid: string) => Promise<WABusinessProfile | void>;
    resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
    chatModify: (mod: ChatModification, jid: string) => Promise<void>;
    cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
    addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
    removeContact: (jid: string) => Promise<void>;
    placeholderResendCache: CacheStore;
    addLabel: (jid: string, labels: LabelActionBody) => Promise<void>;
    addChatLabel: (jid: string, labelId: string) => Promise<void>;
    removeChatLabel: (jid: string, labelId: string) => Promise<void>;
    addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    star: (jid: string, messages: {
        id: string;
        fromMe?: boolean;
    }[], star: boolean) => Promise<void>;
    addOrEditQuickReply: (quickReply: QuickReplyAction) => Promise<void>;
    removeQuickReply: (timestamp: string) => Promise<void>;
};
