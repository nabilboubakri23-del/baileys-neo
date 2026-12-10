// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Writes docs/MESSAGES.md from the message type registry (src/Utils/message-types.js).
//
//   node scripts/generate-message-docs.mjs           write the file
//   node scripts/generate-message-docs.mjs --check   exit 1 when the file is out of date
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MESSAGE_ENTRY_POINTS, MESSAGE_MODIFIERS, MESSAGE_TYPES } from '../src/Utils/message-types.js'

const GROUPS = {
	neo: 'Neo handler (checked first)',
	content: 'Core content',
	reply: 'Reply',
	media: 'Media'
}

const cell = (text) => String(text).replace(/\|/g, '\\|')
const code = (text) => text.split(/\s*\|\s*|,\s*/).map((part) => `\`${part}\``).join(', ')

export const renderMessageDocs = () => {
	const lines = [
		'# Messages',
		'',
		'Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.',
		'',
		'Generated from `src/Utils/message-types.js` by `node scripts/generate-message-docs.mjs`; do not edit by hand.',
		'',
		'## How a message is sent',
		'',
		'Two relay steps, with the same label nodes, own-message event (`emitOwnEvents`) and `WAMessage` result: core content keeps its relay inside `sendMessage`, which adds the edit, delete, pin, poll and event stanza attributes; everything else ends in `sendPreparedMessage`.',
		'',
		'| Entry point | Builds with | Relays through |',
		'| --- | --- | --- |',
		'| `sendMessage` core content | `generateWAMessageContent` | its own relay (stanza attributes) → `relayMessage` |',
		'| `sendMessage` Neo content | the Neo handler | `sendPreparedMessage` → `relayMessage` |',
		'| `Rich.*` content | the spec builder (validated types) | `sendMessage` |',
		'| `sendAdvancedMessage` (deprecated) | the same spec builder | `sendMessage` |',
		'| AI rich helpers (`sendTable`, `sendList`, ...) | `generate*Content` | `sendPreparedMessage` → `relayMessage` |',
		'| `Button`, `ButtonV2`, `Carousel`, `AIRich` (deprecated) | the builder | `sendPreparedMessage` → `relayMessage` |',
		'| status (`sendMessage([jids])`, `sendStatusMentions`) | `generateWAMessage` | `sendPreparedMessage` → `relayMessage` |',
		'',
		'## Message types',
		'',
		'`sendMessage` checks these in order and sends the first one the content names. Content that names two types logs a warning (Neo handlers read the other fields themselves, so they do not).',
		'',
		'| # | Type | Content key | Kind | Rich | Becomes | Also reached by |',
		'| --- | --- | --- | --- | --- | --- | --- |'
	]
	MESSAGE_TYPES.forEach((entry, index) => {
		lines.push(`| ${index + 1} | ${entry.type} | ${code(entry.key)} | ${GROUPS[entry.group]} | ${entry.rich ? code(entry.rich) : ''} | ${cell(entry.builds)} | ${entry.also.length ? cell(entry.also.join('; ')) : ''} |`)
	})
	lines.push('', '## Modifiers', '', 'Fields that change how any type is sent.', '', '| Modifier | Content key | Effect |', '| --- | --- | --- |')
	for (const entry of MESSAGE_MODIFIERS) lines.push(`| ${entry.type} | ${code(entry.key)} | ${cell(entry.builds)} |`)
	lines.push('', '## Other entry points', '', '| Entry point | Call | Sends |', '| --- | --- | --- |')
	for (const entry of MESSAGE_ENTRY_POINTS) lines.push(`| ${entry.type} | ${cell(entry.key)} | ${cell(entry.builds)} |`)
	lines.push(
		'',
		'## Return values',
		'',
		'Every entry point resolves to the sent `WAMessage`, with two exceptions kept for compatibility until v4: a group status (`groupStatusMessage`) and `AIRich.send` resolve to the message id. The AI rich helpers also keep `messageId` on the `WAMessage` they return (deprecated; use `key.id`).',
		'',
		'## Verification',
		'',
		'`test/message-pipeline.test.mjs` sends every entry point through the real Signal pipeline to a peer and compares what the peer decrypts, the stanza and the return value with `test/protocol/send-paths.json`.',
		''
	)
	return lines.join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const file = new URL('../docs/MESSAGES.md', import.meta.url)
	const rendered = renderMessageDocs()
	if (process.argv.includes('--check')) {
		const current = readFileSync(file, 'utf8')
		if (current !== rendered) {
			process.stdout.write('docs/MESSAGES.md is out of date: run node scripts/generate-message-docs.mjs\n')
			process.exitCode = 1
		}
	} else {
		writeFileSync(file, rendered)
		process.stdout.write('docs/MESSAGES.md written\n')
	}
}
