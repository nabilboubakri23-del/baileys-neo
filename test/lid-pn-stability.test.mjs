// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.6: preserve LID/PN addressing across decoded direct and group message envelopes.
import assert from 'node:assert/strict'
import { decodeMessageNode, getDecryptionJid } from '../src/index.js'

const pn = '212611111111@s.whatsapp.net'
const lid = '100000000011@lid'
const ownPn = '212600000001@s.whatsapp.net'
const ownLid = '100000000001@lid'
const group = '120363000000000002@g.us'
const decode = (attrs) => decodeMessageNode({
	tag: 'message',
	attrs: { id: 'LID-PN-STABILITY', t: '1700000000', ...attrs },
	content: []
}, ownPn, ownLid).fullMessage.key

const directLid = decode({ from: lid, addressing_mode: 'lid', participant_pn: pn })
assert.equal(directLid.remoteJid, lid)
assert.equal(directLid.remoteJidAlt, pn)
assert.equal(directLid.addressingMode, 'lid')

const directPn = decode({ from: pn, addressing_mode: 'pn', participant_lid: lid })
assert.equal(directPn.remoteJid, pn)
assert.equal(directPn.remoteJidAlt, lid)
assert.equal(directPn.addressingMode, 'pn')

const groupLid = decode({ from: group, participant: lid, addressing_mode: 'lid', participant_pn: pn })
assert.equal(groupLid.remoteJid, group)
assert.equal(groupLid.participant, lid)
assert.equal(groupLid.participantAlt, pn)
assert.equal(groupLid.addressingMode, 'lid')

const groupPn = decode({ from: group, participant: pn, addressing_mode: 'pn', participant_lid: lid })
assert.equal(groupPn.remoteJid, group)
assert.equal(groupPn.participant, pn)
assert.equal(groupPn.participantAlt, lid)
assert.equal(groupPn.addressingMode, 'pn')

const mapping = { lidMapping: { getLIDForPN: async (jid) => jid === pn ? lid : undefined } }
assert.equal(await getDecryptionJid(pn, mapping), lid, 'a known PN is decrypted under its mapped LID')
assert.equal(await getDecryptionJid(lid, mapping), lid, 'an incoming LID remains the decryption address')

console.log('ALL PASS lid-pn-stability (direct and group, both addressing modes)')
