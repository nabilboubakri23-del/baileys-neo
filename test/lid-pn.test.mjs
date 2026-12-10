// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.4: LID / PN. Pairs from group metadata and group notifications are stored in the LID
// mapping store and announced; one's own quoted message is attributed by LID in a LID chat.
import assert from 'node:assert/strict'
import { collectLidPnPairs, generateWAMessageFromContent, jidNormalizedUser, getGroupMetadataLidPnPairs, getGroupNotificationLidPnPairs } from '../src/index.js'
import { parseGroupParticipant } from '../src/Socket/group-validation.js'
import { parseGroupParticipant } from '../src/Socket/group-validation.js'
import { createMockServer, ME, ME_LID } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const GROUP = '120363000000000002@g.us'
const ALICE = '212611111111@s.whatsapp.net'
const ALICE_LID = '100000000011@lid'
const BOB = '212622222222@s.whatsapp.net'
const BOB_LID = '100000000022@lid'
const CAROL = '212633333333@s.whatsapp.net'
const CAROL_LID = '100000000033@lid'
const HOSTED_PN = '212644444444@hosted'
const HOSTED_LID = '100000000044@hosted.lid'

// 1 the pure helpers
{
	assert.deepEqual(collectLidPnPairs([
		{ lid: `${ALICE_LID.split('@')[0]}:3@lid`, pn: ALICE },
		{ lid: ALICE, pn: ALICE_LID },
		{ lid: ALICE_LID, pn: ALICE },
		{ lid: ALICE_LID },
		{ lid: GROUP, pn: ALICE },
		null
	]), [{ lid: ALICE_LID, pn: ALICE }], 'normalized, either order, de-duplicated, invalid dropped')
	assert.deepEqual(collectLidPnPairs(undefined), [])
	assert.deepEqual(collectLidPnPairs([{ lid: HOSTED_PN, pn: HOSTED_LID }]), [{ lid: HOSTED_LID, pn: HOSTED_PN }], 'a reversed hosted pair is normalized on its own')
	assert.deepEqual(collectLidPnPairs([
		{ lid: '100000000044@hosted.lid', pn: '212644444444@hosted' },
		{ lid: '212644444444@hosted', pn: '100000000044@hosted.lid' }
	]), [{ lid: '100000000044@hosted.lid', pn: '212644444444@hosted' }], 'hosted identities are normalized, direction-independent and de-duplicated')

	const metadata = {
		id: GROUP, subject: 'Neo', owner: ALICE_LID, ownerPn: ALICE, subjectOwner: BOB_LID, subjectOwnerPn: BOB,
		participants: [{ id: ALICE_LID, phoneNumber: ALICE }, { id: CAROL, lid: CAROL_LID }, { id: '100000000044@lid' }]
	}
	assert.deepEqual(getGroupMetadataLidPnPairs(metadata), [{ lid: ALICE_LID, pn: ALICE }, { lid: BOB_LID, pn: BOB }, { lid: CAROL_LID, pn: CAROL }])
	assert.deepEqual(getGroupMetadataLidPnPairs({ participants: [{ id: HOSTED_LID, phoneNumber: HOSTED_PN }] }), [{ lid: HOSTED_LID, pn: HOSTED_PN }], 'hosted participant pairs are collected')
	assert.deepEqual(getGroupMetadataLidPnPairs({ participants: [{ id: HOSTED_LID, phoneNumber: HOSTED_PN }] }), [{ lid: HOSTED_LID, pn: HOSTED_PN }], 'hosted participant pairs are collected')
	assert.deepEqual(getGroupMetadataLidPnPairs(undefined), [])

	const notification = {
		tag: 'notification',
		attrs: { from: GROUP, type: 'w:gp2', id: 'N1', participant: ALICE_LID, participant_pn: ALICE, t: '1700000000' },
		content: [{ tag: 'add', attrs: {}, content: [
			{ tag: 'participant', attrs: { jid: BOB_LID, phone_number: BOB } },
			{ tag: 'participant', attrs: { jid: CAROL, lid: CAROL_LID } },
			{ tag: 'participant', attrs: { jid: HOSTED_LID, phone_number: HOSTED_PN, participant_username: 'hosted_user' } }
		] }]
	}
	assert.deepEqual(getGroupNotificationLidPnPairs(notification), [{ lid: ALICE_LID, pn: ALICE }, { lid: BOB_LID, pn: BOB }, { lid: CAROL_LID, pn: CAROL }])
	assert.deepEqual(getGroupNotificationLidPnPairs({ tag: 'notification', attrs: { participant: HOSTED_LID, participant_pn: HOSTED_PN } }), [{ lid: HOSTED_LID, pn: HOSTED_PN }], 'hosted notification pairs are collected')
	assert.deepEqual(getGroupNotificationLidPnPairs({ tag: 'notification', attrs: { participant: HOSTED_LID, participant_pn: HOSTED_PN } }), [{ lid: HOSTED_LID, pn: HOSTED_PN }], 'hosted notification pairs are collected')
	assert.deepEqual(getGroupNotificationLidPnPairs({ tag: 'notification' }), [])
	assert.deepEqual(parseGroupParticipant({ attrs: { jid: HOSTED_LID, phone_number: HOSTED_PN, participant_username: 'hosted_user' } }), { id: HOSTED_LID, phoneNumber: HOSTED_PN, lid: undefined, username: 'hosted_user', admin: null }, 'hosted participant parser preserves identifiers and username')
	assert.equal(parseGroupParticipant({ attrs: { jid: HOSTED_LID, phone_number: ALICE } }).phoneNumber, undefined, 'cross-domain PN/LID pairs are not trusted')
	assert.deepEqual(parseGroupParticipant({ attrs: { jid: HOSTED_LID, phone_number: HOSTED_PN, participant_username: 'hosted_user' } }), { id: HOSTED_LID, phoneNumber: HOSTED_PN, lid: undefined, username: 'hosted_user', admin: null }, 'hosted participant parser preserves identifiers and username')
	ok('pairs from candidates, group metadata and group notifications')
}

// 2 group metadata stores the pairs it names
{
	const groupNode = {
		tag: 'group',
		attrs: { id: GROUP.split('@')[0], subject: 'Neo', s_o: BOB_LID, s_o_pn: BOB, creation: '1690000000', creator: ALICE_LID, creator_pn: ALICE, size: '2', addressing_mode: 'lid' },
		content: [
			{ tag: 'participant', attrs: { jid: ALICE_LID, phone_number: ALICE, type: 'superadmin' } },
			{ tag: 'participant', attrs: { jid: CAROL, lid: CAROL_LID } },
			{ tag: 'participant', attrs: { jid: HOSTED_LID, phone_number: HOSTED_PN, participant_username: 'hosted_user' } }
		]
	}
	const server = createMockServer({ respond: (node) => (node.attrs.xmlns === 'w:g2' ? (node.attrs.to === '@g.us' ? { tag: 'groups', attrs: {}, content: [groupNode] } : groupNode) : undefined) })
	const { sock } = server
	const announced = []
	sock.ev.on('lid-mapping.update', (pair) => announced.push(pair))
	const metadata = await sock.groupMetadata(GROUP)
	assert.equal(metadata.id, GROUP)
	assert.equal(metadata.participants[2].phoneNumber, HOSTED_PN, 'group metadata retains hosted phone number')
	assert.equal(metadata.participants[2].username, 'hosted_user', 'group metadata retains hosted username')
	assert.equal(metadata.participants[2].phoneNumber, HOSTED_PN, 'group metadata retains hosted phone number')
	assert.equal(metadata.participants[2].username, 'hosted_user', 'group metadata retains hosted username')
	assert.equal(jidNormalizedUser(await sock.signalRepository.lidMapping.getPNForLID(ALICE_LID)), ALICE)
	assert.equal(jidNormalizedUser(await sock.signalRepository.lidMapping.getLIDForPN(CAROL)), CAROL_LID)
	assert.equal(await sock.signalRepository.lidMapping.getPNForLID(HOSTED_LID), HOSTED_PN, 'hosted group pair is learned into the mapping store')
	assert.equal(await sock.signalRepository.lidMapping.getPNForLID(HOSTED_LID), HOSTED_PN, 'hosted group pair is learned into the mapping store')
	assert.ok(announced.some((pair) => pair.lid === CAROL_LID && pair.pn === CAROL), 'lid-mapping.update emitted')

	const all = await sock.groupFetchAllParticipating()
	assert.ok(all[GROUP])
	await server.close()
	ok('groupMetadata and groupFetchAllParticipating store and announce their LID / PN pairs')
}

// 3 a w:gp2 notification stores the pairs it names
{
	const server = createMockServer()
	const { sock } = server
	const stored = new Promise((resolve) => sock.ev.on('lid-mapping.update', (pair) => pair.lid === BOB_LID && resolve(pair)))
	sock.ws.emit('CB:notification', {
		tag: 'notification',
		attrs: { from: GROUP, type: 'w:gp2', id: 'N2', participant: ALICE_LID, participant_pn: ALICE, t: '1700000000', addressing_mode: 'lid' },
		content: [{ tag: 'add', attrs: {}, content: [{ tag: 'participant', attrs: { jid: BOB_LID, phone_number: BOB } }] }]
	})
	assert.deepEqual(await stored, { lid: BOB_LID, pn: BOB })
	assert.equal(jidNormalizedUser(await sock.signalRepository.lidMapping.getPNForLID(ALICE_LID)), ALICE)
	assert.equal(jidNormalizedUser(await sock.signalRepository.lidMapping.getLIDForPN(BOB)), BOB_LID)
	await server.close()
	ok('a group notification stores and announces its LID / PN pairs')
}

// 4 one's own quoted message is attributed in the addressing of its chat
{
	const quote = (key) => generateWAMessageFromContent(GROUP, { extendedTextMessage: { text: 'reply' } }, {
		userJid: ME, userLid: ME_LID, quoted: { key: { fromMe: true, id: 'Q1', ...key }, message: { conversation: 'original' } }
	}).message.extendedTextMessage.contextInfo.participant
	assert.equal(quote({ remoteJid: GROUP }), '212600000001@s.whatsapp.net', 'PN chat: phone number')
	assert.equal(quote({ remoteJid: GROUP, addressingMode: 'lid' }), '100000000001@lid', 'LID chat: LID')
	assert.equal(quote({ remoteJid: ALICE_LID }), '100000000001@lid', 'LID 1:1 chat: LID')
	assert.equal(quote({ remoteJid: GROUP, participant: '100000000001:2@lid' }), '100000000001@lid', 'the id it was sent as')
	const withoutLid = generateWAMessageFromContent(GROUP, { conversation: 'reply' }, {
		userJid: ME, quoted: { key: { fromMe: true, id: 'Q2', remoteJid: GROUP, addressingMode: 'lid' }, message: { conversation: 'original' } }
	}).message.extendedTextMessage.contextInfo.participant
	assert.equal(withoutLid, '212600000001@s.whatsapp.net', 'no LID known: phone number, as before')
	ok('quoting your own message: LID in a LID chat, phone number otherwise')
}

// 5 hosted PN and hosted LID mappings are stored and retrieved in both directions
{
	const server = createMockServer()
	const { sock } = server
	const mapping = sock.signalRepository.lidMapping
	await mapping.storeLIDPNMappings([{ lid: HOSTED_LID, pn: HOSTED_PN }])
	mapping.mappingCache.clear()
	assert.equal(await mapping.getLIDForPN(HOSTED_PN), HOSTED_LID, 'hosted PN resolves to hosted LID')
	assert.equal(await mapping.getPNForLID(HOSTED_LID), HOSTED_PN, 'hosted LID resolves to hosted PN without :0')
	assert.equal(await mapping.getLIDForPN(await mapping.getPNForLID(HOSTED_LID)), HOSTED_LID, 'hosted PN/LID round-trip preserves the hosted identity')
	await server.close()
	ok('hosted PN and hosted LID mappings store, retrieve, and round-trip')
}

// 6 device zero is the primary device, while positive devices are preserved
{
	const server = createMockServer()
	const { sock } = server
	const mapping = sock.signalRepository.lidMapping
	await mapping.storeLIDPNMappings([{ lid: ALICE_LID, pn: ALICE }])
	mapping.mappingCache.clear()
	assert.equal(await mapping.getLIDForPN('212611111111:0@s.whatsapp.net'), ALICE_LID, 'PN device 0 resolves without :0 on the LID')
	assert.equal(await mapping.getPNForLID('100000000011:0@lid'), ALICE, 'LID device 0 resolves without :0 on the PN')
	assert.equal(await mapping.getLIDForPN('212611111111:1@s.whatsapp.net'), '100000000011:1@lid', 'PN device 1 is preserved on the LID')
	assert.equal(await mapping.getPNForLID('100000000011:1@lid'), '212611111111:1@s.whatsapp.net', 'LID device 1 is preserved on the PN')
	mapping.pnToLIDFunc = async () => []
	assert.equal(await mapping.getLIDForPN('212699999999@s.whatsapp.net'), null, 'unknown PN has no fabricated LID')
	assert.equal(await mapping.getPNForLID('100000000099@lid'), null, 'unknown LID has no fabricated PN')
	await server.close()
	ok('device zero normalization, nonzero device preservation, and unknown mapping behavior')
}

console.log('ALL PASS lid-pn')
