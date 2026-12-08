// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeGroupsSocket } from './groups.js';
import type { SocketConfig, WAMediaUpload } from '../Types/index.js';
import type { NewsletterMetadata, NewsletterUpdate } from '../Types/index.js';
export declare const makeNewsletterSocket: (config: SocketConfig) => ReturnType<typeof makeGroupsSocket> & {
    newsletterCreate: (name: string, description?: string) => Promise<NewsletterMetadata>;
    newsletterUpdate: (jid: string, updates: NewsletterUpdate) => Promise<unknown>;
    newsletterSubscribers: (jid: string) => Promise<{
        subscribers: number;
    }>;
    newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<NewsletterMetadata | null>;
    newsletterFollow: (jid: string) => Promise<unknown>;
    newsletterUnfollow: (jid: string) => Promise<unknown>;
    newsletterMute: (jid: string) => Promise<unknown>;
    newsletterUnmute: (jid: string) => Promise<unknown>;
    newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
    newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
    newsletterUpdatePicture: (jid: string, content: WAMediaUpload) => Promise<unknown>;
    newsletterRemovePicture: (jid: string) => Promise<unknown>;
    newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
    /** The raw `message_updates` answer: `<messages>` with one `<message server_id>` per post. */
    newsletterFetchMessages: (jid: string, count: number, since?: number, after?: number) => Promise<import("../WABinary/index.js").BinaryNode>;
    subscribeNewsletterUpdates: (jid: string) => Promise<{
        duration: string;
    } | null>;
    newsletterAdminCount: (jid: string) => Promise<number>;
    newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
    newsletterDemote: (jid: string, userJid: string) => Promise<void>;
    newsletterDelete: (jid: string) => Promise<void>;
    /** Baileys-Neo: every newsletter (channel) this account follows */
    newsletterFetchAllSubscribe: () => Promise<unknown>;
};
export type NewsletterSocket = ReturnType<typeof makeNewsletterSocket>;
