// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';
/**
 * Baileys-Neo Plugin Architecture.
 *
 * Add modules to the library without touching its files:
 *
 *   import { registerPlugin } from 'baileys-neo'
 *
 *   registerPlugin({
 *       name: 'neo-extension',
 *       initialize(sock, ctx) {
 *           ctx.on('messages.upsert', ({ messages }) => { ... })
 *           ctx.expose({ hello: () => 'world' })
 *       },
 *       onConnect(sock, ctx) {},
 *       onDisconnect(ctx, { error }) {},
 *       destroy(ctx) {}
 *   })
 *
 * Lifecycle, per socket:
 *   pending -> initializing -> ready -> destroyed
 *                           \-> failed   (initialize threw, timed out, or a dependency is missing/failed)
 *   initialize   once, when the socket is created (or when `sock.plugins.use()` adds it)
 *   onConnect    every time the connection opens
 *   onDisconnect every time the connection closes
 *   destroy      once, when the plugin is removed or the socket is destroyed
 *
 * Isolation: a plugin gets a guarded socket. It can call every socket function but cannot
 * replace, add or delete socket properties, and cannot emit socket events. Its listeners,
 * timers and message types are tracked and released when it is destroyed. An error in a
 * plugin is caught, logged and recorded on the plugin; it never reaches the socket.
 *
 * Security (Baileys-Neo, NABIL): isolation is NOT a sandbox. Plugins run in the same
 * process with full Node.js access (fs, network, child_process). Only load code you trust.
 * On top of that, sensitive socket members are permission-gated:
 *   credentials  authState, signalRepository, logout, requestPairingCode, pre-key upload/rotation
 *   transport    ws, sendNode, query, sendRawMessage, sendWAMBuffer, connect, disconnect, end, destroy
 * A plugin declares what it needs (`permissions: ['transport']`), and the app can cap what is
 * granted and which plugins may run with `pluginPolicy: { allow, permissions }`.
 */

const NAME = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const HOOKS = ['initialize', 'onConnect', 'onDisconnect', 'destroy'];
const FIELDS = new Set([...HOOKS, 'name', 'version', 'description', 'dependencies', 'timeoutMs', 'permissions']);

/** Socket members a plugin reaches only with the matching permission. */
export const PLUGIN_PERMISSIONS = Object.freeze({
    credentials: Object.freeze(['authState', 'signalRepository', 'logout', 'requestPairingCode', 'uploadPreKeys', 'uploadPreKeysToServerIfRequired', 'rotateSignedPreKey', 'digestKeyBundle']),
    transport: Object.freeze(['#vendor/ws', 'sendNode', 'query', 'sendRawMessage', 'sendWAMBuffer', 'connect', 'disconnect', 'end', 'destroy'])
});
const GATED = new Map(Object.entries(PLUGIN_PERMISSIONS).flatMap(([permission, keys]) => keys.map(key => [key, permission])));
const MAX_ERRORS = 20;
const DEFAULT_TIMEOUT_MS = 10000;
const ALLOWED_EV = new Set(['on', 'off', 'process', 'isBuffering']);

const registry = new Map();

/** Validate a plugin definition; returns a frozen copy. */
export const definePlugin = plugin => {
    if (!plugin || typeof plugin !== 'object') throw new Rift('INVALID_ARGUMENT', 'A plugin must be an object', { operation: 'definePlugin' });
    const { name } = plugin;
    if (typeof name !== 'string' || !NAME.test(name)) {
        throw new Rift('INVALID_ARGUMENT', `Plugin name must be lower-case letters, digits, ".", "_" or "-" (optionally @scope/name), got ${JSON.stringify(name)}`, { operation: 'definePlugin' });
    }
    for (const key of Object.keys(plugin)) {
        if (!FIELDS.has(key)) throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": unknown field "${key}". Allowed: ${[...FIELDS].join(', ')}`, { operation: 'definePlugin' });
    }
    if (typeof plugin.initialize !== 'function') throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "initialize" must be a function`, { operation: 'definePlugin', field: 'initialize' });
    for (const hook of HOOKS) {
        if (plugin[hook] !== undefined && typeof plugin[hook] !== 'function') throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "${hook}" must be a function`, { operation: 'definePlugin' });
    }
    if (plugin.version !== undefined && typeof plugin.version !== 'string') throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "version" must be a string`, { operation: 'definePlugin', field: 'version' });
    const dependencies = plugin.dependencies ?? [];
    if (!Array.isArray(dependencies) || !dependencies.every(dep => typeof dep === 'string' && NAME.test(dep))) {
        throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "dependencies" must be an array of plugin names`, { operation: 'definePlugin', field: 'dependencies' });
    }
    if (dependencies.includes(name)) throw new Rift('INVALID_ARGUMENT', `Plugin "${name}" cannot depend on itself`, { operation: 'definePlugin' });
    const permissions = plugin.permissions ?? [];
    if (!Array.isArray(permissions) || !permissions.every(p => Object.hasOwn(PLUGIN_PERMISSIONS, p))) {
        throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "permissions" must be an array of ${Object.keys(PLUGIN_PERMISSIONS).join(', ')}`, { operation: 'definePlugin', field: 'permissions' });
    }
    const timeoutMs = plugin.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": "timeoutMs" must be a positive number`, { operation: 'definePlugin', field: 'timeoutMs' });
    return Object.freeze({ ...plugin, dependencies: Object.freeze([...new Set(dependencies)]), permissions: Object.freeze([...new Set(permissions)]), timeoutMs });
};

/**
 * Register a plugin for every socket created after this call.
 * @returns a function that unregisters it
 */
export const registerPlugin = (plugin, { replace = false } = {}) => {
    const definition = definePlugin(plugin);
    if (registry.has(definition.name) && !replace) {
        throw new Rift('PLUGIN_CONFLICT', `Plugin "${definition.name}" is already registered (pass { replace: true } to replace it)`, { operation: 'registerPlugin' });
    }
    registry.set(definition.name, definition);
    return () => registry.get(definition.name) === definition && registry.delete(definition.name);
};

/** Remove a plugin from the global registry. Sockets already running keep it until they end. */
export const unregisterPlugin = name => registry.delete(name);

/** Names of the globally registered plugins, in registration order. */
export const getRegisteredPlugins = () => [...registry.keys()];

const describeError = error => (error instanceof Error ? error.message : String(error));

const withTimeout = (promise, ms, what) => {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Rift('PLUGIN_TIMEOUT', `${what} timed out after ${ms} ms`, { operation: 'createPluginHost' })), ms);
        })
    ]).finally(() => clearTimeout(timer));
};

/** Order plugins so dependencies come first. Returns { order, problems } (problems: name -> reason). */
const resolveOrder = definitions => {
    const byName = new Map(definitions.map(d => [d.name, d]));
    const order = [];
    const problems = new Map();
    const state = new Map();
    const visit = (name, path) => {
        if (state.get(name) === 'done') return !problems.has(name);
        if (state.get(name) === 'visiting') {
            const cycle = [...path.slice(path.indexOf(name)), name].join(' -> ');
            for (const member of path.slice(path.indexOf(name))) problems.set(member, `dependency cycle: ${cycle}`);
            return false;
        }
        state.set(name, 'visiting');
        const definition = byName.get(name);
        let healthy = true;
        for (const dep of definition.dependencies) {
            if (!byName.has(dep)) {
                problems.set(name, problems.get(name) ?? `missing dependency "${dep}"`);
                healthy = false;
            }
            else if (!visit(dep, [...path, name])) {
                problems.set(name, problems.get(name) ?? `dependency "${dep}" is not available (${problems.get(dep) ?? 'failed'})`);
                healthy = false;
            }
        }
        state.set(name, 'done');
        if (healthy && !problems.has(name)) order.push(definition);
        return healthy && !problems.has(name);
    };
    for (const definition of definitions) visit(definition.name, []);
    return { order, problems };
};

/**
 * Run plugins on one socket.
 * @param sock the socket (anything with `ev`; `getStatus`, `registerSocketEndHandler` and `messageCompat` are used when present)
 */
export const createPluginHost = (sock, { plugins = [], useGlobal = true, logger, onError, policy = {} } = {}) => {
    if (!sock || !sock.ev || typeof sock.ev.on !== 'function') throw new Rift('INVALID_ARGUMENT', 'createPluginHost needs a socket with an event emitter (sock.ev)', { operation: 'createPluginHost', field: 'sock' });
    const allowed = policy.allow ? new Set(policy.allow) : undefined;
    const grantable = policy.permissions ? new Set(policy.permissions) : undefined;
    for (const p of grantable ?? []) {
        if (!Object.hasOwn(PLUGIN_PERMISSIONS, p)) throw new Rift('INVALID_ARGUMENT', `pluginPolicy.permissions: unknown permission "${p}"`, { operation: 'pluginPolicy.permissions' });
    }
    /** Why the policy refuses a plugin, or undefined when it may run. */
    const policyRefusal = definition => {
        if (allowed && !allowed.has(definition.name)) return `plugin "${definition.name}" is not in pluginPolicy.allow`;
        const denied = definition.permissions.filter(p => grantable && !grantable.has(p));
        if (denied.length) return `permission ${denied.map(p => `"${p}"`).join(', ')} is not granted by pluginPolicy.permissions`;
        return undefined;
    };
    const log = logger ?? sock.logger ?? { error() {}, warn() {}, info() {}, debug() {}, child() { return this; } };
    const records = new Map();
    let connected = typeof sock.getStatus === 'function' && sock.getStatus() === 'open';
    let destroyed = false;

    const record = (name, stage, error) => {
        const entry = records.get(name);
        const item = { stage, message: describeError(error), at: Date.now() };
        if (entry) {
            entry.errors.push(item);
            if (entry.errors.length > MAX_ERRORS) entry.errors.shift();
        }
        entry?.logger.error({ err: error, plugin: name, stage }, `plugin ${name}: ${stage} failed`);
        try {
            onError?.(error, { plugin: name, stage });
        }
        catch (handlerError) {
            // Baileys-Neo (NABIL): a failing onError handler is logged and never breaks the socket
            entry?.logger.warn({ err: handlerError, plugin: name, stage }, `plugin ${name}: onError handler failed`);
        }
    };

    /** Call a plugin function; errors (sync or async) are recorded, never thrown. */
    const guard = (name, stage, fn) => (...args) => {
        try {
            const result = fn(...args);
            if (result && typeof result.then === 'function') {
                return result.catch(error => record(name, stage, error));
            }
            return result;
        }
        catch (error) {
            record(name, stage, error);
        }
    };

    const createContext = entry => {
        const { name } = entry.definition;
        const resources = entry.resources;
        const ensureActive = what => {
            if (entry.status === 'destroyed' || entry.status === 'failed') throw new Rift('PLUGIN_NOT_READY', `Plugin "${name}" is ${entry.status}; ${what} is not available`, { operation: 'createPluginHost' });
        };
        const listen = (event, handler) => {
            ensureActive('on()');
            if (typeof handler !== 'function') throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": on("${event}") needs a handler function`, { operation: 'ctx.on', field: 'handler' });
            const wrapped = guard(name, `event ${event}`, handler);
            sock.ev.on(event, wrapped);
            const off = () => {
                if (resources.listeners.delete(off)) sock.ev.off(event, wrapped);
            };
            off.handler = handler;
            off.event = event;
            resources.listeners.add(off);
            return off;
        };
        const unlisten = (event, handler) => {
            for (const off of resources.listeners) {
                if (off.event === event && off.handler === handler) {
                    off();
                    return true;
                }
            }
            return false;
        };
        const ev = new Proxy(sock.ev, {
            get(target, key) {
                if (key === 'on') return listen;
                if (key === 'off') return unlisten;
                if (key === 'process') {
                    return handler => {
                        ensureActive('process()');
                        const stop = target.process(guard(name, 'event process', handler));
                        const off = () => {
                            if (resources.listeners.delete(off)) stop();
                        };
                        resources.listeners.add(off);
                        return off;
                    };
                }
                if (ALLOWED_EV.has(key)) return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
                if (typeof target[key] === 'function') {
                    return () => {
                        throw new Rift('PLUGIN_PERMISSION_DENIED', `Plugin "${name}" cannot call sock.ev.${String(key)}(); plugins may only listen (on, off, process)`, { operation: 'createPluginHost' });
                    };
                }
                return target[key];
            },
            set: () => {
                throw new Rift('INVALID_ARGUMENT', `Plugin "${name}" cannot modify sock.ev`, { operation: 'createContext' });
            }
        });
        const blocked = key => {
            throw new Rift('INVALID_ARGUMENT', `Plugin "${name}" cannot modify the socket (sock.${String(key)}). Share an API with ctx.expose() instead.`, { operation: 'createContext' });
        };
        const guardedSock = new Proxy(sock, {
            get(target, key) {
                if (key === 'ev') return ev;
                if (key === 'plugins') return publicHost;
                const permission = GATED.get(key);
                if (permission && !entry.definition.permissions.includes(permission)) {
                    throw new Rift('PLUGIN_PERMISSION_DENIED', `Plugin "${name}" needs the "${permission}" permission to use sock.${String(key)}`, { operation: 'createPluginHost' });
                }
                const value = Reflect.get(target, key);
                return typeof value === 'function' ? value.bind(target) : value;
            },
            set: (_, key) => blocked(key),
            defineProperty: (_, key) => blocked(key),
            deleteProperty: (_, key) => blocked(key),
            setPrototypeOf: () => blocked('__proto__')
        });
        const timer = (kind, clear) => (fn, ms, ...args) => {
            ensureActive(`${kind}()`);
            const handle = globalThis[kind](guard(name, kind, fn), ms, ...args);
            resources.timers.add({ handle, clear });
            return handle;
        };
        const clearTimer = (handle) => {
            for (const item of resources.timers) {
                if (item.handle === handle) {
                    item.clear(handle);
                    resources.timers.delete(item);
                    return;
                }
            }
        };
        const context = {
            name,
            version: entry.definition.version,
            permissions: entry.definition.permissions,
            logger: entry.logger,
            sock: guardedSock,
            signal: entry.abort.signal,
            storage: new Map(),
            on: listen,
            off: unlisten,
            setTimeout: timer('setTimeout', clearTimeout),
            setInterval: timer('setInterval', clearInterval),
            clearTimeout: clearTimer,
            clearInterval: clearTimer,
            /** Share an API with other plugins and the app: sock.plugins.api(name). */
            expose: api => {
                ensureActive('expose()');
                if (!api || (typeof api !== 'object' && typeof api !== 'function')) throw new Rift('INVALID_ARGUMENT', `Plugin "${name}": expose() needs an object or function`, { operation: 'ctx.expose', field: 'api' });
                entry.api = api;
                return api;
            },
            /** The API a dependency exposed. Only declared dependencies are reachable. */
            use: dep => {
                if (!entry.definition.dependencies.includes(dep)) throw new Rift('PLUGIN_PERMISSION_DENIED', `Plugin "${name}" must list "${dep}" in dependencies to use it`, { operation: 'createPluginHost' });
                const target = records.get(dep);
                if (!target || target.status !== 'ready') throw new Rift('PLUGIN_NOT_READY', `Plugin "${name}": dependency "${dep}" is not ready`, { operation: 'createPluginHost' });
                return target.api;
            },
            /** Add a sendAdvancedMessage type, removed again when the plugin is destroyed. */
            registerMessageType: (type, build) => {
                ensureActive('registerMessageType()');
                if (!sock.messageCompat) throw new Rift('NOT_SUPPORTED', 'This socket has no message compatibility layer', { operation: 'createPluginHost' });
                sock.messageCompat.registerType(type, build);
                resources.messageTypes.add(type);
            }
        };
        return Object.freeze(context);
    };

    const release = entry => {
        entry.abort.abort();
        for (const off of [...entry.resources.listeners]) off();
        for (const { handle, clear } of entry.resources.timers) clear(handle);
        entry.resources.timers.clear();
        for (const type of entry.resources.messageTypes) sock.messageCompat?.unregisterType?.(type);
        entry.resources.messageTypes.clear();
    };

    const runHook = async (entry, hook, ...args) => {
        const fn = entry.definition[hook];
        if (!fn) return;
        try {
            await withTimeout(Promise.resolve().then(() => fn.call(entry.definition, ...args)), entry.definition.timeoutMs, `${hook}`);
        }
        catch (error) {
            record(entry.definition.name, hook, error);
        }
    };

    const fail = (entry, error) => {
        entry.status = 'failed';
        entry.failure = describeError(error);
        entry.api = undefined;
        release(entry);
    };

    const start = async entry => {
        const { definition } = entry;
        for (const dep of definition.dependencies) {
            const target = records.get(dep);
            if (target?.initPromise) await target.initPromise;
            if (!target || target.status !== 'ready') {
                const reason = new Rift('PLUGIN_DEPENDENCY_FAILED', target ? `dependency "${dep}" is ${target.status}` : `missing dependency "${dep}"`, { operation: 'createPluginHost' });
                record(definition.name, 'initialize', reason);
                fail(entry, reason);
                return entry;
            }
        }
        const refusal = policyRefusal(definition);
        if (refusal) {
            const reason = new Rift('PLUGIN_PERMISSION_DENIED', refusal, { operation: 'createPluginHost' });
            record(definition.name, 'initialize', reason);
            fail(entry, reason);
            return entry;
        }
        if (definition.permissions.length) {
            entry.logger.warn?.({ plugin: definition.name, permissions: definition.permissions }, `plugin ${definition.name} granted ${definition.permissions.join(', ')}`);
        }
        entry.status = 'initializing';
        try {
            await withTimeout(Promise.resolve().then(() => definition.initialize(entry.context.sock, entry.context)), definition.timeoutMs, 'initialize');
        }
        catch (error) {
            record(definition.name, 'initialize', error);
            fail(entry, error);
            return entry;
        }
        if (entry.status !== 'initializing') return entry;
        entry.status = 'ready';
        entry.readyAt = Date.now();
        if (connected && !destroyed) await runHook(entry, 'onConnect', entry.context.sock, entry.context);
        return entry;
    };

    const add = definition => {
        if (destroyed) throw new Rift('SOCKET_DESTROYED', 'The socket is destroyed; plugins cannot be added', { operation: 'createPluginHost' });
        const existing = records.get(definition.name);
        if (existing && existing.status !== 'failed' && existing.status !== 'destroyed') {
            throw new Rift('PLUGIN_CONFLICT', `Plugin "${definition.name}" is already running on this socket`, { operation: 'createPluginHost' });
        }
        const entry = {
            definition,
            status: 'pending',
            api: undefined,
            errors: [],
            failure: undefined,
            readyAt: undefined,
            logger: log.child ? log.child({ plugin: definition.name }) : log,
            abort: new AbortController(),
            resources: { listeners: new Set(), timers: new Set(), messageTypes: new Set() }
        };
        entry.context = createContext(entry);
        records.set(definition.name, entry);
        return entry;
    };

    const info = entry => ({
        name: entry.definition.name,
        version: entry.definition.version,
        status: entry.status,
        dependencies: [...entry.definition.dependencies],
        permissions: [...entry.definition.permissions],
        hasApi: entry.api !== undefined,
        readyAt: entry.readyAt,
        failure: entry.failure,
        errors: entry.errors.map(e => ({ ...e })),
        listeners: entry.resources.listeners.size,
        timers: entry.resources.timers.size
    });

    const teardown = async entry => {
        if (entry.status === 'destroyed') return;
        const wasReady = entry.status === 'ready';
        if (entry.initPromise && entry.status === 'initializing') await entry.initPromise.catch(() => { });
        if (wasReady || entry.status === 'ready') await runHook(entry, 'destroy', entry.context);
        release(entry);
        entry.status = 'destroyed';
    };

    const dependentsOf = name => [...records.values()]
        .filter(e => e.status !== 'destroyed' && e.status !== 'failed' && e.definition.dependencies.includes(name))
        .map(e => e.definition.name);

    const startAll = definitions => {
        const { order, problems } = resolveOrder(definitions);
        const entries = [];
        for (const definition of definitions) {
            const entry = add(definition);
            entries.push(entry);
            if (problems.has(definition.name)) {
                const error = new Rift('INVALID_ARGUMENT', problems.get(definition.name), { operation: 'startAll' });
                record(definition.name, 'initialize', error);
                fail(entry, error);
            }
        }
        for (const definition of order) {
            const entry = records.get(definition.name);
            entry.initPromise = start(entry);
        }
        return Promise.all(entries.map(e => e.initPromise ?? e));
    };

    // connection lifecycle
    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
        if (connection === 'open' && !connected) {
            connected = true;
            for (const entry of records.values()) {
                if (entry.status === 'ready') runHook(entry, 'onConnect', entry.context.sock, entry.context);
            }
        }
        else if (connection === 'close' && connected) {
            connected = false;
            for (const entry of records.values()) {
                if (entry.status === 'ready') runHook(entry, 'onDisconnect', entry.context, { error: lastDisconnect?.error, date: lastDisconnect?.date });
            }
        }
    });

    const destroyAll = async () => {
        if (destroyed) return;
        destroyed = true;
        for (const entry of [...records.values()].reverse()) await teardown(entry);
    };
    if (typeof sock.registerSocketEndHandler === 'function') sock.registerSocketEndHandler(() => destroyAll());

    // global plugins first; a plugin passed to this socket replaces a global one with the same name
    const initial = new Map(useGlobal ? registry : []);
    const local = new Set();
    for (const plugin of plugins) {
        const definition = definePlugin(plugin);
        if (local.has(definition.name)) throw new Rift('PLUGIN_CONFLICT', `Plugin "${definition.name}" is listed twice`, { operation: 'createPluginHost' });
        local.add(definition.name);
        initial.set(definition.name, definition);
    }

    let readyPromise;
    const publicHost = Object.freeze({
        /** Resolves with every plugin's info once those present at creation finished initializing (or failed). */
        get ready() {
            return readyPromise;
        },
        /** Add a plugin to this socket now. Resolves with its info (status 'ready' or 'failed'). */
        use: async plugin => {
            const entry = add(definePlugin(plugin));
            entry.initPromise = start(entry);
            await entry.initPromise;
            return info(entry);
        },
        /** Destroy one plugin on this socket. Refuses while other running plugins depend on it. */
        remove: async name => {
            const entry = records.get(name);
            if (!entry) return false;
            const dependents = dependentsOf(name);
            if (dependents.length) throw new Rift('PLUGIN_CONFLICT', `Plugin "${name}" is needed by: ${dependents.join(', ')}. Remove them first.`, { operation: 'createPluginHost' });
            await teardown(entry);
            records.delete(name);
            return true;
        },
        has: name => records.has(name),
        get: name => (records.has(name) ? info(records.get(name)) : undefined),
        /** The API a plugin shared with ctx.expose(). */
        api: name => {
            const entry = records.get(name);
            return entry && entry.status === 'ready' ? entry.api : undefined;
        },
        list: () => [...records.values()].map(info),
        /** Destroy every plugin on this socket (also runs when the socket is destroyed). */
        destroy: destroyAll
    });
    readyPromise = startAll([...initial.values()]).then(() => publicHost.list());
    return publicHost;
};
