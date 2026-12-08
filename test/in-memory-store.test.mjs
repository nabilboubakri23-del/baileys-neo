// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// makeInMemoryStore: events in, queryable state out; limits; save/load.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KeyedDB, makeInMemoryStore, makeOrderedDictionary, proto, waChatKey } from '../src/index.js'

const ok = (name) => console.log('ok', name)
const silent = { debug() {}, warn() {}, info() {}, error() {}, trace() {}, child() { return silent } }
const ev = new EventEmitter()
const chat = '212600000001@s.whatsapp.net'
const group = '120363000000000001@g.us'
const msg = (id, jid = chat, ts = 1, text = id) => proto.WebMessageInfo.fromObject({
	key: { remoteJid: jid, id, fromMe: false },
	messageTimestamp: ts,
	message: { conversation: text }
})

// KeyedDB
const db = new KeyedDB(waChatKey(true), (c) => c.id)
db.upsert({ id: 'a', conversationTimestamp: 1 }, { id: 'b', conversationTimestamp: 3 }, { id: 'c', conversationTimestamp: 2, pinned: true })
assert.deepEqual(db.all().map((c) => c.id), ['c', 'b', 'a'])
db.update('a', (c) => { c.conversationTimestamp = 9 })
assert.deepEqual(db.all().map((c) => c.id), ['c', 'a', 'b'])
assert.equal(db.insertIfAbsent({ id: 'a' }).length, 0)
db.deleteById('b')
assert.equal(db.length, 2)
assert.equal(db.filter((c) => c.pinned).all().length, 1)
assert.deepEqual(db.paginated('c', 1).map((c) => c.id), ['a'])
ok('KeyedDB: sorted, update re-sorts, insertIfAbsent, delete, filter, paginated')

// ordered dictionary limit
const dict = makeOrderedDictionary((m) => m.key.id, { limit: 3 })
for (const id of ['1', '2', '3', '4', '5']) dict.upsert(msg(id))
assert.deepEqual(dict.array.map((m) => m.key.id), ['3', '4', '5'])
assert.equal(dict.get('1'), undefined)
dict.upsert(msg('0'), 'prepend')
assert.deepEqual(dict.array.map((m) => m.key.id), ['3', '4', '5'])
ok('ordered dictionary: limit drops the oldest, history beyond the limit is not kept')

// store
const store = makeInMemoryStore({ logger: silent, maxMessagesPerChat: 50 })
store.bind(ev)
ev.emit('connection.update', { connection: 'open' })
assert.equal(store.state.connection, 'open')

ev.emit('messaging-history.set', {
	chats: [{ id: chat, conversationTimestamp: 1 }],
	contacts: [{ id: chat, name: 'Nabil' }],
	messages: [msg('h1', chat, 1)],
	isLatest: true
})
assert.equal(store.contacts[chat].name, 'Nabil')
assert.equal((await store.loadMessage(chat, 'h1')).message.conversation, 'h1')

ev.emit('messages.upsert', { type: 'notify', messages: [msg('m1', chat, 2), msg('g1', group, 3)] })
assert.ok(store.chats.get(group), 'notify creates the chat')
assert.equal(store.chats.get(group).unreadCount, 1)
assert.deepEqual((await store.loadMessages(chat, 10)).map((m) => m.key.id), ['h1', 'm1'])
assert.deepEqual((await store.loadMessages(chat, 1)).map((m) => m.key.id), ['m1'])
assert.deepEqual((await store.loadMessages(chat, 10, { before: { id: 'm1' } })).map((m) => m.key.id), ['h1'])
assert.deepEqual((await store.loadMessages(chat, 10, { after: { id: 'h1' } })).map((m) => m.key.id), ['m1'])
assert.equal((await store.getMessage({ remoteJid: chat, id: 'm1' })).conversation, 'm1')
assert.equal((await store.mostRecentMessage(chat)).key.id, 'm1')
ok('history sync, live messages, chat creation, loadMessages paging, getMessage')

ev.emit('messages.update', [{ key: { remoteJid: chat, id: 'm1' }, update: { status: 4 } }])
ev.emit('messages.update', [{ key: { remoteJid: chat, id: 'm1' }, update: { status: 2 } }])
assert.equal((await store.loadMessage(chat, 'm1')).status, 4)
ev.emit('messages.reaction', [{ key: { remoteJid: chat, id: 'm1' }, reaction: { key: { remoteJid: chat, fromMe: true, id: 'r1' }, text: '❤️' } }])
assert.equal((await store.loadMessage(chat, 'm1')).reactions[0].text, '❤️')
ev.emit('messages.delete', { keys: [{ remoteJid: chat, id: 'h1' }] })
assert.equal(await store.loadMessage(chat, 'h1'), undefined)
ok('status never goes back, reactions, deletes')

ev.emit('chats.update', [{ id: group, unreadCount: 2 }])
assert.equal(store.chats.get(group).unreadCount, 3)
ev.emit('chats.delete', [group, 'missing@g.us'])
assert.equal(store.chats.get(group), undefined)
ok('chat updates add unread counts, deletes tolerate unknown chats')

ev.emit('groups.upsert', [{ id: group, subject: 'NEO', participants: [{ id: '1@lid', admin: null }] }])
ev.emit('group-participants.update', { id: group, action: 'add', participants: [{ id: '2@lid' }] })
ev.emit('group-participants.update', { id: group, action: 'promote', participants: [{ id: '2@lid' }] })
assert.equal(store.groupMetadata[group].participants[1].admin, 'admin')
ev.emit('group-participants.update', { id: group, action: 'demote', participants: ['2@lid'] })
assert.equal(store.groupMetadata[group].participants[1].admin, null)
ev.emit('group-participants.update', { id: group, action: 'remove', participants: [{ id: '1@lid' }] })
assert.deepEqual(store.groupMetadata[group].participants.map((p) => p.id), ['2@lid'])
ev.emit('groups.update', [{ id: group, subject: 'NEO BOT' }])
assert.equal(store.groupMetadata[group].subject, 'NEO BOT')
ok('groups: upsert, add, promote, demote, remove, update')

ev.emit('labels.edit', { id: '1', name: 'VIP' })
ev.emit('labels.association', { type: 'add', association: { type: 'label_jid', chatId: chat, labelId: '1' } })
assert.equal(store.getLabels().count(), 1)
assert.equal(store.getChatLabels(chat).length, 1)
ev.emit('presence.update', { id: chat, presences: { [chat]: { lastKnownPresence: 'composing' } } })
assert.equal(store.presences[chat][chat].lastKnownPresence, 'composing')
ok('labels, label associations, presences')

const fetched = makeInMemoryStore({ logger: silent, socket: { groupMetadata: async (id) => ({ id, subject: 'x', participants: [] }) } })
assert.equal((await fetched.fetchGroupMetadata(group)).subject, 'x')
ok('fetchGroupMetadata uses the store socket by default')

// save and load, binary fields kept
ev.emit('messages.upsert', { type: 'append', messages: [proto.WebMessageInfo.fromObject({ key: { remoteJid: chat, id: 'bin' }, message: { imageMessage: { mediaKey: Buffer.from([1, 2, 3]) } } })] })
const file = join(mkdtempSync(join(tmpdir(), 'neo-store-')), 'store.json')
store.writeToFile(file)
assert.ok(existsSync(file) && !existsSync(file + '.tmp'))
const copy = makeInMemoryStore({ logger: silent })
copy.readFromFile(file)
assert.equal((await copy.loadMessage(chat, 'm1')).message.conversation, 'm1')
assert.deepEqual([...(await copy.loadMessage(chat, 'bin')).message.imageMessage.mediaKey], [1, 2, 3])
assert.equal(copy.contacts[chat].name, 'Nabil')
assert.ok(JSON.parse(readFileSync(file, 'utf8')).chats.length >= 1)
ok('writeToFile is atomic, readFromFile restores messages (with buffers), contacts, chats')

// limits and storeHistory
const small = makeInMemoryStore({ logger: silent, maxMessagesPerChat: 2, storeHistory: false })
const ev2 = new EventEmitter()
small.bind(ev2)
ev2.emit('messaging-history.set', { chats: [], contacts: [], messages: [msg('old')], isLatest: false })
ev2.emit('messages.upsert', { type: 'notify', messages: [msg('a'), msg('b'), msg('c')] })
assert.deepEqual((await small.loadMessages(chat, 10)).map((m) => m.key.id), ['b', 'c'])
assert.equal(small.stats().messages, 2)
assert.throws(() => makeInMemoryStore({ maxMessagesPerChat: 0 }), /positive/)
ok('maxMessagesPerChat and storeHistory: false keep memory bounded; stats()')

console.log('ALL PASS in-memory-store')
