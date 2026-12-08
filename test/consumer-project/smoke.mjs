// Author: NABIL (NEO). Phase 3.7 standalone consumer contract.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import makeWASocket, { proto as publicProto, useMultiFileAuthState } from 'baileys-neo'
import { proto as waProto } from 'baileys-neo/WAProto'
import * as sourceSubpath from 'baileys-neo/src/index.js'

const require = createRequire(import.meta.url)
const installedPackage = require('baileys-neo/package.json')
assert.equal(installedPackage.name, 'baileys-neo', 'consumer resolves the intended published package')
assert.equal(installedPackage.version, process.env.BAILEYS_NEO_EXPECTED_VERSION, 'installed version matches the tested checkout')
assert.equal(typeof makeWASocket, 'function', 'default socket factory resolves from the package root')
assert.equal(typeof useMultiFileAuthState, 'function', 'auth helper resolves from the package root')
assert.equal(typeof publicProto.WebMessageInfo.encode, 'function', 'protobuf API resolves from the package root')
assert.equal(typeof waProto.WebMessageInfo.decode, 'function', 'WAProto export resolves from its public subpath')
assert.equal(typeof sourceSubpath.makeWASocket, 'function', 'documented src wildcard export resolves')

console.log('Consumer runtime imports passed: package root, package.json, WAProto, and src wildcard')
