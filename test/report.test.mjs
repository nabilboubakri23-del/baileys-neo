// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Reporting suite: the stanzas it builds, the report id it reads back, the events it emits, the
// wrappers it binds onto a socket and the validation every call performs.
import assert from 'node:assert/strict'
import {
	bindReportingSuite,
	buildSpamMessageNode,
	buildSpamReportNode,
	buildTargetReportNode,
	makeReportSocket,
	reportAndBlock,
	reportChannelStatus,
	reportContact,
	reportEvent,
	reportGroup,
	reportNewsletter,
	reportSmart,
	reportSpamMessages,
	reportStatus,
	reportTarget
} from '../src/Socket/report.js'
import { SPAM_FLOWS, SPAM_REPORT_REASONS } from '../src/Types/Report.js'

const ok = (label) => console.log(`ok ${label}`)
const ME = '212600000001:7@s.whatsapp.net'
const PEER = '212611111111@s.whatsapp.net'
const GROUP = '120363000000000001@g.us'
const CHANNEL = '120363000000000002@newsletter'

const message = (id = 'M1') => ({
	key: { remoteJid: PEER, fromMe: false, id, participantAlt: '100000000011@lid' },
	message: { conversation: 'buy now' },
	messageTimestamp: 1700000000
})

/** A query() that answers the way the server does and records the stanzas. */
const fakeDeps = (reportId = 'RID1') => {
	const nodes = []
	return {
		nodes,
		deps: {
			query: async (node) => {
				nodes.push(node)
				return { tag: 'iq', attrs: { type: 'result' }, content: [{ tag: 'report', attrs: { id: reportId } }] }
			},
			meJid: ME
		}
	}
}

// 1 the flow and reason constants
{
	assert.ok(Object.keys(SPAM_FLOWS).length >= 6, 'every spam flow is listed')
	assert.equal(SPAM_REPORT_REASONS.SPAM, 3)
	assert.equal(SPAM_REPORT_REASONS.SCAM_OR_FRAUD, 6)
	ok('SPAM_FLOWS and SPAM_REPORT_REASONS')
}

// 2 the stanza builders
{
	const content = buildSpamMessageNode(message(), ME)
	assert.equal(content.tag, 'message')
	assert.ok(content.attrs)

	const spam = buildSpamReportNode(message(), { groupJid: GROUP, groupSubject: 'Neo', source: 'menu' }, ME)
	assert.equal(spam.tag, 'iq')
	assert.equal(spam.attrs.xmlns, 'spam')
	assert.equal(spam.attrs.type, 'set')
	const list = spam.content.find((node) => node.tag === 'spam_list')
	assert.ok(list, 'the stanza carries a spam_list')
	assert.equal(list.attrs.jid, GROUP)
	assert.equal(list.attrs.subject, 'Neo')
	assert.equal(list.attrs.source, 'menu')
	assert.ok(list.attrs.wi_trace_id, 'every report carries a trace id')

	const target = buildTargetReportNode(PEER, { reason: SPAM_REPORT_REASONS.SCAM_OR_FRAUD }, ME)
	assert.equal(target.tag, 'iq')
	assert.equal(target.attrs.xmlns, 'spam')
	ok('buildSpamMessageNode, buildSpamReportNode, buildTargetReportNode')
}

// 3 reportSpamMessages sends one stanza per message and emits report.sent
{
	const { deps, nodes } = fakeDeps('RID9')
	const events = []
	deps.sock = { ev: { emit: (name, payload) => events.push({ name, payload }) } }
	const results = await reportSpamMessages([message('A'), message('B')], deps)
	assert.equal(nodes.length, 2, 'one stanza per message')
	assert.deepEqual(results.map((entry) => entry.messageId), ['A', 'B'])
	assert.equal(results[0].reportId, 'RID9', 'the report id is read back from the answer')
	assert.deepEqual(events.map((event) => event.name), ['report.sent', 'report.sent'])

	await assert.rejects(() => reportSpamMessages([], deps), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'messages')
	ok('reportSpamMessages: one stanza per message, report id, event, validation')
}

// 4 reportTarget and the jid wrappers pick the right flow
{
	const { deps, nodes } = fakeDeps()
	const out = await reportTarget(GROUP, deps)
	assert.equal(out.reported, true)
	assert.equal(out.jid, GROUP)
	assert.equal(nodes.length, 1)
	assert.equal(out.node.attrs.xmlns, 'spam')

	const flows = [
		[reportContact, PEER, SPAM_FLOWS.CHAT],
		[reportGroup, GROUP, SPAM_FLOWS.GROUP_INFO],
		[reportStatus, 'status@broadcast', SPAM_FLOWS.STATUS_POST],
		[reportNewsletter, CHANNEL, SPAM_FLOWS.NEWSLETTER_INFO],
		[reportChannelStatus, CHANNEL, SPAM_FLOWS.CHANNEL_STATUS],
		[reportEvent, GROUP, SPAM_FLOWS.EVENT_INFO]
	]
	for (const [fn, jid, flow] of flows) {
		const local = fakeDeps()
		await fn(jid, [message()], local.deps)
		const list = local.nodes[0].content.find((node) => node.tag === 'spam_list')
		assert.equal(list.attrs.spam_flow, flow, `${fn.name} uses ${flow}`)
	}
	ok('reportTarget, reportContact, reportGroup, reportStatus, reportNewsletter, reportChannelStatus, reportEvent')
}

// 5 reportAndBlock reports, then blocks, and says so
{
	const { deps } = fakeDeps()
	const blocked = []
	deps.updateBlockStatus = async (jid, action) => blocked.push(`${jid}:${action}`)
	const events = []
	deps.sock = { ev: { emit: (name, payload) => events.push({ name, payload }) } }
	const results = await reportAndBlock(PEER, [message()], deps)
	assert.equal(results.length, 1)
	assert.deepEqual(blocked, [`${PEER}:block`])
	assert.ok(events.some((event) => event.name === 'report.blocked'))

	const withoutBlock = fakeDeps()
	await assert.rejects(() => reportAndBlock(PEER, [message()], withoutBlock.deps), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'reportAndBlock')
	ok('reportAndBlock: report, block, event, missing block support')
}

// 6 reportSmart picks the wrapper from the jid domain
{
	const group = fakeDeps()
	await reportSmart(GROUP, [message()], group.deps)
	assert.equal(group.nodes[0].content.find((node) => node.tag === 'spam_list').attrs.jid, GROUP, 'a group carries the group jid')

	const channel = fakeDeps()
	await reportSmart(CHANNEL, [message()], channel.deps)
	const channelList = channel.nodes[0].content.find((node) => node.tag === 'spam_list')
	assert.equal(channelList.attrs.spam_flow, SPAM_FLOWS.NEWSLETTER_INFO)

	const contact = fakeDeps()
	await reportSmart(PEER, [message()], contact.deps)
	assert.equal(contact.nodes[0].content.find((node) => node.tag === 'spam_list').attrs.spam_flow, SPAM_FLOWS.CHAT)

	await assert.rejects(() => reportSmart('not-a-jid', [message()], fakeDeps().deps), (error) => error.code === 'INVALID_ARGUMENT' && error.field === 'jid')
	ok('reportSmart: group, channel and contact routing')
}

// 7 bindReportingSuite binds the suite onto a socket, and makeReportSocket exposes it as a layer
{
	const { deps } = fakeDeps()
	const bound = bindReportingSuite({ query: deps.query, user: { id: ME } })
	for (const name of ['reportSpam', 'reportTarget', 'reportContact', 'reportGroup', 'reportStatus', 'reportNewsletter', 'reportChannelStatus', 'reportEvent', 'reportAndBlock', 'reportSmart']) {
		assert.equal(typeof bound[name], 'function', `${name} is bound`)
	}
	assert.equal(bound.SPAM_FLOWS, SPAM_FLOWS)
	assert.equal(bound.SPAM_REPORT_REASONS, SPAM_REPORT_REASONS)

	const byJid = await bound.reportSpam(GROUP)
	assert.equal(byJid.reported, true, 'reportSpam(jid) reports the target')
	const byMessages = await bound.reportSpam([message()])
	assert.equal(Array.isArray(byMessages) && byMessages.length, 1, 'reportSpam(messages) reports each message')
	await assert.rejects(() => bound.reportSpam(42), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'reportSpam')
	assert.throws(() => bindReportingSuite({}), (error) => error.code === 'INVALID_ARGUMENT' && error.operation === 'bindReportingSuite')
	assert.equal(typeof makeReportSocket, 'function')
	ok('bindReportingSuite and makeReportSocket')
}

console.log('ALL PASS report')
