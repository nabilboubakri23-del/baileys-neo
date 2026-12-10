// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { BaileysEventEmitter, Chat, ConnectionState, Contact, GroupMetadata, PresenceData, WAMessage, WAMessageKey } from '../Types/index.js';
import type { Label } from '../Types/Label.js';
import type { LabelAssociation } from '../Types/LabelAssociation.js';
import type { ILogger } from '../Utils/logger.js';
import { proto } from '#vendor/protococktail';
import { KeyedDB, type Comparable } from './keyed-db.js';
import { ObjectRepository } from './object-repository.js';
import { type OrderedDictionary } from './ordered-dictionary.js';
/** Chat order: pinned first (optional), then unarchived, then newest. */
export declare const waChatKey: (pin: boolean) => Comparable<Chat, string>;
export declare const waMessageID: (m: WAMessage) => string;
export declare const waLabelAssociationKey: Comparable<LabelAssociation, string>;
/** The socket members the store uses (profile pictures, group metadata). A `WASocket` fits. */
export type InMemoryStoreSocket = {
    profilePictureUrl: (jid: string, type?: 'preview' | 'image', timeoutMs?: number) => Promise<string | undefined>;
    groupMetadata: (jid: string) => Promise<GroupMetadata>;
};
export type InMemoryStoreConfig = {
    /** Socket used to fetch profile pictures on contact updates and by the fetch helpers */
    socket?: InMemoryStoreSocket;
    logger?: ILogger;
    /** Chat sort key (default: pinned, unarchived, newest) */
    chatKey?: Comparable<Chat, string>;
    /** Label association sort key */
    labelAssociationKey?: Comparable<LabelAssociation, string>;
    /** Keep at most this many messages per chat; the oldest are dropped. Default Infinity */
    maxMessagesPerChat?: number;
    /** Store messages from history sync. `false` keeps only live messages. Default true */
    storeHistory?: boolean;
};
/** Parsed store contents, as `readFromFile` reads them and `fromJSON` accepts them. */
export type InMemoryStoreJSON = {
    chats: Chat[];
    contacts: Record<string, Contact>;
    messages: Record<string, proto.IWebMessageInfo[]>;
    labels: Record<string, Label> | Label[];
    labelAssociations: LabelAssociation[];
};
/** A message key to page from: older than `before`, or newer than `after`. */
export type InMemoryStoreCursor = {
    before?: WAMessageKey;
} | {
    after?: WAMessageKey;
};
export type InMemoryStoreStats = {
    chats: number;
    contacts: number;
    groups: number;
    messages: number;
};
export interface InMemoryStore {
    chats: KeyedDB<Chat, string>;
    contacts: {
        [jid: string]: Contact;
    };
    /** Messages by normalized chat JID, oldest first. */
    messages: {
        [jid: string]: OrderedDictionary<WAMessage>;
    };
    groupMetadata: {
        [jid: string]: GroupMetadata;
    };
    state: ConnectionState;
    presences: {
        [jid: string]: {
            [participant: string]: PresenceData;
        };
    };
    labels: ObjectRepository<Label>;
    labelAssociations: KeyedDB<LabelAssociation, string>;
    /** Listen to a socket's events (`sock.ev`) and keep the store up to date. */
    bind: (ev: BaileysEventEmitter) => void;
    /** Up to `count` stored messages of a chat, oldest first. */
    loadMessages: (jid: string, count: number, cursor?: InMemoryStoreCursor) => Promise<WAMessage[]>;
    loadMessage: (jid: string, id: string) => Promise<WAMessage | undefined>;
    /** Ready-made `getMessage` for the socket config (retries and poll decryption). */
    getMessage: (key: WAMessageKey) => Promise<proto.IMessage | undefined>;
    mostRecentMessage: (jid: string) => Promise<WAMessage | undefined>;
    /** Labels known so far. */
    getLabels: () => ObjectRepository<Label>;
    /** Label associations of a chat. */
    getChatLabels: (chatId: string) => LabelAssociation[];
    /** Label IDs of a message. */
    getMessageLabels: (messageId: string) => string[];
    fetchImageUrl: (jid: string, sock?: InMemoryStoreSocket) => Promise<string | null | undefined>;
    fetchGroupMetadata: (jid: string, sock?: InMemoryStoreSocket) => Promise<GroupMetadata | undefined>;
    fetchMessageReceipts: (key: WAMessageKey) => Promise<proto.IUserReceipt[] | null | undefined>;
    /** Counts, to watch memory use. */
    stats: () => InMemoryStoreStats;
    toJSON: () => {
        chats: KeyedDB<Chat, string>;
        contacts: {
            [jid: string]: Contact;
        };
        messages: {
            [jid: string]: OrderedDictionary<WAMessage>;
        };
        labels: ObjectRepository<Label>;
        labelAssociations: KeyedDB<LabelAssociation, string>;
    };
    fromJSON: (json: Partial<InMemoryStoreJSON>) => void;
    /** Save to a JSON file (temp file + rename). */
    writeToFile: (path: string) => void;
    /** Load from a JSON file written by `writeToFile`, when it exists. */
    readFromFile: (path: string) => void;
}
/**
 * Chats, contacts, messages, groups, presences and labels kept in memory from the socket's events.
 * Memory grows with every message stored: on busy bots set `maxMessagesPerChat` and/or `storeHistory: false`.
 */
export declare const makeInMemoryStore: (config?: InMemoryStoreConfig) => InMemoryStore;
