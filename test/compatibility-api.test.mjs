// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Phase 2, step 13: the Compatibility category. Every API in docs/api/compatibility.md is
// exercised here: account restriction and new-chat limits against the mock WhatsApp server,
// server props, and how the browser tuple decides the linked device's platform.
import assert from 'node:assert/strict'
import {
	Browsers,
	CompanionWebClientType,
	QueryIds,
	ReachoutTimelockEnforcementType,
	getCompanionPlatformId,
	getCompanionWebClientType,
	getPlatformId,
	isWABusinessPlatform
} from '../src/index.js'
import { createMockServer } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const statusOf = (error) => error?.output?.statusCode

const mexServer = (data) =>
	createMockServer({
		respond: (node) => {
			if (node.attrs.xmlns !== 'w:mex') return undefined
			const id = node.content[0].attrs.query_id
			return { tag: 'result', attrs: {}, content: Buffer.from(JSON.stringify(data(id))) }
		}
	})

// 1 fetchAccountReachoutTimelock and fetchNewChatMessageCap
{
	const server = mexServer((id) =>
		id === QueryIds.REACHOUT_TIMELOCK
			? { data: { xwa2_fetch_account_reachout_timelock: { is_active: true, time_enforcement_ends: '1800000000', enforcement_type: 'BIZ_COMMERCE_VIOLATION_DRUGS' } } }
			: { data: { xwa2_message_capping_info: { quota: 100, used: 12 } } }
	)
	const { sock } = server
	const updates = []
	sock.ev.on('connection.update', ({ reachoutTimeLock }) => reachoutTimeLock && updates.push(reachoutTimeLock))
	const lock = await sock.fetchAccountReachoutTimelock()
	assert.deepEqual(lock, { isActive: true, timeEnforcementEnds: new Date(1_800_000_000_000), enforcementType: ReachoutTimelockEnforcementType.BIZ_COMMERCE_VIOLATION_DRUGS })
	await server.flush()
	assert.deepEqual(updates.at(-1), lock, 'also emitted as connection.update')
	assert.deepEqual(await sock.fetchNewChatMessageCap(), { quota: 100, used: 12 })
	await server.close()

	const free = mexServer(() => ({ data: { xwa2_fetch_account_reachout_timelock: { is_active: false, time_enforcement_ends: '0' } } }))
	assert.deepEqual(await free.sock.fetchAccountReachoutTimelock(), { isActive: false, timeEnforcementEnds: undefined, enforcementType: ReachoutTimelockEnforcementType.DEFAULT })
	await free.close()
	const failing = mexServer(() => ({ errors: [{ message: 'not allowed', extensions: { error_code: 403 } }] }))
	await assert.rejects(failing.sock.fetchNewChatMessageCap(), (error) => statusOf(error) === 403)
	await failing.close()
	ok('fetchAccountReachoutTimelock (active, inactive, event) and fetchNewChatMessageCap (result, 403)')
}

// 2 serverProps
{
	const server = createMockServer()
	assert.deepEqual(server.sock.serverProps, { privacyTokenOn1to1: true, profilePicPrivacyToken: true, lidTrustedTokenIssueToLid: false }, 'WA Web defaults until the server sends its props')
	await server.close()
	ok('serverProps: defaults')
}

// 3 platforms and companion types
{
	assert.equal(getPlatformId('Chrome'), '1')
	assert.equal(getPlatformId('firefox'), '2')
	assert.equal(getPlatformId('Desktop'), '7')
	assert.equal(getPlatformId('Unknown Browser'), '1', 'unknown names read as Chrome')
	assert.equal(getPlatformId(undefined), '1', 'a missing name does not throw')

	assert.equal(getCompanionWebClientType(Browsers.ubuntu('Chrome')), CompanionWebClientType.CHROME)
	assert.equal(getCompanionWebClientType(['Windows', 'Desktop', '10']), CompanionWebClientType.UWP)
	assert.equal(getCompanionWebClientType(['Mac OS', 'Desktop', '14']), CompanionWebClientType.ELECTRON)
	assert.equal(getCompanionWebClientType(['Ubuntu', 'MyBot', '1']), CompanionWebClientType.OTHER_WEB_CLIENT)
	assert.equal(getCompanionWebClientType(undefined), CompanionWebClientType.OTHER_WEB_CLIENT)
	assert.equal(getCompanionPlatformId(Browsers.macOS('Safari')), String(CompanionWebClientType.SAFARI))
	assert.equal(CompanionWebClientType[9], 'OTHER_WEB_CLIENT')

	assert.equal(isWABusinessPlatform('smba'), true)
	assert.equal(isWABusinessPlatform('smbi'), true)
	assert.equal(isWABusinessPlatform('android'), false)
	ok('getPlatformId, getCompanionWebClientType, getCompanionPlatformId, CompanionWebClientType, isWABusinessPlatform')
}

console.log('ALL PASS compatibility-api')
