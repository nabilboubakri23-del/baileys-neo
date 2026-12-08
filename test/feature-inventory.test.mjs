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
for (const module of ['src/Utils/index.js', 'src/Store/index.js', 'src/Builders/index.js']) {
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

console.log('ALL PASS feature-inventory')
