// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// docs/FEATURES.md lists every export of Utils, Store and Builders and every socket method,
// so no API is added or removed without its inventory entry.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const inventory = readFileSync(join(root, 'docs/FEATURES.md'), 'utf8')
const listed = new Set([...inventory.matchAll(/`([A-Za-z_$][\w$]*)`/g)].map((match) => match[1]))
const ok = (label) => console.log(`ok ${label}`)

// 1 every runtime export of the public modules is listed
const exported = new Set()
for (const module of ['src/Utils/index.js', 'src/Store/index.js', 'src/Builders/index.js', 'src/Rich/index.js', 'src/Rift/index.js']) {
	for (const name of Object.keys(await import(join(root, module)))) if (name !== 'default') exported.add(name)
}
const unlisted = [...exported].filter((name) => !listed.has(name)).sort()
assert.deepEqual(unlisted, [], 'every export is listed in docs/FEATURES.md (public category or Internal exports)')
ok(`${exported.size} module exports listed`)

// 2 every socket method returned by a socket layer is listed
const socketDir = join(root, 'src/Socket')
const methods = new Set(['sendAdvancedMessage', 'messageCompat', 'plugins'])
for (const file of readdirSync(socketDir).filter((name) => name.endsWith('.js'))) {
	const source = readFileSync(join(socketDir, file), 'utf8')
	const start = Math.max(source.lastIndexOf('\n    return {\n'), source.lastIndexOf('\n    const messagesSocket = {\n'))
	if (start < 0) continue
	const block = source.slice(start, source.indexOf('\n    };', start))
	for (const match of block.matchAll(/^ {8}(?:async )?([A-Za-z_$][\w$]*)\s*(?:[,:(]|$)/gm)) methods.add(match[1])
}
assert.ok(methods.has('sendMessage') && methods.has('groupMetadata') && methods.has('requestPairingCode'), 'socket layers parsed')
const unlistedMethods = [...methods].filter((name) => !listed.has(name)).sort()
assert.deepEqual(unlistedMethods, [], 'every socket method is listed in docs/FEATURES.md')
ok(`${methods.size} socket methods listed`)

// 3 nothing in the API tables is stale
const tableNames = [...inventory.matchAll(/^\| `([A-Za-z_$][\w$]*)` \|/gm)].map((match) => match[1])
const known = new Set([...exported, ...methods, 'makeWASocket'])
const stale = tableNames.filter((name) => !known.has(name))
assert.deepEqual(stale, [], 'every listed API still exists')
ok(`${tableNames.length} inventory rows match the code`)

// 4 a category with a reference page documents and tests every one of its APIs
let reviewed = 0
for (const section of inventory.split(/^## /m).slice(1)) {
	const reference = section.match(/^Reference: \[[^\]]+\]\((api\/[\w-]+\.md)\)\. Tests: ((?:`test\/[\w.-]+`(?:, )?)+)\.$/m)
	if (!reference) continue
	reviewed += 1
	const category = section.slice(0, section.indexOf('\n'))
	const page = readFileSync(join(root, 'docs', reference[1]), 'utf8')
	const tests = [...reference[2].matchAll(/`(test\/[\w.-]+)`/g)].map((match) => readFileSync(join(root, match[1]), 'utf8')).join('\n')
	const rows = [...section.matchAll(/^\| `([A-Za-z_$][\w$]*)` \| \w+ \| (\w+) \| (\w+) \| \w+ \| (\w+) \|$/gm)]
	assert.ok(rows.length > 0, `${category}: has API rows`)
	for (const [, name, documented, tested, status] of rows) {
		assert.ok(page.includes(`\`${name}`), `${category}: ${name} is on ${reference[1]}`)
		assert.ok(new RegExp(`\\b${name.replace('$', '\\$')}\\b`).test(tests), `${category}: ${name} is exercised by its tests`)
		assert.deepEqual([documented, tested, status], ['Yes', 'Yes', 'Complete'], `${category}: ${name} is marked complete`)
	}
	ok(`${category}: ${rows.length} APIs documented and tested`)
}
const categories = inventory.split(/^## /m).slice(1).filter((section) => /^\| `[A-Za-z_$][\w$]*` \| \w+ \|/m.test(section) && !section.startsWith('Internal exports'))
assert.equal(reviewed, categories.length, 'every category has a reference page and tests')

console.log('ALL PASS feature-inventory')
