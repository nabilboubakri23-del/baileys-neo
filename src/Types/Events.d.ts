// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { Rift } from '../Rift/index.js';
import { proto } from '#vendor/protococktail';
import type { AuthenticationCreds, LIDMapping } from './Auth.js';
import type { WACallEvent } from './Call.js';
import type { Chat, ChatUpdate, PresenceData } from './Chat.js';
import type { Contact } from './Contact.js';
import type { GroupMetadata, GroupParticipant, ParticipantAction, RequestJoinAction, RequestJoinMethod } from './GroupMetadata.js';
import type { Label } from './Label.js';
import type { LabelAssociation } from './LabelAssociation.js';
import type { MessageUpsertType, MessageUserReceiptUpdate, WAMessage, WAMessageKey, WAMessageUpdate } from './Message.js';
import type { ConnectionState, NewChatMessageCapInfo } from './State.js';
export type BaileysEventMap = {
    /** connection state has been updated -- WS closed, opened, connecting etc. */
    'connection.update': Partial<ConnectionState>;
    /** credentials updated -- some metadata, keys or something */
    'creds.update': Partial<AuthenticationCreds>;
    /** set chats (history sync), everything is reverse chronologically sorted */
    'messaging-history.set': {
        chats: Chat[];
        contacts: Contact[];
        messages: WAMessage[];
        lidPnMappings?: LIDMapping[];
        isLatest?: boolean;
        progress?: number | null;
        syncType?: proto.HistorySync.HistorySyncType | null;
        pastParticipants?: proto.IPastParticipants[] | null;
        chunkOrder?: number | null;
        peerDataRequestSessionId?: string | null;
    };
    /** signals history sync milestones (completion or stall) per sync type */
    'messaging-history.status': {
        /** which sync phase this status refers to */
        syncType: proto.HistorySync.HistorySyncType;
        /** the status of this sync phase */
        status: 'complete' | 'paused';
        /**
         * progress === 100 was received from the server.
         * when false, completion was inferred via timeout (no more chunks arriving).
         */
        explicit: boolean;
    };
    /** upsert chats */
    'chats.upsert': Chat[];
    /** update the given chats */
    'chats.update': ChatUpdate[];
    'lid-mapping.update': LIDMapping;
    /** delete chats with given ID */
    'chats.delete': string[];
    /** presence of contact in a chat updated */
    'presence.update': {
        id: string;
        presences: {
            [participant: string]: PresenceData;
        };
    };
    'contacts.upsert': Contact[];
    'contacts.update': Partial<Contact>[];
    'messages.delete': {
        keys: WAMessageKey[];
    } | {
        jid: string;
        all: true;
    };
    'messages.update': WAMessageUpdate[];
    'messages.media-update': {
        key: WAMessageKey;
        media?: {
            ciphertext: Uint8Array;
            iv: Uint8Array;
        };
        /** Why the connection closed: code, status, retry advice, account, session and disconnect reason. */
        error?: Rift;
    }[];
    /**
     * add/update the given messages. If they were received while the connection was online,
     * the update will have type: "notify"
     * if requestId is provided, then the messages was received from the phone due to it being unavailable
     *  */
    'messages.upsert': {
        messages: WAMessage[];
        type: MessageUpsertType;
        requestId?: string;
    };
    /** message was reacted to. If reaction was removed -- then "reaction.text" will be falsey */
    'messages.reaction': {
        key: WAMessageKey;
        reaction: proto.IReaction;
    }[];
    'message-receipt.update': MessageUserReceiptUpdate[];
    'groups.upsert': GroupMetadata[];
    'groups.update': Partial<GroupMetadata>[];
    /** apply an action to participants in a group */
    /** AI group events: emitted alongside the core group events, and only when an AI bot is involved. */
    'ai-groups.upsert': GroupMetadata[];
    'ai-groups.update': Partial<GroupMetadata>[];
    'ai-groups.participants.update': {
        id: string;
        author: string;
        participants: string[];
        action: ParticipantAction;
    };
    /** Group and channel status: posted, deleted, and an incoming channel status stanza. */
    'group-status.sent': {
        jid: string;
        id: string;
        posterStatusId: string;
        sourceType: number;
        hasMedia: boolean;
        music?: { songId: string; title: string; author: string };
    };
    'group-status.deleted': { jid: string; id: string; statusId: string };
    /** HD dual upload and image polls: one event per helper that sent media. */
    'association.hd.sent': { jid: string; parentKey: proto.IMessageKey; hdKey: proto.IMessageKey; mediaType: 'image' | 'video' };
    'image-poll.option.sent': { jid: string; pollKey: proto.IMessageKey; optionIndex: number; optionText: string; key: proto.IMessageKey };
    'image-poll.sent': { jid: string; pollKey: proto.IMessageKey; optionCount: number };
    /** Chat wallpaper and themes: one event per call that changed a chat's theme. */
    'chat-theme.update': {
        jid: string;
        kind: 'preset' | 'solid' | 'wallpaper' | 'clear';
        id?: string;
        theme?: string;
        backgroundLightArgb?: number;
        backgroundDarkArgb?: number;
        isDoodleEnabled?: boolean;
        dimLevel?: number;
        directPath?: string;
    };
    /** View-once recovery (`handleViewOnce`): a view-once whose media was recovered. */
    'view-once.recovered': import('../Utils/view-once.js').ViewOnceResult;
    /** View-once recovery: a view-once without keys now waiting for a copy from its sender. */
    'view-once.pending': { key: WAMessageKey; type: import('../Utils/view-once.js').ViewOnceMediaType; expiresAt: number };
    /** View-once recovery: a view-once that could not be recovered. */
    'view-once.failed': { key?: WAMessageKey; error: Rift };
    /** Payments (`sock.requestPayment`): a payment request was sent. */
    'payment.requested': { jid: string; key: WAMessageKey; amount1000: number; currency: string; from: string; expiryTimestamp: number };
    /** Payments (`sock.sendPayment`): a payment against a request was sent. */
    'payment.sent': { jid: string; key: WAMessageKey; requestKey: WAMessageKey };
    /** Payments (`sock.declinePaymentRequest`): a request you received was declined. */
    'payment.declined': { jid: string; key: WAMessageKey; requestKey: WAMessageKey };
    /** Payments (`sock.cancelPaymentRequest`): a request you sent was cancelled. */
    'payment.cancelled': { jid: string; key: WAMessageKey; requestKey: WAMessageKey };
    /** Payments (`sock.sendPaymentInvite`): an invite to WhatsApp payments was sent. */
    'payment.invite': { jid: string; key: WAMessageKey; serviceType: number; expiryTimestamp: number };
    /** Baileys-Neo (NABIL): history-sync chunk queue, one step of one chunk (queued, downloading, retrying, waiting, applying, applied, duplicate, failed, cancelled). */
    'messaging-history.chunk': import('../Utils/history-chunk-queue.js').HistoryChunkEvent;
    'channel-status.sent': { id: string; channelJid: string; message: proto.IMessage };
    'channel-status.receive': {
        id: string;
        channelJid: string;
        type: string;
        serverId?: string;
        messageTimestamp: number;
        offline: boolean;
        text?: string;
        backgroundArgb?: number;
        font?: number;
        message: proto.IMessage;
    };
    'group-participants.update': {
        id: string;
        author: string;
        authorPn?: string;
        authorUsername?: string;
        participants: GroupParticipant[];
        action: ParticipantAction;
    };
    'group.join-request': {
        id: string;
        author: string;
        authorPn?: string;
        authorUsername?: string;
        participant: string;
        participantPn?: string;
        action: RequestJoinAction;
        method: RequestJoinMethod;
    };
    'group.member-tag.update': {
        groupId: string;
        participant: string;
        participantAlt?: string;
        label: string;
        messageTimestamp?: number;
    };
    'blocklist.set': {
        blocklist: string[];
    };
    'blocklist.update': {
        blocklist: string[];
        type: 'add' | 'remove';
    };
    /** Receive an update on a call, including when the call was received, rejected, accepted */
    call: WACallEvent[];
    'labels.edit': Label;
    'labels.association': {
        association: LabelAssociation;
        type: 'add' | 'remove';
    };
    /** Newsletter-related events */
    'newsletter.reaction': {
        id: string;
        server_id: string;
        reaction: {
            code?: string;
            count?: number;
            removed?: boolean;
        };
    };
    'newsletter.view': {
        id: string;
        server_id: string;
        count: number;
    };
    'newsletter-participants.update': {
        id: string;
        author: string;
        user: string;
        new_role: string;
        action: string;
    };
    'newsletter-settings.update': {
        id: string;
        /** The changed settings: `name` and `description` from a notification, the raw settings object from a MEX update */
        update: { name?: string; description?: string; [setting: string]: unknown };
    };
    'message-capping.update': NewChatMessageCapInfo;
    /** Settings and actions sync events */
    'chats.lock': {
        id: string;
        locked: boolean;
    };
    'settings.update': {
        setting: 'unarchiveChats';
        value: boolean;
    } | {
        setting: 'locale';
        value: string;
    } | {
        setting: 'disableLinkPreviews';
        value: proto.SyncActionValue.IPrivacySettingDisableLinkPreviewsAction;
    } | {
        setting: 'timeFormat';
        value: proto.SyncActionValue.ITimeFormatAction;
    } | {
        setting: 'privacySettingRelayAllCalls';
        value: proto.SyncActionValue.IPrivacySettingRelayAllCalls;
    } | {
        setting: 'statusPrivacy';
        value: proto.SyncActionValue.IStatusPrivacyAction;
    } | {
        setting: 'notificationActivitySetting';
        value: proto.SyncActionValue.NotificationActivitySettingAction.NotificationActivitySetting;
    } | {
        setting: 'channelsPersonalisedRecommendation';
        value: proto.SyncActionValue.IPrivacySettingChannelsPersonalisedRecommendationAction;
    };
};
export type BufferedEventData = {
    historySets: {
        chats: {
            [jid: string]: Chat;
        };
        contacts: {
            [jid: string]: Contact;
        };
        messages: {
            [uqId: string]: WAMessage;
        };
        empty: boolean;
        isLatest: boolean;
        progress?: number | null;
        syncType?: proto.HistorySync.HistorySyncType;
        pastParticipants?: proto.IPastParticipants[];
        chunkOrder?: number | null;
        peerDataRequestSessionId?: string;
    };
    chatUpserts: {
        [jid: string]: Chat;
    };
    chatUpdates: {
        [jid: string]: ChatUpdate;
    };
    chatDeletes: Set<string>;
    contactUpserts: {
        [jid: string]: Contact;
    };
    contactUpdates: {
        [jid: string]: Partial<Contact>;
    };
    messageUpserts: {
        [key: string]: {
            type: MessageUpsertType;
            message: WAMessage;
        };
    };
    messageUpdates: {
        [key: string]: WAMessageUpdate;
    };
    messageDeletes: {
        [key: string]: WAMessageKey;
    };
    messageReactions: {
        [key: string]: {
            key: WAMessageKey;
            reactions: proto.IReaction[];
        };
    };
    messageReceipts: {
        [key: string]: {
            key: WAMessageKey;
            userReceipt: proto.IUserReceipt[];
        };
    };
    groupUpdates: {
        [jid: string]: Partial<GroupMetadata>;
    };
};
export type BaileysEvent = keyof BaileysEventMap;
export interface BaileysEventEmitter {
    on<T extends keyof BaileysEventMap>(event: T, listener: (arg: BaileysEventMap[T]) => void): void;
    off<T extends keyof BaileysEventMap>(event: T, listener: (arg: BaileysEventMap[T]) => void): void;
    removeAllListeners<T extends keyof BaileysEventMap>(event: T): void;
    emit<T extends keyof BaileysEventMap>(event: T, arg: BaileysEventMap[T]): boolean;
}
