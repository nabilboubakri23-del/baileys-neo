// Protocol drift check (NABIL): compares the WhatsApp Web version bundled with Baileys-Neo
// with the one WhatsApp serves now. Writes a Markdown report to GITHUB_STEP_SUMMARY when set.
import { appendFileSync } from 'node:fs'
import { DEFAULT_CONNECTION_CONFIG, fetchLatestWaWebVersion } from '../src/index.js'

const bundled = DEFAULT_CONNECTION_CONFIG.version.join('.')
const latest = await fetchLatestWaWebVersion()
const live = latest.isLatest ? latest.version.join('.') : undefined
const drift = live && live !== bundled

const lines = [
	'## WhatsApp protocol drift',
	'',
	'| Bundled | WhatsApp Web now | Status |',
	'| --- | --- | --- |',
	`| ${bundled} | ${live ?? 'unavailable'} | ${!live ? 'could not fetch' : drift ? 'newer version available' : 'up to date'} |`,
	'',
	drift ? 'A signal to review, not an automatic update: follow COMPATIBILITY.md, "Handling a drift warning".' : ''
]
console.log(lines.join('\n'))
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n')
if (process.env.GITHUB_OUTPUT) {
	appendFileSync(process.env.GITHUB_OUTPUT, `drift=${drift ? 'true' : 'false'}\nbundled=${bundled}\nlive=${live ?? ''}\n`)
}
if (drift) console.log(`::warning title=WhatsApp Web version drift::bundled ${bundled}, WhatsApp serves ${live}`)
if (!live) console.log(`::warning title=Version check failed::${latest.error?.message ?? 'unknown error'}`)
