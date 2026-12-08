# Monitoring

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Watching a socket in production: its logger, the health monitor, and the codes WhatsApp uses for errors and restrictions. The APIs on this page are covered by `test/monitoring-api.test.mjs` and `test/socket-health.test.mjs`. Errors are Boom errors; the status codes are listed in the README under [Errors](../../README.md#errors).

## Logger

`sock.logger` is the `logger` passed to `makeWASocket` (pino by default). Any logger with `trace`, `debug`, `info`, `warn`, `error` and `child` works. Errors from background work that no caller can receive are logged at `error` level through `onUnexpectedError`.

## Health monitor

`createSocketHealthMonitor(sock, options?)` watches a socket from the outside and reports one status. The README section [Socket Health Monitor](../../README.md#socket-health-monitor) has the full guide.

| API | Meaning |
| --- | --- |
| `createSocketHealthMonitor(sock, options?)` | The monitor: `on(event, listener)` for `status`, `issue`, `resolved`, `disconnect` and `error`; `snapshot()` (plain JSON for a health endpoint); `isHealthy()`; `ping()` (one round trip in ms); `start()` and `stop()`. Throws 400 without `sock.ev`, for an unknown option, or for an option that is not a positive number |
| `SOCKET_HEALTH_STATUSES` | `'healthy'`, `'degraded'`, `'unhealthy'`, `'offline'`, `'stopped'` |
| `SOCKET_HEALTH_ISSUES` | `'transport-stall'`, `'event-stall'`, `'high-latency'`, `'ping-failure'`, `'reconnect-storm'` |
| `DEFAULT_SOCKET_HEALTH_OPTIONS` | The defaults, frozen: ping every 30 s, transport stall after 75 s, latency warning above 2 s, two failed pings, more than 5 reconnects in 5 minutes, event stall off |

## Error codes

| API | Meaning |
| --- | --- |
| `getCodeFromWSError(error)` | The status code for a websocket error: the server's HTTP code from "Unexpected server response", 408 for network errors (`ENOTFOUND`, `ECONNRESET` …) and time-outs, 500 otherwise |
| `getErrorCodeFromStreamError(node)` | `{ reason, statusCode }` for a `stream:error` node: the node's `code`, 440 for `conflict` (another client took over), 515 read as "restart required", 500 when nothing is given |
| `NACK_REASONS` | The codes the client sends when it refuses a stanza (463 sender restricted, 487 parsing error, 491 invalid protobuf, 495 missing message secret, 500 unhandled error …) |
| `SERVER_ERROR_CODES` | Codes the server sends on a message: `'463'` the account is restricted from starting new chats, `'479'` the stanza failed validation (usually a stale device session) |
| `ACCOUNT_RESTRICTED_TEXT` | `'Your account has been restricted'`, the text a restriction is reported with |

A restriction also shows as `connection.update` with `reachoutTimeLock`; `fetchAccountReachoutTimelock` reads it on demand (Compatibility category).
