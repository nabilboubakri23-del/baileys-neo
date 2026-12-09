// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Step 2.3: primary device JIDs omit :0; positive device suffixes remain exact.
import assert from 'node:assert/strict'
import { getDecryptionJid } from '../src/Utils/decode-wa-message.js'
import { LIDMappingStore } from '../src/Signal/lid-mapping.js'

const families = [
	{ pn: '212600000000@s.whatsapp.net', lid: '123456789@lid', name: 'normal' },
	{ pn: '212600000001@hosted', lid: '987654321@hosted.lid', name: 'Hosted' }
]

const makeStore = () => {
	const data = {}
	const keys = {
		async get(namespace, ids) {
			assert.equal(namespace, 'lid-mapping')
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
	return { store: new LIDMappingStore(keys, logger), data }
}

// 1 undefined and explicit device zero omit the suffix in forward and reverse conversion.
{
	const { store } = makeStore()
	try {
		await store.storeLIDPNMappings(families)
		for (const { pn, lid, name } of families) {
			const pnDeviceZero = pn.replace('@', ':0@')
			const lidDeviceZero = lid.replace('@', ':0@')
			assert.equal(await store.getLIDForPN(pn), lid, `${name} PN without a device maps to a primary LID`)
			assert.equal(await store.getLIDForPN(pnDeviceZero), lid, `${name} PN device 0 maps without :0`)
			assert.equal(await store.getPNForLID(lid), pn, `${name} primary LID maps to a primary PN`)
			assert.equal(await store.getPNForLID(lidDeviceZero), pn, `${name} LID device 0 maps without :0`)
		}
	} finally {
		store.close()
	}
}
console.log('ok normal and Hosted device 0 or undefined omit :0 in both mapping directions')

// 2 positive devices are preserved through exact PN→LID→PN and LID→PN→LID round trips.
{
	const { store } = makeStore()
	try {
		await store.storeLIDPNMappings(families)
		for (const { pn, lid, name } of families) {
			const pnDeviceOne = pn.replace('@', ':1@')
			const lidDeviceOne = lid.replace('@', ':1@')
			assert.equal(await store.getLIDForPN(pnDeviceOne), lidDeviceOne, `${name} forward conversion retains device 1`)
			assert.equal(await store.getPNForLID(lidDeviceOne), pnDeviceOne, `${name} reverse conversion retains device 1`)
			assert.equal(await store.getPNForLID(await store.getLIDForPN(pnDeviceOne)), pnDeviceOne, `${name} exact PN round trip`)
			assert.equal(await store.getLIDForPN(await store.getPNForLID(lidDeviceOne)), lidDeviceOne, `${name} exact LID round trip`)
		}
	} finally {
		store.close()
	}
}
console.log('ok nonzero device 1 survives exact forward and reverse round trips')

// 3 unknown mappings remain null at the raw store API and preserve the input identity at the resolver.
{
	const { store, data } = makeStore()
	const repository = { lidMapping: store }
	const unknownPns = ['212699999999@s.whatsapp.net', '212699999998@hosted']
	const unknownLids = ['999999999@lid', '999999998@hosted.lid']
	try {
		for (const pn of unknownPns) {
			assert.equal(await store.getLIDForPN(pn), null)
			assert.equal(await getDecryptionJid(pn, repository), pn)
		}
		for (const lid of unknownLids) {
			assert.equal(await store.getPNForLID(lid), null)
			assert.equal(await getDecryptionJid(lid, repository), lid)
		}
		assert.equal(await store.getLIDsForPNs(unknownPns), null)
		assert.equal(await store.getPNsForLIDs(unknownLids), null)
		assert.deepEqual(data, {}, 'missing mappings do not create database records')
	} finally {
		store.close()
	}
}
console.log('ok unknown mappings return null and identity resolvers retain the same JID')

console.log('ALL PASS lid-mapping-device-zero')
