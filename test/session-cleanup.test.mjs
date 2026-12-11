// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Session cleanup: removes only what WhatsApp can rebuild, never what keeps the account linked.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanSessionFolder, startSessionCleanup, useMultiFileAuthState, Rift } from '../src/index.js'
import { classifySessionFile } from '../src/Utils/session-cleanup.js'

const ok = (label) => console.log(`ok ${label}`)
const DAY = 86_400_000
const now = Date.now()

/** A session folder with files of every kind; `old` files were last written 40 days ago. */
const makeFolder = async () => {
	const dir = await mkdtemp(join(tmpdir(), 'neo-cleanup-'))
	const creds = { me: { id: '212600000000:5@s.whatsapp.net', lid: '99887766:5@lid' }, registered: true }
	const files = {
		'creds.json': [JSON.stringify(creds), true], 'creds.json.bak': ['{}', true],
		'pre-key-1.json': ['{}', true], 'app-state-sync-key-AAA.json': ['{}', true], 'app-state-sync-version-regular.json': ['{}', true],
		'lid-mapping-212611111111.json': ['"1"', true], 'identity-key-x.json': ['{}', true], 'tctoken-212611111111.json': ['{}', true],
		'notes.txt': ['mine', true],
		'session-212600000000.0.json': ['{}', true], 'session-99887766_1.3.json': ['{}', true],
		'session-212611111111.0.json': ['{}', true], 'session-212611111111.0.json.bak': ['{}', true],
		'session-212622222222.0.json': ['{}', false],
		'sender-key-120363@g.us--212611111111--0.json': ['{}', true],
		'sender-key-120364@g.us--212633333333--0.json': ['{}', false],
		'sender-key-memory-120363@g.us.json': ['{}', true],
		'device-list-212611111111.json': ['{}', true],
		'pre-key-2.json.tmp': ['{', true], 'pre-key-3.json.tmp': ['{', false],
		'pre-key-1.json.bak': ['{}', false], 'lid-mapping-orphan.json.bak': ['{}', true]
	}
	for (const [name, [body, old]] of Object.entries(files)) {
		await writeFile(join(dir, name), body)
		if (old) await utimes(join(dir, name), new Date(now - 40 * DAY), new Date(now - 40 * DAY))
	}
	return dir
}

{
	assert.deepEqual(classifySessionFile('sender-key-memory-1@g.us.json').kind, 'sender-key-memory')
	assert.deepEqual(classifySessionFile('sender-key-1@g.us.json').kind, 'sender-key')
	assert.equal(classifySessionFile('creds.json.bak').kind, 'creds')
	assert.equal(classifySessionFile('pre-key-1.json.tmp').suffix, 'tmp')
	ok('file names are classified, longest prefix first')
}

{
	const dir = await makeFolder()
	const report = await cleanSessionFolder(dir, { now })
	const left = new Set(await readdir(dir))
	for (const kept of ['creds.json', 'creds.json.bak', 'pre-key-1.json', 'app-state-sync-key-AAA.json', 'app-state-sync-version-regular.json',
		'lid-mapping-212611111111.json', 'identity-key-x.json', 'tctoken-212611111111.json', 'notes.txt',
		'session-212600000000.0.json', 'session-99887766_1.3.json', 'session-212622222222.0.json',
		'sender-key-120364@g.us--212633333333--0.json', 'pre-key-3.json.tmp', 'lid-mapping-orphan.json.bak']) {
		assert.ok(left.has(kept), `${kept} is kept`)
	}
	for (const removed of ['session-212611111111.0.json', 'session-212611111111.0.json.bak', 'sender-key-120363@g.us--212611111111--0.json',
		'sender-key-memory-120363@g.us.json', 'device-list-212611111111.json', 'pre-key-2.json.tmp', 'pre-key-1.json.bak']) {
		assert.ok(!left.has(removed), `${removed} is removed`)
	}
	assert.equal(report.removed, 7)
	assert.deepEqual(report.byKind, { session: 1, bak: 2, 'sender-key': 1, 'sender-key-memory': 1, 'device-list': 1, tmp: 1 })
	ok('removes stale sessions, sender keys, caches, old .tmp and .bak; keeps every essential file')
}

{
	const dir = await makeFolder()
	const before = (await readdir(dir)).length
	const report = await cleanSessionFolder(dir, { now, dryRun: true })
	assert.equal(report.removed, 7)
	assert.equal((await readdir(dir)).length, before)
	ok('dryRun reports without removing')
}

{
	const dir = await makeFolder()
	await writeFile(join(dir, 'creds.json'), 'encrypted-blob')
	const report = await cleanSessionFolder(dir, { now })
	assert.deepEqual(report.byKind, { bak: 2, tmp: 1 })
	ok('unreadable creds: only leftovers are removed, no session or sender key')
}

{
	const dir = await mkdtemp(join(tmpdir(), 'neo-cleanup-'))
	await writeFile(join(dir, 'session-1.0.json'), '{}')
	await utimes(join(dir, 'session-1.0.json'), new Date(now - 40 * DAY), new Date(now - 40 * DAY))
	assert.equal((await cleanSessionFolder(dir, { now })).removed, 0)
	assert.equal((await cleanSessionFolder(join(dir, 'missing'))).removed, 0)
	ok('a folder without creds.json, or no folder, is left alone')
}

{
	const dir = await mkdtemp(join(tmpdir(), 'neo-cleanup-'))
	const { state, saveCreds } = await useMultiFileAuthState(dir)
	await saveCreds()
	await state.keys.set({ session: { '212611111111.0': Buffer.from('a') } })
	await state.keys.set({ session: { '212611111111.0': Buffer.from('b') } })
	const file = join(dir, 'session-212611111111.0.json')
	await utimes(file, new Date(now - 40 * DAY), new Date(now - 40 * DAY))
	await cleanSessionFolder(dir, { now })
	const read = await state.keys.get('session', ['212611111111.0'])
	assert.equal(read['212611111111.0'], undefined)
	ok('a removed key is not read back from its backup by useMultiFileAuthState')
}

{
	const dir = await makeFolder()
	const reports = []
	const cleanup = startSessionCleanup(dir, { intervalMs: 60_000, onCleanup: (report) => reports.push(report) })
	await new Promise((resolve) => setTimeout(resolve, 50))
	const again = await cleanup.run()
	await cleanup.stop()
	assert.equal(reports[0].removed, 7)
	assert.equal(again.removed, 0)
	assert.equal(cleanup.lastReport, again)
	ok('startSessionCleanup runs on start, on demand, and stops')
}

{
	const bad = (options) => assert.throws(() => startSessionCleanup('/tmp/x', options), (err) => Rift.isRift(err, 'INVALID_ARGUMENT'))
	bad({ intervalMs: 10 })
	bad({ staleAfterMs: 1000 })
	bad({ dryRun: 'yes' })
	bad({ onCleanup: 1 })
	assert.throws(() => startSessionCleanup(''), (err) => err.field === 'folder')
	ok('options are checked')
}

console.log('ALL PASS session-cleanup')
