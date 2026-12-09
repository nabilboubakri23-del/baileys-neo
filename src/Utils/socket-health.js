// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Socket Health Monitor.
 *
 * Watches a socket from the outside, without changing how it connects:
 *   - disconnects, with the reason, who closed it and how long the connection lasted
 *   - transport stalls: the connection reports open but no data arrives from the server
 *   - event stalls (optional): no application events (messages, chats, ...) for too long
 *   - latency: an active ping probe with last / average / p95 / min / max
 *   - reconnect storms: too many reconnect attempts inside a time window
 *   - a bounded log of socket errors (transport errors, disconnects, failed probes)
 *
 * The monitor derives one health status (healthy, degraded, unhealthy, offline, stopped),
 * emits `status`, `issue`, `resolved`, `latency`, `disconnect` and `error` events, and
 * returns a plain `snapshot()` for dashboards and health endpoints.
 */
import { Rift } from '../Rift/index.js';
import { EventEmitter } from 'node:events';
import { S_WHATSAPP_NET } from '../WABinary/index.js';

export const SOCKET_HEALTH_STATUSES = Object.freeze(['healthy', 'degraded', 'unhealthy', 'offline', 'stopped']);
export const SOCKET_HEALTH_ISSUES = Object.freeze(['transport-stall', 'event-stall', 'high-latency', 'ping-failure', 'reconnect-storm']);

/** Issues that make the socket unusable; the rest only degrade it. */
const CRITICAL_ISSUES = new Set(['transport-stall', 'reconnect-storm']);

/** Events that describe the connection itself rather than account activity. */
const CONNECTION_EVENTS = new Set(['connection.update', 'creds.update']);

const DISCONNECT_REASONS = {
    401: 'loggedOut',
    403: 'forbidden',
    408: 'connectionLost',
    411: 'multideviceMismatch',
    428: 'connectionClosed',
    440: 'connectionReplaced',
    500: 'badSession',
    503: 'unavailableService',
    515: 'restartRequired'
};

export const DEFAULT_SOCKET_HEALTH_OPTIONS = Object.freeze({
    /** How often the monitor re-evaluates stalls and health. */
    checkIntervalMs: 5000,
    /** Active latency probe interval; 0 turns the probe off. */
    pingIntervalMs: 30000,
    pingTimeoutMs: 10000,
    /** Consecutive failed probes before `ping-failure` is raised. */
    pingFailureThreshold: 2,
    /** Average latency above this raises `high-latency`. */
    latencyWarnMs: 2000,
    /** Latency samples kept for the statistics. */
    latencySampleSize: 20,
    /** No inbound data for this long while open raises `transport-stall`. */
    transportStallMs: 75000,
    /** No application events for this long while open raises `event-stall`; 0 turns it off. */
    eventStallMs: 0,
    /** More than `reconnectStormThreshold` reconnects within this window raises `reconnect-storm`. */
    reconnectWindowMs: 5 * 60000,
    reconnectStormThreshold: 5,
    /** Socket errors and disconnects kept in memory. */
    maxErrors: 50,
    maxDisconnects: 20
});

const positiveNumber = (name, value, allowZero = false) => {
    if (!(Number.isFinite(value) && (allowZero ? value >= 0 : value > 0))) {
        throw new Rift('INVALID_ARGUMENT', `${name} must be a ${allowZero ? 'non-negative' : 'positive'} number`, { operation: 'createSocketHealthMonitor', field: name });
    }
};

const describeError = error => ({
    message: error?.message ?? String(error),
    statusCode: error?.statusCode ?? error?.status,
    code: error?.code
});

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

/**
 * Attach a health monitor to a Baileys-Neo socket.
 *
 * @param {object} sock    a socket from makeWASocket
 * @param {object} options see DEFAULT_SOCKET_HEALTH_OPTIONS, plus `logger`, `now` and `autoStart`
 */
export const createSocketHealthMonitor = (sock, options = {}) => {
    if (!sock?.ev || typeof sock.ev.on !== 'function') {
        throw new Rift('INVALID_ARGUMENT', 'createSocketHealthMonitor requires a socket with an event emitter (sock.ev)', { operation: 'createSocketHealthMonitor' });
    }
    const { logger = sock.logger, now = Date.now, autoStart = true, ...overrides } = options;
    for (const key of Object.keys(overrides)) {
        if (!(key in DEFAULT_SOCKET_HEALTH_OPTIONS)) throw new Rift('INVALID_ARGUMENT', `Unknown socket health option: ${key}`, { operation: 'createSocketHealthMonitor' });
    }
    const config = { ...DEFAULT_SOCKET_HEALTH_OPTIONS, ...overrides };
    positiveNumber('checkIntervalMs', config.checkIntervalMs);
    positiveNumber('pingIntervalMs', config.pingIntervalMs, true);
    positiveNumber('pingTimeoutMs', config.pingTimeoutMs);
    positiveNumber('pingFailureThreshold', config.pingFailureThreshold);
    positiveNumber('latencyWarnMs', config.latencyWarnMs);
    positiveNumber('latencySampleSize', config.latencySampleSize);
    positiveNumber('transportStallMs', config.transportStallMs);
    positiveNumber('eventStallMs', config.eventStallMs, true);
    positiveNumber('reconnectWindowMs', config.reconnectWindowMs);
    positiveNumber('reconnectStormThreshold', config.reconnectStormThreshold);
    positiveNumber('maxErrors', config.maxErrors);
    positiveNumber('maxDisconnects', config.maxDisconnects);

    const emitter = new EventEmitter();
    const startedAt = now();
    const state = {
        running: false,
        status: 'offline',
        statusSince: startedAt,
        connection: sock.getStatus?.() === 'open' ? 'open' : 'close',
        openedAt: undefined,
        lastFrameAt: undefined,
        lastEventAt: undefined,
        latencies: [],
        lastLatencyMs: undefined,
        consecutivePingFailures: 0,
        pingInFlight: false,
        reconnectTimes: [],
        totalReconnects: 0,
        sawClose: false,
        errors: [],
        disconnects: [],
        issues: new Map()
    };
    if (state.connection === 'open') {
        state.openedAt = startedAt;
        state.lastFrameAt = startedAt;
        state.lastEventAt = startedAt;
    }

    const safeEmit = (event, payload) => {
        // A listener error must never break the socket the monitor is watching.
        try {
            emitter.emit(event, payload);
        }
        catch (error) {
            logger?.warn?.({ err: error, event }, 'socket health listener threw');
        }
    };

    const pushBounded = (list, item, max) => {
        list.push(item);
        if (list.length > max) list.splice(0, list.length - max);
    };

    const recordError = (source, error, extra = {}) => {
        const entry = { at: now(), source, ...describeError(error), ...extra };
        pushBounded(state.errors, entry, config.maxErrors);
        logger?.warn?.({ source, err: entry.message, statusCode: entry.statusCode }, 'socket health: error recorded');
        safeEmit('error', entry);
        return entry;
    };

    const raise = (type, details = {}) => {
        const existing = state.issues.get(type);
        if (existing) {
            existing.details = details;
            return;
        }
        const issue = { type, since: now(), severity: CRITICAL_ISSUES.has(type) ? 'critical' : 'warning', details };
        state.issues.set(type, issue);
        logger?.warn?.({ issue: type, details }, 'socket health: issue raised');
        safeEmit('issue', { ...issue });
    };

    const resolve = type => {
        const issue = state.issues.get(type);
        if (!issue) return;
        state.issues.delete(type);
        const resolved = { ...issue, resolvedAt: now(), durationMs: now() - issue.since };
        logger?.info?.({ issue: type, durationMs: resolved.durationMs }, 'socket health: issue resolved');
        safeEmit('resolved', resolved);
    };

    const computeStatus = () => {
        if (!state.running) return 'stopped';
        if ([...state.issues.values()].some(issue => issue.severity === 'critical')) return 'unhealthy';
        if (state.connection !== 'open') return 'offline';
        if (state.issues.size) return 'degraded';
        return 'healthy';
    };

    const updateStatus = () => {
        const status = computeStatus();
        if (status === state.status) return;
        const previous = state.status;
        state.status = status;
        state.statusSince = now();
        safeEmit('status', { status, previous, at: state.statusSince, issues: [...state.issues.keys()] });
    };

    const latencyStats = () => {
        const samples = state.latencies;
        if (!samples.length) return { lastMs: undefined, avgMs: undefined, p95Ms: undefined, minMs: undefined, maxMs: undefined, samples: 0 };
        const sorted = [...samples].sort((a, b) => a - b);
        return {
            lastMs: state.lastLatencyMs,
            avgMs: Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length),
            p95Ms: percentile(sorted, 95),
            minMs: sorted[0],
            maxMs: sorted[sorted.length - 1],
            samples: samples.length
        };
    };

    const reconnectsInWindow = () => {
        const cutoff = now() - config.reconnectWindowMs;
        state.reconnectTimes = state.reconnectTimes.filter(time => time >= cutoff);
        return state.reconnectTimes.length;
    };

    /** Re-evaluate every time-based rule. Runs on the check timer; callable directly. */
    const check = () => {
        const at = now();
        if (state.connection === 'open') {
            const silentFor = at - (state.lastFrameAt ?? state.openedAt ?? at);
            if (silentFor >= config.transportStallMs) raise('transport-stall', { silentForMs: silentFor });
            else resolve('transport-stall');
            if (config.eventStallMs) {
                const quietFor = at - (state.lastEventAt ?? state.openedAt ?? at);
                if (quietFor >= config.eventStallMs) raise('event-stall', { quietForMs: quietFor });
                else resolve('event-stall');
            }
        }
        else {
            // While offline there is nothing to stall; the disconnect is the signal.
            resolve('transport-stall');
            resolve('event-stall');
        }
        const recent = reconnectsInWindow();
        if (recent > config.reconnectStormThreshold) raise('reconnect-storm', { reconnects: recent, windowMs: config.reconnectWindowMs });
        else resolve('reconnect-storm');
        updateStatus();
        return snapshot();
    };

    const recordLatency = latencyMs => {
        state.lastLatencyMs = latencyMs;
        pushBounded(state.latencies, latencyMs, config.latencySampleSize);
        const stats = latencyStats();
        safeEmit('latency', { latencyMs, ...stats });
        if (stats.avgMs > config.latencyWarnMs) raise('high-latency', { avgMs: stats.avgMs, warnMs: config.latencyWarnMs });
        else resolve('high-latency');
    };

    /** Send one ping to the server and record its round trip. Resolves with the latency in ms. */
    const ping = async () => {
        if (typeof sock.query !== 'function') throw new Rift('NOT_SUPPORTED', 'This socket does not support queries', { operation: 'createSocketHealthMonitor' });
        if (state.connection !== 'open') throw new Rift('CONNECTION_CLOSED', 'Socket is not open', { operation: 'createSocketHealthMonitor' });
        const started = now();
        try {
            await sock.query({
                tag: 'iq',
                attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'w:p' },
                content: [{ tag: 'ping', attrs: {} }]
            }, config.pingTimeoutMs);
            const latencyMs = Math.max(0, now() - started);
            state.consecutivePingFailures = 0;
            resolve('ping-failure');
            recordLatency(latencyMs);
            updateStatus();
            return latencyMs;
        }
        catch (error) {
            state.consecutivePingFailures += 1;
            recordError('ping', error, { attempt: state.consecutivePingFailures });
            if (state.consecutivePingFailures >= config.pingFailureThreshold) {
                raise('ping-failure', { consecutiveFailures: state.consecutivePingFailures });
            }
            updateStatus();
            throw error;
        }
    };

    const runScheduledPing = async () => {
        if (state.pingInFlight || state.connection !== 'open') return;
        state.pingInFlight = true;
        try {
            await ping();
        }
        catch {
            // already recorded by ping()
        }
        finally {
            state.pingInFlight = false;
        }
    };

    const onConnectionUpdate = update => {
        const { connection, lastDisconnect } = update || {};
        if (!connection || connection === state.connection) return;
        const at = now();
        if (connection === 'connecting') {
            // A new attempt after a close is a reconnect; the very first connect is not.
            if (state.sawClose) {
                state.totalReconnects += 1;
                state.reconnectTimes.push(at);
            }
        }
        else if (connection === 'open') {
            state.openedAt = at;
            state.lastFrameAt = at;
            state.lastEventAt = at;
            state.consecutivePingFailures = 0;
            resolve('ping-failure');
        }
        else if (connection === 'close') {
            state.sawClose = true;
            const error = lastDisconnect?.error;
            const statusCode = error?.statusCode;
            const disconnect = {
                at,
                statusCode,
                reason: DISCONNECT_REASONS[statusCode] ?? (statusCode ? 'unknown' : 'closed'),
                initiatedBy: lastDisconnect?.initiatedBy,
                message: error?.message,
                connectedForMs: state.openedAt !== undefined && state.connection === 'open' ? at - state.openedAt : undefined
            };
            pushBounded(state.disconnects, disconnect, config.maxDisconnects);
            if (error && disconnect.initiatedBy !== 'local') recordError('disconnect', error, { reason: disconnect.reason });
            safeEmit('disconnect', disconnect);
        }
        state.connection = connection;
        check();
    };

    const onEventBatch = events => {
        if (Object.keys(events || {}).some(name => !CONNECTION_EVENTS.has(name))) {
            state.lastEventAt = now();
            if (state.issues.has('event-stall')) check();
        }
    };

    const onTransportData = () => {
        state.lastFrameAt = now();
        if (state.issues.has('transport-stall')) check();
    };

    const onTransportError = error => recordError('transport', error);

    let checkTimer;
    let pingTimer;
    let detachEvents;

    const start = () => {
        if (state.running) return monitor;
        state.running = true;
        sock.ev.on('connection.update', onConnectionUpdate);
        detachEvents = typeof sock.ev.process === 'function' ? sock.ev.process(onEventBatch) : undefined;
        sock.ws?.on?.('message', onTransportData);
        sock.ws?.on?.('error', onTransportError);
        checkTimer = setInterval(check, config.checkIntervalMs);
        checkTimer.unref?.();
        if (config.pingIntervalMs) {
            pingTimer = setInterval(runScheduledPing, config.pingIntervalMs);
            pingTimer.unref?.();
        }
        check();
        return monitor;
    };

    const stop = () => {
        if (!state.running) return monitor;
        state.running = false;
        clearInterval(checkTimer);
        clearInterval(pingTimer);
        sock.ev.off?.('connection.update', onConnectionUpdate);
        detachEvents?.();
        sock.ws?.off?.('message', onTransportData);
        sock.ws?.off?.('error', onTransportError);
        updateStatus();
        return monitor;
    };

    /** A plain, JSON-safe view of the socket's health. */
    const snapshot = () => {
        const at = now();
        return {
            status: state.status,
            statusSince: state.statusSince,
            connection: state.connection,
            uptimeMs: state.connection === 'open' && state.openedAt !== undefined ? at - state.openedAt : 0,
            lastFrameAt: state.lastFrameAt,
            lastEventAt: state.lastEventAt,
            latency: latencyStats(),
            reconnects: { total: state.totalReconnects, inWindow: reconnectsInWindow(), windowMs: config.reconnectWindowMs },
            issues: [...state.issues.values()].map(issue => ({ ...issue })),
            disconnects: state.disconnects.map(entry => ({ ...entry })),
            errors: state.errors.map(entry => ({ ...entry }))
        };
    };

    const monitor = {
        start,
        stop,
        check,
        ping,
        snapshot,
        /** Current health status. */
        get status() {
            return state.status;
        },
        /** True when the socket is open and no issue is active. */
        isHealthy: () => state.status === 'healthy',
        on: (event, listener) => (emitter.on(event, listener), monitor),
        once: (event, listener) => (emitter.once(event, listener), monitor),
        off: (event, listener) => (emitter.off(event, listener), monitor),
        /** Forget errors, disconnects, latency samples and reconnect counters. */
        reset: () => {
            state.errors.length = 0;
            state.disconnects.length = 0;
            state.latencies.length = 0;
            state.lastLatencyMs = undefined;
            state.reconnectTimes.length = 0;
            state.totalReconnects = 0;
            return monitor;
        }
    };

    if (autoStart) start();
    return monitor;
};
