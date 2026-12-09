// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Rift, the library's error system: one catalog of codes, retry advice that matches the
// reconnect policy, the account and session it happened to, plain JSON, colored terminal output,
// and Rift.from for anything thrown from outside.
import assert from 'node:assert/strict'
import { inspect } from 'node:util'
import { DisconnectReason, jidNormalizedUser, Rift, RIFT_CATEGORY_COLORS, RIFT_CODES } from '../src/index.js'
import { formatRift } from '../src/Rift/format.js'
import { defaultReconnectPolicy } from '../src/Utils/reconnect.js'
import { createMockServer, ME } from './helpers/mock-server.mjs'

const ok = (label) => console.log(`ok ${label}`)
const ANSI = /\u001b\[[\d;]*m/g
/** An error shaped like @hapi/boom's, as a plugin or older code might throw. */
const boomLike = (message, statusCode, data) => Object.assign(new Error(message), { isBoom: true, output: { statusCode, payload: {}, headers: {} }, data })

// 1 the catalog: every code is upper snake case with a status, a category, a message and a hint
{
	for (const [code, entry] of Object.entries(RIFT_CODES)) {
		assert.match(code, /^[A-Z][A-Z0-9_]+$/, code)
		assert.ok(Number.isInteger(entry.statusCode) && entry.statusCode >= 400, `${code} status`)
		assert.ok(Object.hasOwn(RIFT_CATEGORY_COLORS, entry.category), `${code} category has a color`)
		assert.equal(typeof entry.retryable, 'boolean', `${code} retryable`)
		assert.ok(entry.message && entry.hint, `${code} message and hint`)
		assert.ok(Object.isFrozen(entry), `${code} frozen`)
		if (entry.parent) assert.ok(Object.hasOwn(RIFT_CODES, entry.parent) && RIFT_CODES[entry.parent].statusCode, `${code} parent ${entry.parent} is a code`)
		if (entry.handledBy) assert.equal(entry.handledBy, 'library', `${code} handledBy`)
	}
	assert.ok(Object.isFrozen(RIFT_CODES) && Object.isFrozen(RIFT_CATEGORY_COLORS))
	assert.equal(Rift.CODES, RIFT_CODES)
	ok(`catalog: ${Object.keys(RIFT_CODES).length} codes, each with status, category, retry flag and hint`)
}

// 2 construction: code first, then an optional message and options
{
	const byCode = new Rift('LOGGED_OUT', { jid: ME, sessionId: 'bot-1' })
	assert.equal(byCode.code, 'LOGGED_OUT')
	assert.equal(byCode.message, 'Logged out of WhatsApp')
	assert.equal(byCode.statusCode, 401)
	assert.equal(byCode.retryable, false)
	assert.equal(byCode.disconnectReason, 'loggedOut')
	assert.equal(byCode.category, 'auth')
	assert.equal(byCode.jid, ME)
	assert.equal(byCode.sessionId, 'bot-1')
	assert.equal(byCode.isOperational, true)
	assert.equal(byCode.name, 'Rift')
	assert.ok(byCode instanceof Error && Rift.isRift(byCode))

	const withMessage = new Rift('INVALID_ARGUMENT', 'poll: "values" must be an array', { data: { field: 'values' } })
	assert.equal(withMessage.message, 'poll: "values" must be an array')
	assert.equal(withMessage.statusCode, 400)
	assert.equal(withMessage.category, 'validation')
	assert.deepEqual(withMessage.data, { field: 'values' })

	const tuned = new Rift('SESSION_CLOSED', 'closed by the phone', { retryable: true, retryAfter: 5000, statusCode: 499 })
	assert.deepEqual([tuned.retryable, tuned.retryAfter, tuned.statusCode], [true, 5000, 499])
	assert.equal(new Rift('RESTART_REQUIRED').retryAfter, 0)
	const own = new Rift('MY_APP_LIMIT', 'daily quota reached', { statusCode: 429, retryable: true })
	assert.deepEqual([own.code, own.statusCode, own.category, own.retryable], ['MY_APP_LIMIT', 429, 'operation', true])
	assert.equal(new Rift('plain words').code, 'UNKNOWN', 'not a code: kept as the message')
	assert.equal(new Rift('plain words').message, 'plain words')
	assert.equal(new Rift().code, 'UNKNOWN')
	assert.equal(new Rift('INTERNAL').isOperational, false)
	assert.equal(new Rift('INVALID_ARGUMENT', { statusCode: 12 }).statusCode, 400, 'an invalid status is ignored')
	ok('construction: code, message and options; catalog defaults; own codes; overrides')
}

// 3 no Boom left: a Rift is its own error
{
	const error = new Rift('CONNECTION_CLOSED')
	for (const field of ['isBoom', 'output', 'reformat', 'typeof', 'isServer']) assert.equal(error[field], undefined, field)
	assert.deepEqual(Object.keys(error), ['code', 'statusCode', 'category', 'retryable', 'retryAfter', 'handledBy', 'hint', 'operation', 'field', 'jid', 'sessionId', 'disconnectReason', 'data', 'isOperational', 'timestamp'])
	ok('no Boom: no isBoom, output, reformat, typeof or isServer')
}

// 4 plain output: toString, toJSON and is()
{
	const cause = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
	const error = new Rift('CONNECTION_LOST', { jid: ME, sessionId: 'bot-2', cause, data: { attempt: 3 } })
	assert.equal(String(error), `Rift [CONNECTION_LOST 408] Connection lost (jid=${ME}, session=bot-2, reason=connectionLost, retryable=true)`)
	const json = JSON.parse(JSON.stringify(error))
	assert.equal(json.code, 'CONNECTION_LOST')
	assert.equal(json.retryable, true)
	assert.equal(json.sessionId, 'bot-2')
	assert.deepEqual(json.data, { attempt: 3 })
	assert.deepEqual(json.cause, { name: 'Error', message: 'socket hang up', code: 'ECONNRESET' })
	assert.equal(json.stack, undefined, 'no stack unless asked')
	assert.ok(error.toJSON({ stack: true }).stack.startsWith('Rift: Connection lost'))
	assert.equal(new Rift('INTERNAL', { cause: new Rift('TIMED_OUT') }).toJSON().cause.code, 'TIMED_OUT', 'a Rift cause keeps its fields')
	assert.ok(error.is('LOGGED_OUT', 'CONNECTION_LOST') && !error.is('LOGGED_OUT'))
	ok('plain output: one-line toString, JSON with the cause summarized, is() over codes')
}

// 5 terminal output: a colored block, the same text without colors
{
	const error = new Rift('LOGGED_OUT', 'Stream Errored (conflict)', { jid: ME, sessionId: 'bot-1', data: { tag: 'conflict', buffer: Buffer.alloc(4) } })
	const plain = error.format({ colors: false })
	assert.deepEqual(plain.split('\n'), [
		'✖ Rift LOGGED_OUT · 401 · auth',
		'  Stream Errored (conflict)',
		`  jid      ${ME}`,
		'  session  bot-1',
		'  reason   loggedOut',
		'  retry    no · delete the auth state and pair again',
		'  data     {"tag":"conflict","buffer":"[binary 4 bytes]"}'
	])
	const colored = error.format({ colors: true })
	assert.notEqual(colored, plain)
	assert.equal(colored.replace(ANSI, ''), plain, 'colors only add escape codes')
	assert.ok(colored.includes('\u001b[1;31mLOGGED_OUT'), 'auth codes are red')
	assert.ok(colored.includes('\u001b[1;31mno'), 'no retry in red')
	assert.ok(new Rift('TIMED_OUT').format({ colors: true }).includes('\u001b[1;32myes'), 'retry in green')
	assert.ok(new Rift('RESTART_REQUIRED').format({ colors: false }).includes('yes, now') && new Rift('RATE_LIMITED').format({ colors: false }).includes('yes, after 60000 ms'))
	assert.ok(error.format({ colors: false, stack: true }).split('\n').length > 7, 'stack frames on request')

	const inspected = inspect(error, { colors: false })
	assert.ok(inspected.startsWith('✖ Rift LOGGED_OUT · 401 · auth') && inspected.includes('\n  at '), 'console.log shows the block and the stack')
	assert.ok(inspect(error, { colors: true }).includes('\u001b['), 'console.log colors in a terminal')

	const circular = { name: 'loop' }
	circular.self = circular
	assert.ok(formatRift(new Rift('INTERNAL', { data: circular, cause: 'text cause' }), { colors: false }).includes('data     {"name":"loop","self":"[circular]"}'), 'a circular value is cut, not thrown')
	assert.ok(formatRift(new Rift('INTERNAL', { data: 'x'.repeat(500) }), { colors: false }).includes('...'), 'long data is cut')
	assert.equal(typeof Rift.supportsColor(), 'boolean')
	ok('terminal output: colored by category and retry advice, plain text identical, console.log shows it')
}

// 6 Rift.from reads anything that was thrown
{
	const rift = new Rift('FORBIDDEN')
	assert.equal(Rift.from(rift), rift, 'a Rift is returned as it is')
	assert.equal(Rift.from(rift, { jid: ME }).jid, ME, 'context is added')

	const boom = boomLike('Stream Errored (conflict)', 440, { tag: 'conflict' })
	const fromBoom = Rift.from(boom, { sessionId: 7 })
	assert.deepEqual([fromBoom.code, fromBoom.statusCode, fromBoom.message], ['CONNECTION_REPLACED', 440, 'Stream Errored (conflict)'])
	assert.deepEqual(fromBoom.data, { tag: 'conflict' })
	assert.equal(fromBoom.cause, boom)
	assert.equal(fromBoom.sessionId, '7')
	assert.equal(Rift.from(Object.assign(new Error('nope'), { status: 404 })).code, 'NOT_FOUND', 'fetch-style status')
	assert.equal(Rift.from(Object.assign(new Error('x'), { code: 'MEDIA_TOO_LARGE' })).code, 'MEDIA_TOO_LARGE', 'a catalog code is kept')

	const network = Rift.from(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }))
	assert.deepEqual([network.code, network.retryable], ['CONNECTION_LOST', true])
	assert.deepEqual(network.data, { errno: 'ETIMEDOUT' })

	const bug = Rift.from(new TypeError('x is not a function'))
	assert.deepEqual([bug.code, bug.isOperational], ['INTERNAL', false])
	assert.ok(bug.stack.startsWith('Rift: x is not a function'), 'the original stack is kept')

	assert.equal(Rift.from('plain text').message, 'plain text')
	assert.equal(Rift.from(null).code, 'UNKNOWN')
	assert.deepEqual(Rift.from({ weird: true }).data, { weird: true })
	assert.equal(Rift.from(boomLike('x', 500), { disconnect: true }).code, 'BAD_SESSION', 'a 500 that ends a connection is a bad session')
	ok('Rift.from: keeps a Rift; reads Boom-shaped, fetch-style, network and coded errors, bugs, strings and nothing')
}

// 7 Rift.disconnect and retry advice agree with the reconnect policy for every DisconnectReason
{
	for (const [name, statusCode] of Object.entries(DisconnectReason).filter(([, value]) => typeof value === 'number')) {
		const policy = defaultReconnectPolicy({ statusCode, initiatedBy: 'server', attempt: 1, isLoggedIn: true })
		const error = Rift.disconnect(statusCode, name)
		assert.equal(error.statusCode, statusCode)
		assert.equal(error.retryable, policy !== false, `${name} (${statusCode}) retryable`)
		assert.equal(Rift.shouldReconnect(error), policy !== false, `${name} shouldReconnect`)
		assert.equal(Rift.shouldReconnect(boomLike(name, statusCode)), policy !== false, `${name} shouldReconnect on a foreign error`)
		assert.ok(error.disconnectReason, `${name} has a disconnect reason`)
	}
	assert.deepEqual([Rift.disconnect(999).code, Rift.disconnect('abc').code], ['CONNECTION_FAILED', 'BAD_SESSION'])
	assert.equal(Rift.shouldReconnect(undefined), true)
	ok('Rift.disconnect: the precise code per status; retry advice matches the reconnect policy')
}

// 8 library errors carry precise codes
{
	const { makeStickerPack, decodeBinaryNode } = await import('../src/index.js')
	await assert.rejects(async () => makeStickerPack({ stickers: [] }), (error) => error instanceof Rift && error.code === 'INVALID_ARGUMENT')
	await assert.rejects(async () => decodeBinaryNode(Buffer.from([248])), (error) => error instanceof Rift && error.code === 'BINARY_DECODE_FAILED')
	const { AuthFileCorruptError } = await import('../src/index.js')
	const corrupt = new AuthFileCorruptError('/tmp/creds.json', new SyntaxError('bad json'))
	assert.deepEqual([corrupt.name, corrupt.code, corrupt.category, corrupt.data.path], ['AuthFileCorruptError', 'AUTH_STATE_CORRUPT', 'session', '/tmp/creds.json'])
	ok('library errors: INVALID_ARGUMENT, BINARY_DECODE_FAILED, AUTH_STATE_CORRUPT ...')
}

// 9 a real socket: lastDisconnect.error is a Rift naming the account, the session and the reason
{
	const server = createMockServer({ config: { sessionId: 'bot-7' } })
	const { sock } = server
	const closed = new Promise((resolve) => sock.ev.on('connection.update', (update) => {
		if (update.connection === 'close') resolve(update.lastDisconnect)
	}))
	sock.ws.connect = () => {}
	sock.ws.close = async () => {}
	const connecting = sock.connect().catch((error) => error)
	sock.ws.emit('CB:stream:error', { tag: 'stream:error', attrs: { code: '401' }, content: [{ tag: 'conflict', attrs: { type: 'device_removed' } }] })
	const { error } = await closed
	assert.equal(await connecting, error, 'connect() rejects with the same Rift')
	assert.ok(error instanceof Rift)
	assert.equal(error.code, 'LOGGED_OUT')
	assert.equal(error.statusCode, DisconnectReason.loggedOut)
	assert.equal(error.jid, jidNormalizedUser(ME), 'the account, without the device')
	assert.equal(error.sessionId, 'bot-7')
	assert.equal(error.disconnectReason, 'loggedOut')
	assert.equal(error.retryable, false)
	assert.match(String(error), /^Rift \[LOGGED_OUT 401\] Stream Errored \(conflict\) \(jid=.+, session=bot-7, reason=loggedOut, retryable=false\)$/)
	await server.close()
	ok('socket: lastDisconnect.error is a Rift with code, jid, sessionId and disconnectReason')
}

// 10 validation errors name the call and the argument, set by the thrower (never guessed)
{
	const explicit = new Rift('INVALID_ARGUMENT', 'anything at all', { operation: 'sendMessage', field: 'content' })
	assert.deepEqual([explicit.operation, explicit.field], ['sendMessage', 'content'])
	const plain = new Rift('INVALID_ARGUMENT', 'presenceSubscribe needs a jid')
	assert.deepEqual([plain.operation, plain.field], [undefined, undefined], 'Rift never reads them from the message text')

	const { Rich, makeStickerPack } = await import('../src/index.js')
	const rich = (() => { try { Rich.poll('Lunch?', []) } catch (error) { return error } })()
	assert.deepEqual([rich.code, rich.operation, rich.field], ['INVALID_ARGUMENT', 'poll', 'options'])
	const sticker = await (async () => makeStickerPack({ stickers: [] }))().catch((error) => error)
	assert.ok(sticker.operation, 'a library check names its operation')
	assert.ok(rich.format({ colors: false }).includes('  at       poll → options'))
	assert.equal(rich.toJSON().field, 'options')

	// every validation Rift in src names its operation, or goes through Rich's fixed-shape fail()
	const { readdirSync, readFileSync, statSync } = await import('node:fs')
	const { join } = await import('node:path')
	const files = []
	const walk = (dir) => { for (const name of readdirSync(dir)) { const path = join(dir, name); statSync(path).isDirectory() ? walk(path) : path.endsWith('.js') && files.push(path) } }
	walk(new URL('../src', import.meta.url).pathname)
	const unnamed = []
	const BAD_FIELD = /operation: '([\w.$ ]+)', field: '\1'/
	for (const file of files) {
		readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
			if (/new Rift\('INVALID_(?:ARGUMENT|JID)'/.test(line) && !/operation:/.test(line) && !/[{,] field\b/.test(line) && !/\bmessage\b, \{ \.\.\.richLocation/.test(line)) unnamed.push(`${file}:${index + 1}`)
			if (BAD_FIELD.test(line)) unnamed.push(`${file}:${index + 1} (field repeats the operation)`)
		})
	}
	assert.deepEqual(unnamed, [], 'validation errors name their operation or field')

	// every Rift the library raises names its operation, a public name (not an internal helper)
	const { default: ts } = await import('typescript')
	const INTERNAL = /^(?:append|on|listen|expose|register|validate|download|packHex|packNibble|writeByteLength|writePackedBytes|encodeBinaryNodeInner|invalidMediaUrl|invalidCertificate|make(?!WASocket)\w+Socket)$/
	const silent = []
	for (const file of files) {
		if (/[\\/]Rift[\\/]/.test(file)) continue
		const text = readFileSync(file, 'utf8')
		if (!text.includes('new Rift(')) continue
		const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
		const visit = (node) => {
			if (ts.isNewExpression(node) && node.expression.getText(sf) === 'Rift') {
				const opts = node.arguments?.find((arg, i) => i > 0 && ts.isObjectLiteralExpression(arg))
				const op = opts?.properties.find((p) => p.name?.getText(sf) === 'operation')
				const spread = opts?.properties.some((p) => ts.isSpreadAssignment(p))
				const where = `${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`
				if (!op && !spread) silent.push(where)
				else if (op && ts.isPropertyAssignment(op) && ts.isStringLiteral(op.initializer) && INTERNAL.test(op.initializer.text)) silent.push(`${where} (internal name ${op.initializer.text})`)
			}
			ts.forEachChild(node, visit)
		}
		visit(sf)
	}
	assert.deepEqual(silent, [], 'every library error names a public operation')
	ok('operation and field come from the thrower; every library error names a public operation')
}

// 10b wrong-category codes fixed: media integrity, rejected media addresses, the Noise handshake
{
	assert.ok(new Rift('MEDIA_INTEGRITY_FAILED').is('MEDIA_DOWNLOAD_FAILED'))
	assert.equal(new Rift('MEDIA_INTEGRITY_FAILED').retryable, true)
	assert.ok(new Rift('MEDIA_URL_REJECTED').is('MEDIA_DOWNLOAD_FAILED') && !new Rift('MEDIA_URL_REJECTED').retryable)
	assert.equal(new Rift('HANDSHAKE_FAILED').category, 'connection')
	const { getUrlFromDirectPath } = await import('../src/Utils/messages-media.js')
	const url = (() => { try { getUrlFromDirectPath('@attacker.example/x') } catch (error) { return error } })()
	assert.deepEqual([url.code, url.operation, url.field], ['MEDIA_URL_REJECTED', 'downloadContentFromMessage', 'directPath'])
	assert.ok(!url.is('INVALID_ARGUMENT'), 'a hostile media path in a received message is not a caller mistake')
	const { readFileSync } = await import('node:fs')
	const media = readFileSync(new URL('../src/Utils/messages-media.js', import.meta.url), 'utf8')
	for (const text of ['Media MAC mismatch', 'Media file is truncated or malformed', 'Media file is empty']) {
		assert.match(media, new RegExp(`new Rift\\('MEDIA_INTEGRITY_FAILED', '${text}'`), text)
	}
	const noise = readFileSync(new URL('../src/Utils/noise-handler.js', import.meta.url), 'utf8')
	assert.ok(!/INVALID_ARGUMENT/.test(noise), 'the Noise handshake raises HANDSHAKE_FAILED, not INVALID_ARGUMENT')
	const { getChatId } = await import('../src/Utils/process-message.js')
	const chat = (() => { try { getChatId({}) } catch (error) { return error } })()
	assert.deepEqual([chat.code, chat.operation], ['INVALID_STANZA', 'getChatId'], 'a broken received key is a stanza problem')
	const signal = readFileSync(new URL('../src/Signal/libsignal.js', import.meta.url), 'utf8')
	assert.ok(!/INVALID_ARGUMENT/.test(signal), 'received sender key messages raise SIGNAL_INVALID_MESSAGE')
	const secret = readFileSync(new URL('../src/Utils/message-secret-crypto.js', import.meta.url), 'utf8')
	assert.ok(!/DECRYPTION_FAILED[^\n]*encrypt(?:Addon|BotMessage)/.test(secret), 'encrypting never raises DECRYPTION_FAILED')
	ok('categories: media integrity, rejected media addresses and the handshake have their own codes')
}

// 10c toJSON() and format() never print secrets or whole binaries
{
	const node = { tag: 'iq', attrs: { id: '1' }, content: Buffer.alloc(40) }
	const error = new Rift('INVALID_STANZA', 'bad', { data: { node, privKey: Buffer.alloc(32), mediaKey: 'c2VjcmV0', password: 'p', list: Array.from({ length: 150 }, (_, i) => i) }, cause: { token: 't', ok: 1 } })
	error.data.self = error.data
	const json = JSON.parse(JSON.stringify(error))
	assert.equal(json.data.node.content, '[binary 40 bytes]')
	assert.deepEqual([json.data.privKey, json.data.mediaKey, json.data.password], ['[redacted]', '[redacted]', '[redacted]'])
	assert.equal(json.data.self, '[circular]')
	assert.equal(json.data.list.length, 101)
	assert.deepEqual(json.cause, { token: '[redacted]', ok: 1 })
	assert.ok(Buffer.isBuffer(error.data.privKey), 'the error itself keeps the original data')
	assert.ok(Buffer.isBuffer(error.toJSON({ redact: false }).data.privKey), 'redact: false keeps it exactly')
	const printed = error.format({ colors: false })
	assert.ok(!printed.includes('c2VjcmV0') && printed.includes('[redacted]'))
	ok('logs: secrets redacted, binaries shown by size, cycles cut; redact: false opts out')
}

// 11 code families: INVALID_JID is an INVALID_ARGUMENT, ITEM_NOT_FOUND a SERVER_ERROR
{
	const jid = new Rift('INVALID_JID', 'groupLeave: jid must be a group jid')
	assert.ok(jid.is('INVALID_ARGUMENT') && jid.is('INVALID_JID') && !jid.is('SERVER_ERROR'))
	assert.equal(jid.statusCode, 400)
	assert.ok(Rift.isRift(jid, 'INVALID_ARGUMENT') && !Rift.isRift(jid, 'TIMED_OUT') && !Rift.isRift(new Error('x'), 'INVALID_JID'))
	assert.ok(!new Rift('INVALID_ARGUMENT').is('INVALID_JID'), 'a parent is not its child')
	const { assertGroupJid } = await import('../src/Socket/group-validation.js')
	assert.throws(() => assertGroupJid('groupLeave', '123@s.whatsapp.net'), (error) => error.code === 'INVALID_JID' && error.operation === 'groupLeave' && error.field === 'jid')
	ok('code families: is() and isRift() match a code and the codes it refines')
}

// 12 Rift.server names what WhatsApp answered
{
	const cases = { 400: 'SERVER_BAD_REQUEST', 401: 'NOT_AUTHORIZED', 403: 'NOT_ALLOWED', 404: 'ITEM_NOT_FOUND', 406: 'NOT_ACCEPTABLE', 409: 'SERVER_CONFLICT', 429: 'RATE_LIMITED', 500: 'SERVER_ERROR', 503: 'SERVER_UNAVAILABLE', 479: 'SERVER_ERROR' }
	for (const [serverCode, code] of Object.entries(cases)) {
		const error = Rift.server({ tag: 'error', attrs: { code: serverCode, text: 'some-text' } })
		assert.equal(error.code, code, `${serverCode}`)
		assert.deepEqual(error.data, { serverCode: Number(serverCode), text: 'some-text' })
		assert.equal(error.message, 'some-text')
		assert.ok(code === 'RATE_LIMITED' || error.is('SERVER_ERROR'), `${code} is a server error`)
	}
	assert.equal(Rift.server({ code: 479 }).statusCode, 479, 'the server code is the status when it looks like one')
	assert.equal(Rift.server({ code: 2498 }).statusCode, 500, 'otherwise 500')
	assert.equal(Rift.server(404, { operation: 'groupMetadata' }).operation, 'groupMetadata')
	assert.equal(Rift.server(undefined).code, 'SERVER_ERROR')
	const { assertNodeErrorFree } = await import('../src/WABinary/generic-utils.js')
	assert.throws(() => assertNodeErrorFree({ tag: 'iq', attrs: {}, content: [{ tag: 'error', attrs: { code: '401', text: 'not-authorized' } }] }), (error) => error.code === 'NOT_AUTHORIZED' && error.statusCode === 401 && error.data.text === 'not-authorized')
	ok('Rift.server: 404 ITEM_NOT_FOUND, 403 NOT_ALLOWED, 401 NOT_AUTHORIZED ... all is(SERVER_ERROR)')
}

// 13 toResponse: an HTTP answer safe to send to a client (Boom's rule for 5xx and bugs)
{
	const bad = new Rift('INVALID_ARGUMENT', 'poll: "options" needs 2 to 12 items, got 0', { operation: 'poll', field: 'options', data: { secret: 1 } }).toResponse()
	assert.equal(bad.statusCode, 400)
	assert.deepEqual(bad.payload, { statusCode: 400, error: 'Bad Request', code: 'INVALID_ARGUMENT', message: 'poll: "options" needs 2 to 12 items, got 0', retryable: false, field: 'options', operation: 'poll' })
	const bug = new Rift('INTERNAL', 'db password is hunter2', { data: { secret: 1 } }).toResponse()
	assert.deepEqual([bug.statusCode, bug.payload.message, bug.payload.data], [500, 'An internal server error occurred', undefined], 'a bug says nothing')
	const upload = new Rift('MEDIA_UPLOAD_FAILED', 'upload to mmg.internal-host failed').toResponse()
	assert.equal(upload.payload.message, 'Media upload failed', 'a 5xx sends the plain catalog message')
	assert.equal(new Rift('INTERNAL', 'x', { data: 1 }).toResponse({ expose: true }).payload.data, 1, 'expose sends everything')
	const limited = new Rift('RATE_LIMITED').toResponse()
	assert.deepEqual([limited.statusCode, limited.headers['Retry-After'], limited.payload.retryAfter], [429, '60', 60000])
	assert.equal(new Rift('CONNECTION_REPLACED').toResponse().statusCode, 400, 'WhatsApp-only 440 becomes a valid HTTP status')
	assert.equal(new Rift('RESTART_REQUIRED').toResponse().statusCode, 500)
	assert.equal(JSON.stringify(bug).includes('hunter2'), false)
	ok('toResponse: valid HTTP status, Retry-After, 5xx and bugs hidden unless exposed')
}

// 14 handledBy: what the library already recovers from
{
	const missing = new Rift('SIGNAL_SESSION_MISSING')
	assert.equal(missing.handledBy, 'library')
	assert.ok(missing.format({ colors: false }).includes('retry    handled by the library'))
	assert.equal(new Rift('SIGNAL_SESSION_MISSING', { handledBy: 'caller' }).handledBy, undefined)
	assert.equal(new Rift('TIMED_OUT').handledBy, undefined)
	assert.equal(missing.toJSON().handledBy, 'library')
	ok('handledBy: library-recovered codes say so; the caller can take them over')
}

// 15 assert, wrap and fromJSON
{
	assert.doesNotThrow(() => Rift.assert(true, 'INVALID_ARGUMENT', 'never'))
	const thrown = (() => { try { Rift.assert(0, 'INVALID_ARGUMENT', 'table: "rows" must be an array', { operation: 'table', field: 'rows' }) } catch (error) { return error } })()
	assert.deepEqual([thrown.code, thrown.field], ['INVALID_ARGUMENT', 'rows'])
	assert.ok(!/\n\s+at (?:new Rift|Function\.assert|Rift\.assert)/.test(thrown.stack), 'the stack starts at the caller')
	assert.equal((() => { try { Rift.assert(false, 'TIMED_OUT', { retryAfter: 5 }) } catch (error) { return error.retryAfter } })(), 5)

	const original = Object.assign(new Error('ECONNRESET on upload'), { code: 'ECONNRESET' })
	const wrapped = Rift.wrap(original, 'MEDIA_UPLOAD_FAILED', { jid: ME })
	assert.deepEqual([wrapped.code, wrapped.message, wrapped.cause, wrapped.jid], ['MEDIA_UPLOAD_FAILED', 'ECONNRESET on upload', original, ME])
	assert.ok(wrapped.stack.startsWith('Rift: ECONNRESET on upload') && wrapped.stack.includes('rift.test'), 'the original stack is kept')
	const kept = new Rift('LOGGED_OUT')
	assert.equal(Rift.wrap(kept, 'INTERNAL'), kept, 'a Rift is kept')
	assert.equal(Rift.wrap(kept, 'INTERNAL', 'recoded', { override: true }).code, 'INTERNAL')
	assert.equal(Rift.wrap('text', 'HTTP_ERROR', 'fetch failed').cause, 'text')

	const sent = new Rift('LOGGED_OUT', 'gone', { jid: ME, sessionId: 'w1', cause: new Rift('CONNECTION_LOST'), data: { n: 1 } })
	const back = Rift.fromJSON(JSON.parse(JSON.stringify(sent.toJSON({ stack: true }))))
	assert.ok(back instanceof Rift)
	assert.deepEqual(back.toJSON({ stack: true }), sent.toJSON({ stack: true }), 'a full round trip')
	assert.ok(back.cause instanceof Rift && back.cause.code === 'CONNECTION_LOST')
	assert.equal(Rift.fromJSON('nonsense').code, 'UNKNOWN')

	let deep = new Rift('INTERNAL', 'level 0')
	for (let i = 1; i < 20; i++) deep = new Rift('INTERNAL', `level ${i}`, { cause: deep })
	let depth = 0
	for (let json = deep.toJSON(); json.cause; json = json.cause) depth++
	assert.equal(depth, 5, 'toJSON follows at most 5 causes')
	ok('Rift.assert, Rift.wrap (boomify) and Rift.fromJSON (worker threads) round trip')
}

console.log('ALL PASS rift')
process.exit(0)
