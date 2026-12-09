// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Step 2.2: Hosted PN/LID mappings must work in storage, cache, DB and USync paths.
import assert from 'node:assert/strict'
import { LIDMappingStore } from '../src/Signal/lid-mapping.js'
import { jidNormalizedUser } from '../src/WABinary/index.js'
import { isValidMappingJid } from '../src/WABinary/jid-utils.js'

const PN = '212600000000@s.whatsapp.net'
const LID = '123456789@lid'
const HOSTED_PN = '212600000000@hosted'
const HOSTED_LID = '987654321@hosted.lid'
const HOSTED_PN_LID_COLLISION = '212600000001@hosted'
const HOSTED_LID_LID_COLLISION = '123456789@hosted.lid'
const HOSTED_PN_DEVICE = '212600000000:99@hosted'
const HOSTED_LID_DEVICE = '987654321:99@hosted.lid'
const ok = (label) => console.log(`ok ${label}`)

const makeStore = (pnToLIDFunc) => {
	const data = {}
	const reads = []
	const keys = {
		async get(namespace, ids) {
			assert.equal(namespace, 'lid-mapping')
			reads.push([...ids])
			return Object.fromEntries(ids.filter((id) => Object.hasOwn(data, id)).map((id) => [id, data[id]]))
		},
		async set(batch) {
			Object.assign(data, batch['lid-mapping'])
		},
		async transaction(work) {
			return work()
		}
	}
	const logger = { trace() {}, debug() {}, warn() {}, info() {}, error() {} }
	return { store: new LIDMappingStore(keys, logger, pnToLIDFunc), data, reads }
}

// 1 all supported mapping domains pass the single validator; unrelated JID families do not
for (const jid of [PN, LID, HOSTED_PN, HOSTED_LID]) assert.equal(isValidMappingJid(jid), true, jid)
assert.equal(isValidMappingJid('120363000000000002@g.us'), false)
assert.equal(isValidMappingJid('16505361212@c.us'), false)
ok('one mapping validator accepts normal and Hosted PN/LID JIDs only')

// 2 a Hosted PN / LID pair is accepted on store and retrieved in both directions
{
	const { store, data } = makeStore()
	try {
		await store.storeLIDPNMappings([{ pn: HOSTED_PN, lid: HOSTED_LID }])
		assert.deepEqual(data, { '212600000000@hosted': '987654321', '987654321@hosted.lid_reverse': '212600000000' })
		assert.equal(await store.getLIDForPN(HOSTED_PN), HOSTED_LID)
		const pn = await store.getPNForLID(HOSTED_LID)
		assert.equal(jidNormalizedUser(pn), HOSTED_PN)
		store.close()
		assert.equal(jidNormalizedUser(await store.getPNForLID(HOSTED_LID)), HOSTED_PN, 'reverse Hosted lookup reloads from the database')
		store.close()
		assert.equal(await store.getLIDForPN(HOSTED_PN), HOSTED_LID, 'forward Hosted lookup reloads from the database')
	} finally {
		store.close()
	}
}
ok('Hosted PN and Hosted LID can be stored, retrieved, and loaded from the database')

// 3 identical user digits in normal and Hosted domains must not share a cache or database mapping
{
	const { store, data } = makeStore()
	try {
		await store.storeLIDPNMappings([
			{ pn: PN, lid: LID },
			{ pn: HOSTED_PN, lid: HOSTED_LID },
			{ pn: HOSTED_PN_LID_COLLISION, lid: HOSTED_LID_LID_COLLISION }
		])
		assert.equal(jidNormalizedUser(await store.getLIDForPN(PN)), LID)
		assert.equal(jidNormalizedUser(await store.getLIDForPN(HOSTED_PN)), HOSTED_LID)
		assert.equal(jidNormalizedUser(await store.getPNForLID(LID)), PN)
		assert.equal(jidNormalizedUser(await store.getPNForLID(HOSTED_LID)), HOSTED_PN)
		assert.equal(jidNormalizedUser(await store.getPNForLID(HOSTED_LID_LID_COLLISION)), HOSTED_PN_LID_COLLISION)
		assert.equal(data['212600000000'], '123456789')
		assert.equal(data['212600000000@hosted'], '987654321')
		assert.equal(data['123456789@hosted.lid_reverse'], '212600000001')
		store.close()
		assert.equal(jidNormalizedUser(await store.getLIDForPN(HOSTED_PN)), HOSTED_LID, 'Hosted forward lookup reloads its own DB record')
		assert.equal(jidNormalizedUser(await store.getLIDForPN(PN)), LID, 'normal forward lookup reloads its own DB record')
		store.close()
		assert.equal(jidNormalizedUser(await store.getPNForLID(HOSTED_LID)), HOSTED_PN, 'Hosted reverse lookup reloads its own DB record')
		assert.equal(jidNormalizedUser(await store.getPNForLID(HOSTED_LID_LID_COLLISION)), HOSTED_PN_LID_COLLISION, 'Hosted reverse lookup survives a bare LID user collision')
		assert.equal(jidNormalizedUser(await store.getPNForLID(LID)), PN, 'normal reverse lookup reloads its own DB record')
	} finally {
		store.close()
	}
}
ok('normal and Hosted mappings with identical PN user digits remain distinct in cache and database')

// 4 device 99 round-trips exactly through a stored Hosted mapping
{
	const { store } = makeStore()
	try {
		await store.storeLIDPNMappings([{ pn: HOSTED_PN, lid: HOSTED_LID }])
		const lid = await store.getLIDForPN(HOSTED_PN_DEVICE)
		assert.equal(lid, HOSTED_LID_DEVICE)
		assert.equal(await store.getPNForLID(lid), HOSTED_PN_DEVICE)
	} finally {
		store.close()
	}
}
ok('Hosted PN → Hosted LID → Hosted PN preserves device 99 exactly')

// 5 Hosted USync requests keep Hosted addressing even though the lookup uses a normal PN
{
	const lookedUp = []
	const { store } = makeStore(async (jids) => {
		lookedUp.push([...jids])
		return [{ pn: PN, lid: LID }]
	})
	try {
		assert.equal(await store.getLIDForPN(HOSTED_PN_DEVICE), '123456789:99@hosted.lid')
		assert.equal(lookedUp.length, 1)
		assert.deepEqual(lookedUp[0], [PN])
		assert.equal(await store.getPNForLID('123456789:99@hosted.lid'), HOSTED_PN_DEVICE)
	} finally {
		store.close()
	}
}
ok('Hosted USync result preserves the Hosted domain in both lookup directions')

// 6 mismatched domain families and group JIDs are never persisted as an account mapping
{
	const { store, data } = makeStore()
	try {
		await store.storeLIDPNMappings([
			{ pn: HOSTED_PN, lid: LID },
			{ pn: PN, lid: HOSTED_LID },
			{ pn: '120363000000000002@g.us', lid: HOSTED_LID }
		])
		assert.deepEqual(data, {})
	} finally {
		store.close()
	}
}
ok('mismatched Hosted families and group addresses are rejected on store')

// 7 unknown Hosted mappings retain the nullable store contract without throwing or inventing a pair
{
	const { store, data } = makeStore()
	try {
		assert.equal(await store.getLIDForPN(HOSTED_PN), null)
		assert.equal(await store.getPNForLID(HOSTED_LID), null)
		assert.equal(await store.getLIDsForPNs([HOSTED_PN]), null)
		assert.equal(await store.getPNsForLIDs([HOSTED_LID]), null)
		assert.deepEqual(data, {})
	} finally {
		store.close()
	}
}
ok('unknown Hosted mapping returns null and does not create a mapping')

console.log('ALL PASS lid-mapping-hosted')
