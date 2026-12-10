// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
/**
 * makeInMemoryStore: chats, contacts, messages, groups, presences and labels kept in memory
 * from the socket's events. Optional; nothing in Baileys-Neo uses it on its own.
 *
 * Memory grows with every message stored. On busy bots set `maxMessagesPerChat`
 * and/or `storeHistory: false`, or keep only what you need yourself.
 */
import { Rift } from '../Rift/index.js';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { proto } from '#vendor/protococktail';
import { LabelAssociationType } from '../Types/LabelAssociation.js';
import { BufferJSON, md5, toNumber, updateMessageWithReaction, updateMessageWithReceipt } from '../Utils/index.js';
import { ensureCrypto } from '../Utils/crypto-wasm.js';
import { jidDecode, jidNormalizedUser } from '../WABinary/index.js';
import { KeyedDB } from './keyed-db.js';
import { ObjectRepository } from './object-repository.js';
import { makeOrderedDictionary } from './ordered-dictionary.js';

/** Chat order: pinned first (optional), then unarchived, then newest. */
export const waChatKey = (pin) => ({
    key: (c) => (pin ? (c.pinned ? '1' : '0') : '') +
        (c.archived ? '0' : '1') +
        (c.conversationTimestamp ? toNumber(c.conversationTimestamp).toString(16).padStart(8, '0') : '') +
        c.id,
    compare: (k1, k2) => k2.localeCompare(k1)
});

export const waMessageID = (m) => m.key.id || '';

export const waLabelAssociationKey = {
    key: (la) => (la.type === LabelAssociationType.Chat ? la.chatId + la.labelId : la.chatId + la.messageId + la.labelId),
    compare: (k1, k2) => k2.localeCompare(k1)
};

/** The chat a message key belongs to, as the store indexes it. */
const chatJidOf = (key) => jidNormalizedUser(key.remoteJid);

const MAX_LABELS = 20; // WhatsApp keeps at most 20 labels

/**
 * @param {object} [config]
 * @param {object} [config.socket] socket used to fetch profile pictures on contact updates
 * @param {object} [config.logger] Pino-compatible or custom logger
 * @param {object} [config.chatKey] chat sort key (default: pinned, unarchived, newest)
 * @param {object} [config.labelAssociationKey] label association sort key
 * @param {number} [config.maxMessagesPerChat=Infinity] keep at most this many messages per chat (oldest dropped)
 * @param {boolean} [config.storeHistory=true] store messages from history sync (false keeps only live messages)
 */
export const makeInMemoryStore = (config = {}) => {
    const {
        socket,
        chatKey = waChatKey(true),
        labelAssociationKey = waLabelAssociationKey,
        logger = DEFAULT_CONNECTION_CONFIG.logger.child({ stream: 'in-mem-store' }),
        maxMessagesPerChat = Infinity,
        storeHistory = true
    } = config;
    if (!(maxMessagesPerChat > 0)) {
        throw new Rift('INVALID_ARGUMENT', 'maxMessagesPerChat must be a positive number', { operation: 'makeInMemoryStore', field: 'maxMessagesPerChat' });
    }

    const chats = new KeyedDB(chatKey, (c) => c.id);
    const messages = {};
    const contacts = {};
    const groupMetadata = {};
    const presences = {};
    const state = { connection: 'close' };
    const labels = new ObjectRepository();
    const labelAssociations = new KeyedDB(labelAssociationKey, labelAssociationKey.key);

    const assertMessageList = (jid) => {
        if (!messages[jid]) {
            messages[jid] = makeOrderedDictionary(waMessageID, { limit: maxMessagesPerChat });
        }
        return messages[jid];
    };

    const contactsUpsert = (newContacts) => {
        const oldContacts = new Set(Object.keys(contacts));
        for (const contact of newContacts) {
            oldContacts.delete(contact.id);
            contacts[contact.id] = Object.assign(contacts[contact.id] || {}, contact);
        }
        return oldContacts;
    };

    const labelsUpsert = (newLabels) => {
        for (const label of newLabels) {
            labels.upsertById(label.id, label);
        }
    };

    /** Contact updates may carry a short hash instead of a JID (unsaved contacts). */
    const findContactByHash = async (hash) => {
        for (const id of Object.keys(contacts)) {
            const user = jidDecode(id)?.user;
            if (user) {
                await ensureCrypto();
                if ((await md5(Buffer.from(user + 'WA_ADD_NOTIF', 'utf8'))).toString('base64').slice(0, 3) === hash) {
                    return contacts[id];
                }
            }
        }
        return undefined;
    };

    /**
     * Listen to a socket's events and keep the store up to date.
     * @param ev the socket's event emitter (sock.ev)
     */
    const bind = (ev) => {
        ev.on('connection.update', (update) => {
            Object.assign(state, update);
        });

        ev.on('messaging-history.set', ({ chats: newChats, contacts: newContacts, messages: newMessages, isLatest, syncType }) => {
            if (syncType === proto.HistorySync.HistorySyncType.ON_DEMAND) {
                return; // on-demand history is returned to the caller, not stored
            }
            if (isLatest) {
                chats.clear();
                for (const id in messages) delete messages[id];
            }
            const chatsAdded = chats.insertIfAbsent(...newChats).length;
            logger.debug({ chatsAdded }, 'synced chats');
            const oldContacts = contactsUpsert(newContacts);
            if (isLatest) {
                for (const jid of oldContacts) delete contacts[jid];
            }
            logger.debug({ deletedContacts: isLatest ? oldContacts.size : 0, newContacts: newContacts.length }, 'synced contacts');
            if (storeHistory) {
                for (const msg of newMessages) {
                    assertMessageList(chatJidOf(msg.key)).upsert(msg, 'prepend');
                }
                logger.debug({ messages: newMessages.length }, 'synced messages');
            }
        });

        ev.on('contacts.upsert', (newContacts) => {
            contactsUpsert(newContacts);
        });

        ev.on('contacts.update', async (updates) => {
            for (const update of updates) {
                const contact = contacts[update.id] || (await findContactByHash(update.id));
                if (!contact) {
                    logger.debug({ update }, 'got update for non-existent contact');
                    continue;
                }
                if (update.imgUrl === 'changed') {
                    contact.imgUrl = socket ? await socket.profilePictureUrl(contact.id).catch(() => undefined) : undefined;
                }
                else if (update.imgUrl === 'removed') {
                    delete contact.imgUrl;
                }
            }
        });

        ev.on('chats.upsert', (newChats) => {
            chats.upsert(...newChats);
        });

        ev.on('chats.update', (updates) => {
            for (let update of updates) {
                const result = chats.update(update.id, (chat) => {
                    if (update.unreadCount > 0) {
                        update = { ...update, unreadCount: (chat.unreadCount || 0) + update.unreadCount };
                    }
                    Object.assign(chat, update);
                });
                if (!result) {
                    logger.debug({ update }, 'got update for non-existent chat');
                }
            }
        });

        ev.on('chats.delete', (deletions) => {
            for (const id of deletions) {
                chats.deleteById(id, false);
            }
        });

        ev.on('labels.edit', (label) => {
            if (label.deleted) {
                labels.deleteById(label.id);
            }
            else if (labels.findById(label.id) || labels.count() < MAX_LABELS) {
                labels.upsertById(label.id, label);
            }
            else {
                logger.warn({ label }, 'label limit reached');
            }
        });

        ev.on('labels.association', ({ type, association }) => {
            if (type === 'add') labelAssociations.upsert(association);
            else if (type === 'remove') labelAssociations.delete(association);
            else logger.warn({ type }, 'unknown label association operation');
        });

        ev.on('presence.update', ({ id, presences: update }) => {
            presences[id] = Object.assign(presences[id] || {}, update);
        });

        ev.on('messages.upsert', ({ messages: newMessages, type }) => {
            if (type !== 'append' && type !== 'notify') return;
            for (const msg of newMessages) {
                const jid = chatJidOf(msg.key);
                assertMessageList(jid).upsert(msg, 'append');
                if (type === 'notify' && !chats.get(jid)) {
                    ev.emit('chats.upsert', [{
                        id: jid,
                        conversationTimestamp: toNumber(msg.messageTimestamp),
                        unreadCount: 1
                    }]);
                }
            }
        });

        ev.on('messages.update', (updates) => {
            for (const { update, key } of updates) {
                const list = messages[chatJidOf(key)];
                const stored = list?.get(key.id);
                if (!stored) {
                    logger.debug({ key }, 'got update for non-existent message');
                    continue;
                }
                const changes = { ...update };
                if (changes.status && stored.status && changes.status <= stored.status) {
                    delete changes.status; // stored status is newer
                }
                list.updateAssign(key.id, changes);
            }
        });

        ev.on('messages.delete', (item) => {
            if ('all' in item) {
                messages[jidNormalizedUser(item.jid)]?.clear();
                return;
            }
            const list = messages[chatJidOf(item.keys[0])];
            if (list) {
                const ids = new Set(item.keys.map((k) => k.id));
                list.filter((m) => !ids.has(m.key.id));
            }
        });

        ev.on('groups.upsert', (groups) => {
            for (const group of groups) {
                groupMetadata[group.id] = group;
            }
        });

        ev.on('groups.update', (updates) => {
            for (const update of updates) {
                if (groupMetadata[update.id]) Object.assign(groupMetadata[update.id], update);
                else logger.debug({ update }, 'got update for non-existent group metadata');
            }
        });

        ev.on('group-participants.update', ({ id, participants, action }) => {
            const metadata = groupMetadata[id];
            if (!metadata) return;
            const matches = (p, other) => (other.id && p.id === other.id) || (other.phoneNumber && p.phoneNumber === other.phoneNumber);
            const toParticipant = (p) => (typeof p === 'string' ? { id: p } : p);
            const changed = participants.map(toParticipant);
            switch (action) {
                case 'add':
                    metadata.participants.push(...changed.map((p) => ({ id: p.id, phoneNumber: p.phoneNumber, admin: p.admin || null })));
                    break;
                case 'promote':
                case 'demote':
                    for (const participant of metadata.participants) {
                        if (changed.some((p) => matches(participant, p))) {
                            participant.admin = action === 'promote' ? 'admin' : null;
                        }
                    }
                    break;
                case 'remove':
                    metadata.participants = metadata.participants.filter((p) => !changed.some((c) => matches(p, c)));
                    break;
            }
        });

        ev.on('message-receipt.update', (updates) => {
            for (const { key, receipt } of updates) {
                const msg = messages[chatJidOf(key)]?.get(key.id);
                if (msg) updateMessageWithReceipt(msg, receipt);
            }
        });

        ev.on('messages.reaction', (reactions) => {
            for (const { key, reaction } of reactions) {
                const msg = messages[chatJidOf(key)]?.get(key.id);
                if (msg) updateMessageWithReaction(msg, reaction);
            }
        });
    };

    const toJSON = () => ({ chats, contacts, messages, labels, labelAssociations });

    const fromJSON = (json) => {
        chats.upsert(...(json.chats || []));
        labelAssociations.upsert(...(json.labelAssociations || []));
        contactsUpsert(Object.values(json.contacts || {}));
        labelsUpsert(Object.values(json.labels || {}));
        for (const jid in json.messages || {}) {
            const list = assertMessageList(jid);
            for (const msg of json.messages[jid]) {
                list.upsert(proto.WebMessageInfo.fromObject(msg), 'append');
            }
        }
    };

    const loadMessage = async (jid, id) => messages[jidNormalizedUser(jid)]?.get(id);

    return {
        chats,
        contacts,
        messages,
        groupMetadata,
        state,
        presences,
        labels,
        labelAssociations,
        bind,

        /**
         * Up to `count` stored messages of a chat, oldest first.
         * @param {string} jid chat
         * @param {number} count
         * @param {{ before?: object } | { after?: object }} [cursor] message key to page from
         */
        loadMessages: async (jid, count, cursor) => {
            const list = messages[jidNormalizedUser(jid)];
            if (!list) return [];
            if (cursor && 'after' in cursor) {
                const index = list.array.indexOf(list.get(cursor.after?.id));
                return index >= 0 ? list.array.slice(index + 1, index + 1 + count) : [];
            }
            let end = list.array.length;
            if (cursor?.before) {
                const before = list.get(cursor.before.id);
                if (!before) return [];
                end = list.array.indexOf(before);
            }
            return list.array.slice(Math.max(0, end - count), end);
        },
        loadMessage,
        /** Ready-made `getMessage` for the socket config (retries and poll decryption). */
        getMessage: async (key) => (await loadMessage(key.remoteJid, key.id))?.message || undefined,
        mostRecentMessage: async (jid) => messages[jidNormalizedUser(jid)]?.array.at(-1),

        /** Labels known so far (predefined ones and ones seen while editing). */
        getLabels: () => labels,
        /** Label associations of a chat. */
        getChatLabels: (chatId) => labelAssociations.filter((la) => la.chatId === chatId).all(),
        /** Label IDs of a message. */
        getMessageLabels: (messageId) => labelAssociations.filter((la) => la.messageId === messageId).all().map(({ labelId }) => labelId),

        fetchImageUrl: async (jid, sock = socket) => {
            const contact = contacts[jid];
            if (!contact) return sock?.profilePictureUrl(jid);
            if (typeof contact.imgUrl === 'undefined') {
                contact.imgUrl = await sock?.profilePictureUrl(jid);
            }
            return contact.imgUrl;
        },
        fetchGroupMetadata: async (jid, sock = socket) => {
            if (!groupMetadata[jid]) {
                const metadata = await sock?.groupMetadata(jid);
                if (metadata) groupMetadata[jid] = metadata;
            }
            return groupMetadata[jid];
        },
        fetchMessageReceipts: async ({ remoteJid, id }) => messages[jidNormalizedUser(remoteJid)]?.get(id)?.userReceipt,

        /** Counts, to watch memory use. */
        stats: () => ({
            chats: chats.length,
            contacts: Object.keys(contacts).length,
            groups: Object.keys(groupMetadata).length,
            messages: Object.values(messages).reduce((total, list) => total + list.size, 0)
        }),

        toJSON,
        fromJSON,
        /** Save to a JSON file (written to a temp file first, so a crash never leaves half a file). */
        writeToFile: (path) => {
            const tmp = `${path}.tmp`;
            writeFileSync(tmp, JSON.stringify(toJSON(), BufferJSON.replacer));
            renameSync(tmp, path);
        },
        readFromFile: (path) => {
            if (existsSync(path)) {
                logger.debug({ path }, 'reading from file');
                fromJSON(JSON.parse(readFileSync(path, { encoding: 'utf-8' }), BufferJSON.reviver));
            }
        }
    };
};
