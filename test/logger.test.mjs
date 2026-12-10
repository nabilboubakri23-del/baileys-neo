// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import assert from 'node:assert/strict'
import { createConsoleLogger, createWinstonLogger, normalizeLogger, silentLogger } from '../src/Utils/logger.js'

const ok = (label) => console.log(`ok ${label}`)

// Pino-style loggers preserve their argument order and receiver.
{
  const calls = []
  const source = {
    info(...args) { calls.push([this, 'info', args]) },
    child(bindings) { return { bindings, debug: (...args) => calls.push([null, 'child-debug', args]) } }
  }
  const logger = normalizeLogger(source)
  logger.info({ requestId: 7 }, 'connected')
  logger.child({ class: 'socket' }).debug('ready')
  assert.equal(calls[0][0], source)
  assert.deepEqual(calls[0][2], [{ requestId: 7 }, 'connected'])
  assert.deepEqual(calls[1][2], ['ready'])
  ok('Pino-style methods keep metadata-first arguments and binding')
}

// Missing levels and child methods are safe no-ops/fallbacks.
{
  const logger = normalizeLogger({ info() {} })
  assert.doesNotThrow(() => logger.trace('trace'))
  assert.doesNotThrow(() => logger.warn('warn'))
  assert.equal(logger.child({}), logger)
  assert.doesNotThrow(() => silentLogger.error(new Error('ignored')))
  ok('missing levels, child, and omitted logger are safe')
}

// Winston receives message first and metadata second.
{
  const calls = []
  const winston = {
    info(...args) { calls.push(['info', args]) },
    child(bindings) { return { info: (...args) => calls.push(['child', bindings, args]) } }
  }
  const logger = createWinstonLogger(winston)
  logger.info({ user: 'neo' }, 'connected')
  logger.child({ component: 'socket' }).info({ attempt: 2 }, 'retrying')
  assert.deepEqual(calls, [
    ['info', ['connected', { user: 'neo' }]],
    ['child', { component: 'socket' }, ['retrying', { attempt: 2 }]]
  ])
  ok('Winston adapter reverses Pino-style arguments, including child loggers')
}

// Console adapter routes to matching methods and translates Pino metadata calls.
{
  const calls = []
  const target = Object.fromEntries(['trace', 'debug', 'info', 'warn', 'error'].map((name) => [name, (...args) => calls.push([name, args])]))
  const logger = createConsoleLogger(target)
  logger.warn({ retry: 1 }, 'reconnecting')
  logger.debug('plain message')
  assert.deepEqual(calls, [['warn', ['reconnecting', { retry: 1 }]], ['debug', ['plain message']]])
  ok('console adapter routes level methods and renders metadata')
}

console.log('ALL PASS logger')
