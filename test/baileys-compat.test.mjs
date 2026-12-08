// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 3.6: keep the documented Baileys-Neo runtime API compatible with its pinned upstream.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as baileys from '@whiskeysockets/baileys'
import * as neo from '../src/index.js'

const root = new URL('../', import.meta.url)
const neoPackage = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const upstreamPackage = JSON.parse(readFileSync(new URL('node_modules/@whiskeysockets/baileys/package.json', root), 'utf8'))

assert.equal(
	neoPackage.devDependencies['@whiskeysockets/baileys'],
	upstreamPackage.version,
	'upstream compatibility fixture is pinned to an exact Baileys release'
)

const upstreamExports = Object.keys(baileys).sort()
const neoExports = new Set(Object.keys(neo))
const missing = upstreamExports.filter((name) => !neoExports.has(name))
assert.deepEqual(missing, [], `Baileys-Neo must retain the public runtime exports of Baileys ${upstreamPackage.version}`)

const changedKinds = upstreamExports.filter((name) => typeof neo[name] !== typeof baileys[name])
assert.deepEqual(changedKinds, [], 'shared Baileys exports keep their runtime value kinds')

assert.ok(upstreamExports.length >= 250, 'compatibility check covers the broad upstream public surface')
console.log(`ALL PASS baileys-compat (${upstreamExports.length} exports; upstream ${upstreamPackage.version})`)
