// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 10: the Plugins category. `test/plugins.test.mjs` covers the lifecycle, isolation,
// dependencies and a real socket; this suite pins what docs/api/plugins.md promises about errors
// and the permission table.
import assert from 'node:assert/strict'
import { PLUGIN_PERMISSIONS, createPluginHost, definePlugin, getRegisteredPlugins, registerPlugin, unregisterPlugin } from '../src/index.js'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode
const throwsWith = (fn, statusCode, pattern) =>
	assert.throws(fn, (error) => {
		assert.equal(statusOf(error), statusCode, `status ${statusCode}: ${error?.message}`)
		if (pattern) assert.match(error.message, pattern)
		return true
	})
const initialize = () => {}

// 1 definePlugin: a frozen, normalised definition, or 400
{
	const plugin = definePlugin({ name: '@neo/demo', initialize, dependencies: ['neo-db', 'neo-db'] })
	assert.ok(Object.isFrozen(plugin))
	assert.deepEqual([plugin.dependencies, plugin.permissions, plugin.timeoutMs], [['neo-db'], [], 10_000], 'dependencies de-duplicated, defaults filled')
	throwsWith(() => definePlugin(null), 400, /must be an object/)
	throwsWith(() => definePlugin({ name: 'Bad Name', initialize }), 400, /lower-case/)
	throwsWith(() => definePlugin({ name: 'x', initialize, onStart() {} }), 400, /unknown field "onStart"/)
	throwsWith(() => definePlugin({ name: 'x' }), 400, /"initialize" must be a function/)
	throwsWith(() => definePlugin({ name: 'x', initialize, dependencies: ['x'] }), 400, /cannot depend on itself/)
	throwsWith(() => definePlugin({ name: 'x', initialize, permissions: ['root'] }), 400, /"permissions" must be an array of credentials, transport/)
	throwsWith(() => definePlugin({ name: 'x', initialize, timeoutMs: 0 }), 400, /timeoutMs/)
	ok('definePlugin: frozen definition, defaults, 400 for each invalid field')
}

// 2 the global registry
{
	const release = registerPlugin({ name: 'neo-registry-test', initialize })
	assert.ok(getRegisteredPlugins().includes('neo-registry-test'))
	throwsWith(() => registerPlugin({ name: 'neo-registry-test', initialize }), 409, /already registered/)
	registerPlugin({ name: 'neo-registry-test', initialize, version: '2.0.0' }, { replace: true })
	assert.equal(release(), false, 'the release function only removes the definition it registered')
	assert.equal(unregisterPlugin('neo-registry-test'), true)
	assert.equal(unregisterPlugin('neo-registry-test'), false)
	assert.ok(!getRegisteredPlugins().includes('neo-registry-test'))
	ok('registerPlugin, unregisterPlugin, getRegisteredPlugins: 409 for a duplicate, replace, release')
}

// 3 permissions and the host
{
	assert.deepEqual(Object.keys(PLUGIN_PERMISSIONS), ['credentials', 'transport'])
	assert.ok(PLUGIN_PERMISSIONS.credentials.includes('authState') && PLUGIN_PERMISSIONS.transport.includes('sendNode'))
	assert.ok(Object.isFrozen(PLUGIN_PERMISSIONS) && Object.isFrozen(PLUGIN_PERMISSIONS.transport))
	throwsWith(() => createPluginHost({}), 400, /needs a socket with an event emitter/)
	ok('PLUGIN_PERMISSIONS and createPluginHost: frozen table, 400 without a socket; sock.plugins is covered in plugins.test.mjs')
}

console.log('ALL PASS plugins-api')
