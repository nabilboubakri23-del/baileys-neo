// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Utils/history-chunk-queue.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md),
// redesigned by NABIL (NEO): bounded queue with backpressure, download concurrency, ordered apply per
// sync type, retries for retryable download errors only, dedupe by id and file, Rift errors, events, stats.
/**
 * History-sync chunk queue.
 *
 * After pairing, the phone sends the account's history as a run of history-sync notifications, each
 * one a compressed, encrypted file to download (or, for the first one, an inline payload). Processed
 * as they arrive, several notifications can download at once and finish out of order, each decoded
 * chunk sits in memory until it is emitted, a redelivered notification is applied twice, and one
 * failed download (a CDN hiccup) loses the chunk for good.
 *
 * This queue puts every chunk through the same pipeline:
 *
 *   1. dedupe: a chunk already applied (same message id, or the same file under another id) or already
 *      in the queue is not processed twice;
 *   2. backpressure: at most `maxQueued` chunks are held at once; `enqueue` waits for room;
 *   3. download: at most `concurrency` downloads at a time, retried with exponential backoff when the
 *      error is retryable (a network error, a 5xx, a timeout), never when it cannot succeed (an expired
 *      or rejected file, a corrupt payload);
 *   4. apply: one chunk at a time, and for the ordered sync types (bootstrap, recent, full) in
 *      `chunkOrder` among the chunks of that type the queue holds, so `messaging-history.set` keeps
 *      the order the phone meant even when downloads finish out of order.
 *
 * The apply step never retries: it emits events, and emitting twice would duplicate history.
 */
import { createHash } from 'crypto';
import { Rift } from '../Rift/index.js';

/** Every status a chunk can report, in the order a chunk moves through them. */
export const HISTORY_CHUNK_STATUSES = Object.freeze(['queued', 'downloading', 'retrying', 'waiting', 'applying', 'applied', 'duplicate', 'failed', 'cancelled']);

/** `proto.HistorySync.HistorySyncType` values whose chunks are applied in `chunkOrder`: INITIAL_BOOTSTRAP, FULL, RECENT. */
const ORDERED_SYNC_TYPES = Object.freeze([0, 2, 3]);

export const DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS = Object.freeze({
    concurrency: 1,
    maxQueued: 16,
    maxRetries: 2,
    retryDelayMs: 1_000,
    maxRetryDelayMs: 30_000,
    downloadTimeoutMs: 0,
    rememberCompleted: 500,
    maxOrderWaitMs: 60_000,
    orderedSyncTypes: ORDERED_SYNC_TYPES
});

const OPERATION = 'makeHistoryChunkQueue';
const OPTION_KEYS = new Set([...Object.keys(DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS), 'download', 'isRetryable', 'onEvent', 'logger']);
const NOT_RETRYABLE_STATUS = new Set([400, 401, 403, 404, 410, 413, 422]);
/**
 * Error codes of a transient network failure, as Node.js and undici (behind `fetch`) set them. `fetch`
 * throws `TypeError: fetch failed` with the network error as its `cause`, so the cause chain is read.
 */
const TRANSIENT_NETWORK_CODES = new Set([
    'ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN',
    'UND_ERR_SOCKET', 'UND_ERR_CLOSED', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'ERR_STREAM_PREMATURE_CLOSE'
]);
/** How deep the cause chain of a download error is read. */
const MAX_CAUSE_DEPTH = 5;
const hasTransientNetworkCause = (error) => {
    let current = error;
    for (let depth = 0; depth <= MAX_CAUSE_DEPTH && current && typeof current === 'object'; depth += 1) {
        if (typeof current.code === 'string' && TRANSIENT_NETWORK_CODES.has(current.code)) return true;
        const errno = current.data?.errno;
        if (typeof errno === 'string' && TRANSIENT_NETWORK_CODES.has(errno)) return true;
        current = current.cause;
    }
    return false;
};
const NOOP_LOGGER = Object.freeze({ trace() { }, debug() { }, info() { }, warn() { }, error() { } });

/**
 * Whether a failed history download can succeed when tried again: network errors, timeouts, 5xx and
 * 429 can; a rejected, expired or missing file, a failed integrity check and a corrupt payload cannot.
 */
export const isRetryableHistoryError = (error) => {
    if (error === undefined || error === null) return false;
    const rift = Rift.from(error);
    if (rift.is('MEDIA_URL_REJECTED', 'MEDIA_INTEGRITY_FAILED', 'INVALID_ARGUMENT', 'CANCELLED')) return false;
    if (NOT_RETRYABLE_STATUS.has(rift.statusCode)) return false;
    if (rift.is('CONNECTION_LOST', 'TIMED_OUT', 'RATE_LIMITED', 'HTTP_ERROR', 'SERVER_UNAVAILABLE')) return true;
    // Baileys-Neo (NABIL): a dropped connection reaches here as `TypeError: fetch failed` (cause
    // ECONNRESET, UND_ERR_SOCKET ...) or a stream error mid-download; both can succeed when tried again.
    if (hasTransientNetworkCause(error)) return true;
    if (rift.is('MEDIA_DOWNLOAD_FAILED')) return rift.statusCode >= 500 || rift.statusCode === 408 || rift.statusCode === 429;
    return rift.retryable === true && rift.category !== 'internal';
};

const assertOption = (condition, field, message) => {
    if (!condition) throw new Rift('INVALID_ARGUMENT', `${OPERATION}: ${message}`, { operation: OPERATION, field });
};

const intOption = (options, field, min) => {
    const value = options[field] ?? DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS[field];
    assertOption(Number.isInteger(value) && value >= min, field, `"${field}" must be an integer of at least ${min}, got ${String(value)}`);
    return value;
};

const normalizeOptions = (options) => {
    const opts = options ?? {};
    assertOption(typeof opts === 'object' && !Array.isArray(opts), 'options', '"options" must be an object');
    for (const key of Object.keys(opts)) assertOption(OPTION_KEYS.has(key), 'options', `unknown option "${key}"`);
    assertOption(typeof opts.download === 'function', 'download', '"download(notification)" must be a function');
    for (const field of ['isRetryable', 'onEvent']) {
        assertOption(opts[field] === undefined || typeof opts[field] === 'function', field, `"${field}" must be a function`);
    }
    const ordered = opts.orderedSyncTypes ?? DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS.orderedSyncTypes;
    assertOption(Array.isArray(ordered) && ordered.every((type) => Number.isInteger(type) && type >= 0), 'orderedSyncTypes', '"orderedSyncTypes" must be an array of HistorySyncType numbers');
    const normalized = {
        download: opts.download,
        isRetryable: opts.isRetryable ?? isRetryableHistoryError,
        onEvent: opts.onEvent,
        logger: opts.logger ?? NOOP_LOGGER,
        concurrency: intOption(opts, 'concurrency', 1),
        maxQueued: intOption(opts, 'maxQueued', 1),
        maxRetries: intOption(opts, 'maxRetries', 0),
        retryDelayMs: intOption(opts, 'retryDelayMs', 0),
        maxRetryDelayMs: intOption(opts, 'maxRetryDelayMs', 0),
        downloadTimeoutMs: intOption(opts, 'downloadTimeoutMs', 0),
        rememberCompleted: intOption(opts, 'rememberCompleted', 0),
        maxOrderWaitMs: intOption(opts, 'maxOrderWaitMs', 0),
        orderedSyncTypes: new Set(ordered)
    };
    assertOption(normalized.maxRetryDelayMs >= normalized.retryDelayMs, 'maxRetryDelayMs', '"maxRetryDelayMs" must not be below "retryDelayMs"');
    return normalized;
};

const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

const bytesOf = (value) => (value && typeof value.length === 'number' && value.length > 0 ? Buffer.from(value) : null);

/** The file a notification points at, so the same file under another message id is recognised. */
const fingerprintOf = (notification) => {
    const enc = bytesOf(notification.fileEncSha256);
    if (enc) return `enc:${enc.toString('base64')}`;
    const plain = bytesOf(notification.fileSha256);
    if (plain) return `sha:${plain.toString('base64')}`;
    const inline = bytesOf(notification.initialHistBootstrapInlinePayload);
    if (inline) return `inline:${createHash('sha256').update(inline).digest('base64')}`;
    return undefined;
};

const numberOr = (value, fallback) => {
    const number = typeof value === 'number' ? value : typeof value?.toNumber === 'function' ? value.toNumber() : Number(value);
    return Number.isFinite(number) ? number : fallback;
};

/**
 * A history-sync chunk queue. `options.download(notification)` downloads and decodes one
 * notification (`downloadAndProcessHistorySyncNotification` in a socket); each chunk brings its own
 * `apply(data, chunk)`.
 */
export const makeHistoryChunkQueue = (options) => {
    const opts = normalizeOptions(options);
    const { logger } = opts;
    /** Chunks the queue holds, by internal sequence number, in arrival order. */
    const chunks = new Map();
    const byKey = new Map();
    /** Dedupe keys of applied chunks (message id and file) to the id of the chunk that had them. */
    const completed = new Map();
    /** The keys of each remembered applied chunk, oldest first; at most `rememberCompleted` chunks. */
    const completedChunks = [];
    /** Producers waiting for room. */
    const waiters = [];
    const idleWaiters = [];
    const lastApplied = new Map();
    let seq = 0;
    /** Slots handed to woken producers that have not taken them yet, so a newcomer cannot jump the line. */
    let reserved = 0;
    let downloading = 0;
    let applying = false;
    let stopped = false;
    const counters = { enqueued: 0, applied: 0, duplicates: 0, failed: 0, cancelled: 0, retries: 0, gaps: 0, orderTimeouts: 0, maxHeld: 0 };

    const emit = (chunk, status, extra = {}) => {
        if (!opts.onEvent) return;
        const event = {
            id: chunk.id,
            syncType: chunk.syncType,
            chunkOrder: chunk.chunkOrder,
            progress: chunk.progress,
            status,
            attempt: chunk.attempt,
            pending: chunks.size,
            ...extra
        };
        try {
            opts.onEvent(event);
        }
        catch (err) {
            logger.warn({ err, status, id: chunk.id }, 'history chunk queue: onEvent threw');
        }
    };

    const isOrdered = (chunk) => opts.orderedSyncTypes.has(chunk.syncType);
    /** Whether `a` comes before `b` in their sync type's apply order. */
    const before = (a, b) => (a.chunkOrder !== b.chunkOrder ? a.chunkOrder < b.chunkOrder : a.seq < b.seq);
    /**
     * An ordered chunk applies only when no chunk of its type that comes first is still held. A chunk
     * that waited longer than `maxOrderWaitMs` for one (a download that hangs) applies anyway, so an
     * earlier chunk can never hold back the ones after it for good. A chunk that never arrived is not
     * held, so a gap in `chunkOrder` never blocks anything.
     */
    const isHeadOfLane = (chunk) => {
        if (!isOrdered(chunk) || chunk.orderWaitExpired) return true;
        for (const other of chunks.values()) {
            if (other !== chunk && other.syncType === chunk.syncType && before(other, chunk)) return false;
        }
        return true;
    };

    const keysOf = (chunk) => [chunk.id && `id:${chunk.id}`, chunk.fingerprint].filter(Boolean);
    /** Remembers an applied chunk's keys; the bound counts chunks, not keys (a chunk has up to two). */
    const remember = (chunk) => {
        if (opts.rememberCompleted === 0) return;
        const keys = keysOf(chunk);
        if (keys.length === 0) return;
        const owner = chunk.id ?? keys[0];
        for (const key of keys) completed.set(key, owner);
        completedChunks.push({ keys, owner });
        while (completedChunks.length > opts.rememberCompleted) {
            const oldest = completedChunks.shift();
            // a key a newer chunk took over stays remembered for that chunk
            for (const key of oldest.keys) if (completed.get(key) === oldest.owner) completed.delete(key);
        }
    };

    /** Hands a free slot to the producer that has waited longest. */
    const wake = () => {
        if (waiters.length && chunks.size + reserved < opts.maxQueued) {
            reserved += 1;
            waiters.shift().resolve();
        }
    };

    const release = (chunk) => {
        if (!chunks.delete(chunk.seq)) return false;
        for (const key of keysOf(chunk)) if (byKey.get(key) === chunk) byKey.delete(key);
        chunk.data = undefined;
        if (chunk.timer) clearTimeout(chunk.timer);
        chunk.timer = undefined;
        if (chunk.orderTimer) clearTimeout(chunk.orderTimer);
        chunk.orderTimer = undefined;
        wake();
        return true;
    };

    /** Idle: nothing held, nothing applying, and (until stopped) no download running; a download dropped by stop() does not count. */
    const isIdle = () => chunks.size === 0 && !applying && (stopped || downloading === 0);
    const checkIdle = () => {
        if (!isIdle()) return;
        while (idleWaiters.length) idleWaiters.shift()();
    };

    const fail = (chunk, error) => {
        if (!release(chunk)) return;
        counters.failed += 1;
        logger.warn({ err: error, id: chunk.id, syncType: chunk.syncType, chunkOrder: chunk.chunkOrder, attempts: chunk.attempt }, 'history chunk failed');
        emit(chunk, 'failed', { error });
        chunk.done.reject(error);
    };

    const download = async (chunk) => {
        if (opts.downloadTimeoutMs === 0) return opts.download(chunk.notification);
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Rift('TIMED_OUT', `history chunk download took longer than ${opts.downloadTimeoutMs} ms`, { operation: 'downloadHistoryChunk', data: { id: chunk.id } })), opts.downloadTimeoutMs);
        });
        try {
            return await Promise.race([opts.download(chunk.notification), timeout]);
        }
        finally {
            clearTimeout(timer);
        }
    };

    const startDownload = async (chunk) => {
        chunk.state = 'downloading';
        chunk.attempt += 1;
        downloading += 1;
        emit(chunk, 'downloading');
        try {
            const data = await download(chunk);
            if (chunk.state !== 'downloading') return; // cancelled by stop() while downloading
            chunk.data = data;
            chunk.state = 'waiting';
            if (!isHeadOfLane(chunk)) {
                emit(chunk, 'waiting');
                if (opts.maxOrderWaitMs > 0) {
                    chunk.orderTimer = setTimeout(() => {
                        chunk.orderTimer = undefined;
                        if (chunk.state !== 'waiting' || isHeadOfLane(chunk)) return;
                        chunk.orderWaitExpired = true;
                        counters.orderTimeouts += 1;
                        logger.warn({ id: chunk.id, syncType: chunk.syncType, chunkOrder: chunk.chunkOrder, waitedMs: opts.maxOrderWaitMs }, 'history chunk applied before an earlier chunk that is still held');
                        pump();
                    }, opts.maxOrderWaitMs);
                }
            }
        }
        catch (err) {
            if (chunk.state !== 'downloading') return; // cancelled by stop() while downloading
            const retryable = opts.isRetryable(err);
            if (retryable && chunk.attempt <= opts.maxRetries && !stopped) {
                const rift = Rift.from(err);
                const backoff = opts.retryDelayMs * 2 ** (chunk.attempt - 1);
                const delayMs = Math.min(opts.maxRetryDelayMs, Math.max(backoff, rift.retryAfter ?? 0));
                chunk.state = 'retrying';
                counters.retries += 1;
                logger.debug({ err, id: chunk.id, attempt: chunk.attempt, delayMs }, 'history chunk download failed, retrying');
                emit(chunk, 'retrying', { error: Rift.wrap(err, 'MEDIA_DOWNLOAD_FAILED', { operation: 'downloadHistoryChunk' }), delayMs });
                chunk.timer = setTimeout(() => {
                    chunk.timer = undefined;
                    if (chunk.state !== 'retrying') return;
                    chunk.state = 'queued';
                    pump();
                }, delayMs);
            }
            else {
                const error = Rift.wrap(err, 'MEDIA_DOWNLOAD_FAILED', 'history chunk download failed', { operation: 'downloadHistoryChunk' });
                error.data ??= { id: chunk.id, syncType: chunk.syncType, chunkOrder: chunk.chunkOrder, attempts: chunk.attempt };
                fail(chunk, error);
            }
        }
        finally {
            downloading -= 1;
            pump();
        }
    };

    const applyNext = async () => {
        if (applying) return;
        let next;
        for (const chunk of chunks.values()) {
            if (chunk.state === 'waiting' && isHeadOfLane(chunk)) {
                next = chunk;
                break;
            }
        }
        if (!next) return;
        applying = true;
        next.state = 'applying';
        emit(next, 'applying');
        try {
            if (isOrdered(next)) {
                const previous = lastApplied.get(next.syncType);
                if (previous !== undefined && next.chunkOrder > previous + 1) {
                    counters.gaps += 1;
                    logger.warn({ syncType: next.syncType, chunkOrder: next.chunkOrder, lastApplied: previous }, 'history chunk order gap');
                }
            }
            await next.apply(next.data, { id: next.id, syncType: next.syncType, chunkOrder: next.chunkOrder, progress: next.progress, attempt: next.attempt });
            if (next.state === 'applying') {
                if (isOrdered(next)) lastApplied.set(next.syncType, Math.max(lastApplied.get(next.syncType) ?? -1, next.chunkOrder));
                remember(next);
                release(next);
                counters.applied += 1;
                emit(next, 'applied');
                next.done.resolve({ id: next.id, status: 'applied', syncType: next.syncType, chunkOrder: next.chunkOrder, attempts: next.attempt });
            }
        }
        catch (err) {
            if (next.state === 'applying') fail(next, Rift.wrap(err, 'INTERNAL', { operation: 'applyHistoryChunk', data: { id: next.id, syncType: next.syncType, chunkOrder: next.chunkOrder } }));
        }
        finally {
            applying = false;
            pump();
        }
    };

    /**
     * Starts what can start: downloads up to `concurrency`, heads of their lane first, then the next
     * apply. Once stopped no download starts, but chunks stop() let finish are still applied.
     */
    function pump() {
        if (!stopped) {
            while (downloading < opts.concurrency) {
                let pick;
                for (const chunk of chunks.values()) {
                    if (chunk.state !== 'queued') continue;
                    if (isHeadOfLane(chunk)) {
                        pick = chunk;
                        break;
                    }
                    pick ??= chunk;
                }
                if (!pick) break;
                void startDownload(pick);
            }
        }
        void applyNext();
        checkIdle();
    }

    const validateChunk = (chunk) => {
        const invalid = (field, message) => new Rift('INVALID_ARGUMENT', `enqueue: ${message}`, { operation: 'enqueueHistoryChunk', field });
        if (!chunk || typeof chunk !== 'object') throw invalid('chunk', '"chunk" must be an object');
        if (!chunk.notification || typeof chunk.notification !== 'object') throw invalid('notification', '"notification" must be a HistorySyncNotification');
        if (typeof chunk.apply !== 'function') throw invalid('apply', '"apply(data, chunk)" must be a function');
        if (chunk.id !== undefined && chunk.id !== null && (typeof chunk.id !== 'string' || !chunk.id)) throw invalid('id', '"id" must be a non-empty string');
    };

    const duplicateOf = (keys) => {
        for (const key of keys) {
            if (completed.has(key)) return { applied: true, id: completed.get(key) };
            const held = byKey.get(key);
            if (held) return { held };
        }
        return null;
    };

    /**
     * Admits a chunk once there is room (backpressure) and returns its ticket: `{ id, done }`, where
     * `done` settles when the chunk is applied, recognised as a duplicate, fails or is cancelled.
     */
    const enqueue = async (input) => {
        validateChunk(input);
        if (stopped) throw new Rift('CANCELLED', 'enqueue: the history chunk queue is stopped', { operation: 'enqueueHistoryChunk' });
        const notification = input.notification;
        const chunk = {
            seq: ++seq,
            id: input.id ?? undefined,
            fingerprint: fingerprintOf(notification),
            syncType: numberOr(notification.syncType, -1),
            chunkOrder: numberOr(notification.chunkOrder, 0),
            progress: notification.progress === null || notification.progress === undefined ? undefined : numberOr(notification.progress, undefined),
            notification,
            apply: input.apply,
            attempt: 0,
            state: 'queued',
            data: undefined,
            timer: undefined,
            orderTimer: undefined,
            orderWaitExpired: false,
            done: deferred()
        };
        const duplicate = () => {
            const found = duplicateOf(keysOf(chunk));
            if (!found) return null;
            counters.duplicates += 1;
            logger.debug({ id: chunk.id, of: found.applied ? found.id : found.held.id }, 'duplicate history chunk ignored');
            emit(chunk, 'duplicate');
            if (found.held) return { id: chunk.id, done: found.held.done.promise };
            return { id: chunk.id, done: Promise.resolve({ id: chunk.id, status: 'duplicate', syncType: chunk.syncType, chunkOrder: chunk.chunkOrder, attempts: 0 }) };
        };
        const early = duplicate();
        if (early) return early;
        if (waiters.length || chunks.size + reserved >= opts.maxQueued) {
            const waiter = deferred();
            waiters.push(waiter);
            await waiter.promise; // rejected with CANCELLED by stop()
            reserved -= 1;
            // Baileys-Neo (NABIL): woken for a slot, then stop() ran before this producer took it; a chunk
            // admitted now would never download, and `done` would never settle.
            if (stopped) throw new Rift('CANCELLED', 'enqueue: the history chunk queue is stopped', { operation: 'enqueueHistoryChunk' });
            const late = duplicate(); // the same chunk may have been admitted while this one waited
            if (late) {
                wake(); // pass the slot on
                return late;
            }
        }
        chunks.set(chunk.seq, chunk);
        for (const key of keysOf(chunk)) byKey.set(key, chunk);
        counters.enqueued += 1;
        counters.maxHeld = Math.max(counters.maxHeld, chunks.size);
        chunk.done.promise.catch(() => { }); // a ticket nobody awaits must not raise an unhandled rejection
        emit(chunk, 'queued');
        pump();
        return { id: chunk.id, done: chunk.done.promise };
    };

    return {
        enqueue,
        /** Enqueues a chunk and waits until it is applied: resolves `{ status: 'applied' | 'duplicate' }`, rejects with a Rift. */
        async push(chunk) {
            const ticket = await enqueue(chunk);
            return ticket.done;
        },
        /** The chunks the queue holds now, in arrival order. */
        list() {
            return [...chunks.values()].map((chunk) => ({ id: chunk.id, syncType: chunk.syncType, chunkOrder: chunk.chunkOrder, progress: chunk.progress, state: chunk.state, attempt: chunk.attempt }));
        },
        getStats() {
            const states = { queued: 0, downloading: 0, retrying: 0, waiting: 0, applying: 0 };
            for (const chunk of chunks.values()) states[chunk.state] += 1;
            return {
                ...states,
                held: chunks.size,
                waitingForRoom: waiters.length,
                enqueued: counters.enqueued,
                applied: counters.applied,
                duplicates: counters.duplicates,
                failed: counters.failed,
                cancelled: counters.cancelled,
                retries: counters.retries,
                gaps: counters.gaps,
                orderTimeouts: counters.orderTimeouts,
                maxHeld: counters.maxHeld,
                remembered: completedChunks.length,
                lastAppliedOrder: Object.fromEntries(lastApplied),
                stopped
            };
        },
        /** Resolves once nothing is queued, downloading, waiting or applying. */
        idle() {
            if (isIdle()) return Promise.resolve();
            return new Promise((resolve) => idleWaiters.push(resolve));
        },
        /** Whether `stop()` was called. */
        get stopped() {
            return stopped;
        },
        /**
         * Stops the queue: no chunk is admitted or starts downloading any more, every producer waiting
         * for room and every chunk not yet downloading is rejected with a CANCELLED Rift, and retry timers
         * are cleared. A download still running is dropped, unless `finishInFlight` is set: then chunks
         * downloading or downloaded finish and are applied (without retries), as an inline download would.
         * An apply already running always finishes.
         */
        stop(reason = 'the history chunk queue was stopped', stopOptions = {}) {
            if (stopped) return;
            if (stopOptions === null || typeof stopOptions !== 'object') {
                throw new Rift('INVALID_ARGUMENT', 'stop: "options" must be an object', { operation: 'stopHistoryChunkQueue', field: 'options' });
            }
            const finishInFlight = stopOptions.finishInFlight === true;
            stopped = true;
            const error = (chunk) => new Rift('CANCELLED', String(reason), { operation: 'stopHistoryChunkQueue', data: chunk ? { id: chunk.id, syncType: chunk.syncType, chunkOrder: chunk.chunkOrder } : null });
            while (waiters.length) waiters.shift().reject(error(null));
            for (const chunk of [...chunks.values()]) {
                if (chunk.state === 'applying') continue; // an apply already running finishes; its events are out
                if (finishInFlight && (chunk.state === 'downloading' || chunk.state === 'waiting')) continue;
                chunk.state = 'cancelled';
                release(chunk);
                counters.cancelled += 1;
                emit(chunk, 'cancelled');
                chunk.done.reject(error(chunk));
            }
            pump(); // applies what finishInFlight kept, then settles idle()
        }
    };
};
