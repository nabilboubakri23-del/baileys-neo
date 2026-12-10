# Connection hardening (NABIL / NEO)

Practical improvements aligned with toxic/Baileys, applied inside Neo's existing `socket.js` health and lifecycle model.

## Goals

1. **Socket end** — clear timers and abort in-flight pre-key work so a closed socket does not leave timeouts running.
2. **Pre-key upload** — cleaner retries: coalesce concurrent uploads, circuit-break when `ws` is closed, re-check after backoff, clear the upload timeout timer.

## Behaviour (in `src/Socket/socket.js`)

| Behaviour | Detail |
| --- | --- |
| Coalesce | Concurrent `uploadPreKeys(n)` waits on the in-flight batch; if that batch already covers `n`, returns |
| Circuit breaker | No network call and no further backoff when `!ws.isOpen` |
| Backoff | Exponential up to 10s, max 3 retries; after sleep, abort if socket closed |
| Timeout | `UPLOAD_TIMEOUT` timer is always `clearTimeout`'d in `finally` and on socket end |
| End handlers | `registerSocketEndHandler` still isolates handler errors; Neo also clears pre-key state |

Neo already had `registerSocketEndHandler`, `ev.destroy()`, and structured Rift errors. This work tightens the pre-key path so retries never spin against a dead connection (the main toxic production fix).

Signed-off-by: NABIL (NEO)
