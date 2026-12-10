// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Regression: importing the package must not initialize the bundled WASM core.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const corePath = require.resolve('../vendor/baileys-core/dist/index.cjs');
const neo = await import('../src/index.js');

assert.equal(
    require.cache[corePath],
    undefined,
    'public package import leaves the WASM-backed core unloaded'
);

// The first actual primitive operation initializes the core synchronously.
const keyPair = neo.Curve.generateKeyPair();
assert.equal(keyPair.public.length, 32, 'Curve keeps its synchronous API');
assert.ok(require.cache[corePath], 'first crypto use loads the bundled core');

// The LT hash singleton is also deferred and remains functional.
const base = new Uint8Array(128);
const value = new Uint8Array(32).fill(7);
const added = neo.LT_HASH_ANTI_TAMPERING.subtractThenAdd(base, [], [value]);
const repeated = neo.LT_HASH_ANTI_TAMPERING.subtractThenAdd(base, [], [value]);
assert.equal(added.length, 32, 'LT hash returns its 32-byte digest');
assert.deepEqual([...repeated], [...added], 'LT hash operation is deterministic for the same base and mutations');

console.log('ALL PASS lazy-wasm (no WASM initialization on import; synchronous first-use API)');
