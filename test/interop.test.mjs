// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Interop: the socket methods that read and change WhatsApp's third-party messaging bridges
// (integrators such as BirdyChat and Haiket), resolve external users, set reachability and
// report spam or trust. Exercised against the mock server, with the stanza each method sends.
import assert from 'node:assert/strict'
import { createMockServer } from './helpers/mock-server.mjs'
import {
	INTEGRATOR_BIRDYCHAT,
	INTEGRATOR_HAIKET,
	INTEROP_BATCH_MAX,
	KNOWN_INTEGRATORS,
	resolveIntegratorId
} from '../src/Socket/interop.js'

const ok = (label) => console.log(`ok ${label}`)
const EXTERNAL = 'birdy-user-1'

const integratorNode = (id, attrs = {}, features) => ({
	tag: 'integrator',
	attrs: { id: String(id), name: `bridge-${id}`, status: 'active', ...attrs },
	content: features ? [{ tag: 'features', attrs: features }] : undefined
})

/** Answers every w:interop, tos, spam and privacy iq the way the server does. */
const interopServer = ({ integrators, users, settings, optedIn = 'false' } = {}) => {
	const requests = []
	const server = createMockServer({
		respond: (node) => {
			if (node.tag !== 'iq') return undefined
			requests.push(node)
			const child = node.content?.[0]
			if (node.attrs.xmlns === 'tos') {
				return { tag: 'iq', attrs: { type: 'result', id: node.attrs.id } }
			}
			if (node.attrs.xmlns === 'spam' || node.attrs.xmlns === 'privacy') {
				return { tag: 'iq', attrs: { type: 'result', id: node.attrs.id } }
			}
			if (node.attrs.xmlns !== 'w:interop') return undefined
			switch (child.tag) {
				case 'integrator':
					return {
						tag: 'integrator_list',
						attrs: { opted_in: optedIn },
						content: integrators ?? [integratorNode(INTEGRATOR_BIRDYCHAT), integratorNode(INTEGRATOR_HAIKET, { status: 'onboarding' }, { group_messaging: 'true' })]
					}
				case 'opt_in_integrators':
				case 'opt_out_integrators':
					return { tag: 'iq', attrs: { type: 'result', id: node.attrs.id } }
				case 'users':
					return {
						tag: 'users',
						content:
							users ?? [
								{ tag: 'user', attrs: { jid: '999@interop', external_id: EXTERNAL, normalized_external_id: 'n-1', integrator_id: String(INTEGRATOR_BIRDYCHAT) } },
								{ tag: 'user', attrs: { external_id: 'missing-1', integrator_id: String(INTEGRATOR_HAIKET) }, content: [{ tag: 'error', attrs: { code: '404', text: 'not found' } }] }
							]
					}
				case 'reachability_settings':
					if (node.attrs.type === 'get') {
						return settings ?? {
							tag: 'reachability_settings',
							attrs: { enabled: 'true' },
							content: [{ tag: 'user', attrs: { external_id: EXTERNAL, integrator_id: '12', jid: '999@interop' } }]
						}
					}
					return { tag: 'iq', attrs: { type: 'result', id: node.attrs.id } }
				default:
					return { tag: 'iq', attrs: { type: 'result', id: node.attrs.id } }
			}
		}
	})
	return { ...server, requests, last: () => requests.at(-1) }
}

// 1 the constants, the registry and the id resolver
{
	assert.equal(INTEGRATOR_BIRDYCHAT, 12)
	assert.equal(INTEGRATOR_HAIKET, 13)
	assert.equal(INTEROP_BATCH_MAX, 256)
	assert.deepEqual(Object.keys(KNOWN_INTEGRATORS), ['12', '13'])
	assert.equal(KNOWN_INTEGRATORS[INTEGRATOR_BIRDYCHAT].key, 'birdychat')
	assert.equal(resolveIntegratorId(12), 12)
	assert.equal(resolveIntegratorId('birdychat'), 12)
	assert.equal(resolveIntegratorId('BirdyChat'), 12)
	assert.equal(resolveIntegratorId('haiket'), 13)
	assert.equal(resolveIntegratorId('13'), 13)
	assert.equal(resolveIntegratorId('nope'), undefined)
	assert.equal(resolveIntegratorId(null), undefined)
	ok('constants, KNOWN_INTEGRATORS and resolveIntegratorId')
}

// 2 fetchIntegrators: the request and the mapped list
{
	const server = interopServer()
	const list = await server.sock.fetchIntegrators()
	assert.equal(server.last().attrs.xmlns, 'w:interop')
	assert.equal(server.last().attrs.type, 'get')
	assert.equal(server.last().content[0].tag, 'integrator')
	assert.equal(server.last().content[0].attrs.fetch, 'all')
	assert.equal(list.length, 2)
	assert.deepEqual(list[0], {
		id: INTEGRATOR_BIRDYCHAT,
		name: 'bridge-12',
		key: 'birdychat',
		status: 'active',
		icon: undefined,
		identifierType: undefined,
		optedIn: false,
		features: { groupMessaging: false }
	})
	assert.equal(list[1].status, 'onboarding')
	assert.equal(list[1].features.groupMessaging, true)
	await server.close()

	const optedIn = interopServer({ optedIn: 'true' })
	const all = await optedIn.sock.fetchIntegrators()
	assert.deepEqual(all.map((i) => i.optedIn), [true, true], 'a global opt-in covers every integrator')
	await optedIn.close()

	const empty = interopServer({ integrators: [] })
	assert.deepEqual(await empty.sock.fetchIntegrators(), [])
	await empty.close()
	ok('fetchIntegrators: request, mapping, global opt-in, empty list')
}

// 3 TOS acceptance, opt-in and opt-out
{
	const server = interopServer()
	await server.sock.acceptInteropTOS()
	const tos = server.requests.filter((node) => node.attrs.xmlns === 'tos')
	assert.equal(tos.length, 2)
	assert.deepEqual(tos.map((node) => node.content[0].attrs), [
		{ id: '20240306', result: '105' },
		{ id: '20240306', result: '160' }
	])

	await server.sock.optInIntegrators()
	let stanza = server.last().content[0]
	assert.equal(stanza.tag, 'opt_in_integrators')
	assert.deepEqual(stanza.content[0].content.map((n) => n.attrs.id), ['12', '13'], 'both known integrators by default')

	await server.sock.optInIntegrators([INTEGRATOR_HAIKET])
	stanza = server.last().content[0]
	assert.deepEqual(stanza.content[0].content.map((n) => n.attrs.id), ['13'])

	await server.sock.optOutIntegrators([INTEGRATOR_BIRDYCHAT])
	assert.equal(server.last().content[0].tag, 'opt_out_integrators')

	await assert.rejects(() => server.sock.optInIntegrators([]), (error) => error.statusCode === 400 && error.operation === 'optInIntegrators')
	await assert.rejects(() => server.sock.optOutIntegrators(['12']), (error) => error.statusCode === 400 && error.field === 'integratorIds')
	await server.close()
	ok('acceptInteropTOS, optInIntegrators, optOutIntegrators and their validation')
}

// 4 resolving external users
{
	const server = interopServer()
	const results = await server.sock.resolveInteropUsers([{ externalId: EXTERNAL, integratorId: INTEGRATOR_BIRDYCHAT }])
	assert.equal(server.last().content[0].tag, 'users')
	assert.deepEqual(server.last().content[0].content[0].attrs, { external_id: EXTERNAL, integrator_id: '12' })
	assert.equal(results[0].jid, '999@interop')
	assert.equal(results[0].normalizedExternalId, 'n-1')
	assert.equal(results[1].error.code, 404)
	assert.equal(results[1].error.text, 'not found')

	const one = await server.sock.resolveInteropUser(EXTERNAL, 'birdychat')
	assert.equal(one.jid, '999@interop')

	await assert.rejects(() => server.sock.resolveInteropUser(EXTERNAL, 'unknown-bridge'), (error) => error.statusCode === 400 && error.field === 'integratorId')
	await assert.rejects(() => server.sock.resolveInteropUsers([]), (error) => error.statusCode === 400 && error.field === 'users')
	await assert.rejects(() => server.sock.resolveInteropUsers([{ externalId: ' ', integratorId: 12 }]), (error) => error.statusCode === 400)

	const many = Array.from({ length: INTEROP_BATCH_MAX + 1 }, (_, index) => ({ externalId: `u${index}`, integratorId: 12 }))
	await assert.rejects(() => server.sock.resolveInteropUsers(many), (error) => error.statusCode === 400 && /exceeds maximum/.test(error.message))
	await server.close()

	const none = interopServer({ users: [] })
	assert.deepEqual(await none.sock.resolveInteropUsers([{ externalId: EXTERNAL, integratorId: 12 }]), [])
	await none.close()
	ok('resolveInteropUsers, resolveInteropUser, batch limit and validation')
}

// 5 reachability settings
{
	const server = interopServer()
	const settings = await server.sock.getReachabilitySettings()
	assert.equal(settings.enabled, true)
	assert.deepEqual(settings.users, [{ externalId: EXTERNAL, integratorId: 12, jid: '999@interop' }])

	await server.sock.setReachabilitySettings([{ externalId: EXTERNAL, integratorId: 12 }], false)
	const stanza = server.last().content[0]
	assert.equal(stanza.tag, 'reachability_settings')
	assert.equal(stanza.attrs.enabled, 'false')
	assert.deepEqual(stanza.content[0].attrs, { external_id: EXTERNAL, integrator_id: '12' })

	await server.sock.setReachabilitySettings([{ externalId: EXTERNAL, integratorId: 12 }], 'true')
	assert.equal(server.last().content[0].attrs.enabled, 'true')
	await assert.rejects(() => server.sock.setReachabilitySettings([]), (error) => error.statusCode === 400)
	await server.close()
	ok('getReachabilitySettings, setReachabilitySettings')
}

// 6 blocking, spam reporting and trust tokens
{
	const server = interopServer()
	await server.sock.blockInteropUser('999@interop')
	let stanza = server.last().content[0]
	assert.equal(stanza.tag, 'blocklist')
	assert.deepEqual(stanza.content[0].attrs, { action: 'block', jid: '999@interop' })

	await server.sock.unblockInteropUser('999@interop')
	stanza = server.last().content[0]
	assert.equal(stanza.content[0].attrs.action, 'unblock')
	await assert.rejects(() => server.sock.blockInteropUser('999'), (error) => error.statusCode === 400 && error.field === 'jid')

	await server.sock.reportInteropSpam('999@interop')
	assert.equal(server.last().attrs.xmlns, 'spam')
	assert.equal(server.last().content[0].tag, 'spam_list')
	assert.equal(server.last().content[0].attrs.spam_flow, 'account_info_block')
	await assert.rejects(() => server.sock.reportInteropSpam('999@interop', ' '), (error) => error.statusCode === 400 && error.field === 'spamFlow')

	await server.sock.trustInteropContact('999@interop')
	assert.equal(server.last().attrs.xmlns, 'privacy')
	const token = server.last().content[0].content[0]
	assert.equal(token.tag, 'token')
	assert.equal(token.attrs.type, 'trusted_contact')
	assert.match(token.attrs.t, /^\d+$/, 'the token carries a unix timestamp')
	await server.close()
	ok('blockInteropUser, unblockInteropUser, reportInteropSpam, trustInteropContact')
}

// 7 one-shot setup and the opted-in filter
{
	const server = interopServer()
	const report = await server.sock.initInterop()
	assert.equal(report.ok, true)
	assert.deepEqual(report.optedIn, [12, 13], 'active and onboarding integrators are opted in')
	assert.deepEqual(report.errors, [])
	const tos = server.requests.filter((node) => node.attrs.xmlns === 'tos')
	assert.equal(tos.length, 2, 'the TOS is accepted once')
	assert.equal(server.requests.filter((node) => node.content?.[0]?.tag === 'opt_in_integrators').length, 1)
	await server.close()

	const chosen = interopServer()
	const only = await chosen.sock.initInterop({ autoAcceptTOS: false, autoOptIn: false, integratorIds: [13] })
	assert.deepEqual(only.optedIn, [])
	assert.equal(chosen.requests.filter((node) => node.attrs.xmlns === 'tos').length, 0)
	assert.equal(chosen.requests.filter((node) => node.content?.[0]?.tag === 'opt_in_integrators').length, 0)
	await chosen.close()

	const optedIn = interopServer({ optedIn: 'true' })
	const list = await optedIn.sock.listOptedInIntegrators()
	assert.deepEqual(list.map((i) => i.id), [12, 13])
	await optedIn.close()

	const broken = createMockServer({
		respond: (node) => {
			if (node.attrs.xmlns !== 'w:interop') return undefined
			return { tag: 'iq', attrs: { type: 'error', id: node.attrs.id }, content: [{ tag: 'error', attrs: { code: '500', text: 'refused' } }] }
		}
	})
	const failed = await broken.sock.initInterop()
	assert.equal(failed.ok, false)
	assert.equal(failed.errors[0].step, 'fetch')
	assert.deepEqual(failed.integrators, [])
	await broken.close()
	ok('initInterop: report, options, and a refused fetch')
}

console.log('ALL PASS interop (integrators, opt-in, users, reachability, privacy, setup)')
