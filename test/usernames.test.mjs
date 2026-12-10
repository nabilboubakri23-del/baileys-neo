// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Usernames: the socket methods that check, claim, delete, pin and read WhatsApp @usernames,
// plus the username rules. Exercised against the mock server, with the variables each call sends.
import assert from 'node:assert/strict'
import { createMockServer } from './helpers/mock-server.mjs'
import {
	USERNAME_CHECK_RESULT,
	USERNAME_QUERY_IDS,
	USERNAME_SOURCE,
	normalizeUsername,
	setUsernameQueryIds
} from '../src/Socket/username.js'

const ok = (label) => console.log(`ok ${label}`)
const variablesOf = (node) => JSON.parse(node.content[0].content.toString()).variables

/** Answers every w:mex query with what the test supplies for that query id. */
const usernameServer = (answer) => {
	const requests = []
	const server = createMockServer({
		respond: (node) => {
			if (node.attrs.xmlns !== 'w:mex') return undefined
			requests.push(node)
			const id = node.content[0].attrs.query_id
			const data = answer(id, variablesOf(node))
			if (data === undefined) return { tag: 'result', attrs: {}, content: Buffer.from(JSON.stringify({ data: {} })) }
			return { tag: 'result', attrs: {}, content: Buffer.from(JSON.stringify({ data })) }
		}
	})
	return { ...server, requests, last: () => variablesOf(requests.at(-1)) }
}

const FREE = (id) => {
	switch (id) {
		case USERNAME_QUERY_IDS.CHECK:
			return { xwa2_username_check: { result: USERNAME_CHECK_RESULT.SUCCESS } }
		case USERNAME_QUERY_IDS.CHECK_MULTI:
			return { xwa2_username_check_multi: { results: [{ username: 'neo.one', result: 'SUCCESS' }] } }
		case USERNAME_QUERY_IDS.SET:
			return { xwa2_username_set: { username: 'neo.one' } }
		case USERNAME_QUERY_IDS.GET:
			return { xwa2_username_get: { username: 'neo.one' } }
		case USERNAME_QUERY_IDS.GET_RECOMMENDATIONS:
			return { xwa2_username_get_recommendations: { suggestions: ['neo.two', 'neo.three'] } }
		case USERNAME_QUERY_IDS.PIN_SET:
			return { xwa2_username_pin_set: { ok: true } }
		default:
			return undefined
	}
}

// 1 the rules
{
	assert.equal(normalizeUsername('t', '@Neo.One'), 'neo.one')
	assert.equal(normalizeUsername('t', '  neo_one  '), 'neo_one')
	assert.equal(normalizeUsername('t', 'a.b.c'), 'a.b.c')
	for (const bad of ['.neo', 'neo.', 'ne..o', 'ab', 'a'.repeat(31), 'neo one', 'neo!']) {
		assert.throws(() => normalizeUsername('t', bad), (error) => error.statusCode === 400 && error.field === 'username', bad)
	}
	assert.throws(() => normalizeUsername('t', 42), (error) => error.statusCode === 400)
	assert.throws(() => normalizeUsername('t', '   '), (error) => error.statusCode === 400)
	ok('normalizeUsername: lowercase, @ stripped, the 3-30 char rules')
}

// 2 the constants and the query id override
{
	assert.equal(USERNAME_CHECK_RESULT.SUCCESS, 'SUCCESS')
	assert.deepEqual(Object.values(USERNAME_SOURCE), ['FB', 'IG', 'USER_INPUT', 'SUGGESTION'])
	assert.equal(typeof USERNAME_QUERY_IDS.CHECK, 'string')
	const before = { ...USERNAME_QUERY_IDS }
	const after = setUsernameQueryIds({ CHECK: '111' })
	assert.equal(after.CHECK, '111')
	assert.equal(USERNAME_QUERY_IDS.CHECK, '111', 'the override is applied in place')
	setUsernameQueryIds(before)
	assert.equal(USERNAME_QUERY_IDS.CHECK, before.CHECK)
	assert.throws(() => setUsernameQueryIds(null), (error) => error.statusCode === 400 && error.operation === 'setUsernameQueryIds')
	ok('USERNAME_CHECK_RESULT, USERNAME_SOURCE, setUsernameQueryIds')
}

// 3 checkUsername: free and taken
{
	const server = usernameServer(FREE)
	const free = await server.sock.checkUsername('@Neo.One')
	assert.deepEqual(server.last(), { username: 'neo.one', include_suggestions: true, session_id: free.session_id, source: 'USER_INPUT' })
	assert.equal(free.available, true)
	assert.equal(free.username, 'neo.one')
	assert.deepEqual(free.suggestions, [])
	assert.match(free.session_id, /^[0-9a-f-]{36}$/)
	await server.close()

	const taken = usernameServer((id) =>
		id === USERNAME_QUERY_IDS.CHECK
			? { xwa2_username_check: { result: 'INVALID', suggestions: ['neo.two'], rejection_reasons: ['taken'], suggestions_eligible: false } }
			: undefined
	)
	const result = await taken.sock.checkUsername('neo.one', false, 'session-1')
	assert.equal(result.available, false)
	assert.deepEqual(result.suggestions, ['neo.two'])
	assert.deepEqual(result.rejectionReasons, ['taken'])
	assert.equal(result.suggestionsEligible, false)
	assert.equal(taken.last().session_id, 'session-1')
	assert.equal(taken.last().include_suggestions, false)
	await taken.close()
	ok('checkUsername: free, taken, suggestions, a supplied session id')
}

// 4 checkUsernameMulti
{
	const server = usernameServer(FREE)
	const data = await server.sock.checkUsernameMulti(['Neo.One', '@neo_two'])
	assert.deepEqual(server.last(), { usernames: ['neo.one', 'neo_two'] })
	assert.equal(data.results[0].result, 'SUCCESS')
	await assert.rejects(() => server.sock.checkUsernameMulti([]), (error) => error.statusCode === 400 && error.field === 'usernames')
	await assert.rejects(() => server.sock.checkUsernameMulti(['neo.one', 'ab']), (error) => error.field === 'usernames[1]')
	await server.close()
	ok('checkUsernameMulti: normalization and validation')
}

// 5 setUsername, deleteUsername and getMyUsername
{
	const server = usernameServer(FREE)
	await server.sock.setUsername('@Neo.One', { sessionId: 's-1', pin: '1234' })
	assert.deepEqual(server.last(), { username: 'neo.one', reserved: true, source: 'USER_INPUT', session_id: 's-1', pin: '1234' })

	await server.sock.setUsername('neo.one', { source: 'SUGGESTION', reserved: false })
	const vars = server.last()
	assert.equal(vars.source, 'SUGGESTION')
	assert.equal(vars.reserved, false)
	assert.equal(vars.pin, undefined)
	assert.match(vars.session_id, /^[0-9a-f-]{36}$/, 'a session id is generated when none is given')

	await assert.rejects(() => server.sock.setUsername('neo.one', { source: 'OTHER' }), (error) => error.statusCode === 400 && error.field === 'source')
	await assert.rejects(() => server.sock.setUsername('neo.one', { pin: '12' }), (error) => error.statusCode === 400 && error.field === 'pin')

	assert.equal(await server.sock.getMyUsername(), 'neo.one')
	await server.close()

	const empty = usernameServer(() => ({ xwa2_username_get: {} }))
	assert.equal(await empty.sock.getMyUsername(), null)
	await empty.close()

	const removed = usernameServer((id) => (id === USERNAME_QUERY_IDS.SET ? { xwa2_username_delete: { ok: true } } : undefined))
	const deleted = await removed.sock.deleteUsername()
	assert.deepEqual(removed.last(), { username: null })
	assert.equal(deleted.ok, true)
	await removed.close()
	ok('setUsername, getMyUsername, deleteUsername')
}

// 6 pin and recommendations
{
	const server = usernameServer(FREE)
	await server.sock.setUsernamePin('4321')
	assert.deepEqual(server.last(), { pin: '4321' })
	await server.sock.setUsernamePin(null)
	assert.deepEqual(server.last(), {})
	await assert.rejects(() => server.sock.setUsernamePin('abc'), (error) => error.statusCode === 400 && error.field === 'pin')

	const suggestions = await server.sock.getUsernameRecommendations()
	assert.deepEqual(server.last(), {})
	assert.deepEqual(suggestions.suggestions, ['neo.two', 'neo.three'])
	await server.sock.getUsernameRecommendations('SUGGESTION')
	assert.deepEqual(server.last(), { source: 'SUGGESTION' })
	await assert.rejects(() => server.sock.getUsernameRecommendations('OTHER'), (error) => error.statusCode === 400 && error.field === 'source')
	await server.close()
	ok('setUsernamePin, getUsernameRecommendations')
}

// 7 claimUsername: check then set in one call
{
	const server = usernameServer(FREE)
	const claimed = await server.sock.claimUsername('@Neo.One')
	assert.equal(claimed.claimed, true)
	assert.equal(claimed.check.available, true)
	assert.equal(claimed.setResult.username, 'neo.one')
	const setVars = server.last()
	assert.equal(setVars.session_id, claimed.check.session_id, 'the claim reuses the check session id')
	await server.close()

	const taken = usernameServer((id) =>
		id === USERNAME_QUERY_IDS.CHECK ? { xwa2_username_check: { result: 'INVALID', suggestions: ['neo.two'] } } : undefined
	)
	const refused = await taken.sock.claimUsername('neo.one')
	assert.equal(refused.claimed, false)
	assert.equal(refused.setResult, null)
	assert.equal(taken.requests.filter((node) => node.content[0].attrs.query_id === USERNAME_QUERY_IDS.SET).length, 0, 'a taken username sends no set call')
	await taken.close()
	ok('claimUsername: claimed and taken')
}

console.log('ALL PASS usernames (rules, check, set, delete, pin, recommendations, claim)')
