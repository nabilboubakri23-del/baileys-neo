# Plugins

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Modules that extend every socket without editing the library: a lifecycle per socket, a guarded view of the socket, dependencies between plugins, permissions and a policy. The APIs on this page are covered by `test/plugins-api.test.mjs`, `test/plugins.test.mjs` and `test/security-compat.test.mjs`. Errors are Boom errors; the status codes are listed in the README under [Errors](../../README.md#errors). The README section [Plugin Architecture](../../README.md#plugin-architecture) has the full guide and examples.

> Plugins are not sandboxed: they run in your process with full Node.js access. Load only plugins you trust.

## Defining and registering

| API | Meaning |
| --- | --- |
| `definePlugin(plugin)` | Checks a definition and returns it frozen, with `dependencies` de-duplicated and `timeoutMs` (10 s) filled in |
| `registerPlugin(plugin, { replace? })` | Adds a plugin for every socket created afterwards; returns a function that removes this definition again |
| `unregisterPlugin(name)` | Removes a plugin from the registry; `true` when one was removed. Running sockets keep it until they end |
| `getRegisteredPlugins()` | The registered names, in registration order |

A definition has `name` (lower-case, optionally `@scope/name`), `initialize(sock, ctx)` and optionally `version`, `description`, `onConnect`, `onDisconnect`, `destroy`, `dependencies`, `permissions` and `timeoutMs`.

| Status | When |
| --- | --- |
| 400 | Not an object, an invalid name, an unknown field, a hook that is not a function, a plugin depending on itself, an unknown permission, a non-positive `timeoutMs` |
| 409 | `registerPlugin` for a name already registered, without `replace: true` |

## Per socket

| API | Meaning |
| --- | --- |
| `plugins` (socket option) | Plugins for this socket only; one with the name of a global plugin replaces it. `globalPlugins: false` skips the registry, `pluginPolicy` limits what may run |
| `sock.plugins` | The socket's host: `ready` (resolves with every plugin's state), `use(plugin)`, `remove(name)` (refused while others depend on it), `api(name)`, `get(name)`, `list()` |
| `createPluginHost(sock, { plugins, useGlobal, logger, onError, policy })` | Builds a host for any object with an event emitter (`sock.ev`); `makeWASocket` does this for you. Throws 400 without `sock.ev` |

Each plugin's status moves `pending`, `initializing`, `ready`, `destroyed`, or `failed` with the reason in `failure` when `initialize` throws or times out, or a dependency is missing, failed or part of a cycle. A failed plugin never stops the socket or the others; errors in hooks and handlers are caught, logged with the plugin's name and kept in its `errors` (the last 20).

## Permissions

`PLUGIN_PERMISSIONS` lists the socket members a plugin reaches only with a declared permission:

| Permission | Members |
| --- | --- |
| `credentials` | `authState`, `signalRepository`, `logout`, `requestPairingCode`, `uploadPreKeys`, `uploadPreKeysToServerIfRequired`, `rotateSignedPreKey`, `digestKeyBundle` |
| `transport` | `ws`, `sendNode`, `query`, `sendRawMessage`, `sendWAMBuffer`, `connect`, `disconnect`, `end`, `destroy` |

Reading such a member without the permission throws 403. `pluginPolicy: { allow, permissions }` on the socket limits which plugins may run and the most any may be granted; a plugin refused by the policy fails to start with the reason in its `failure`.
