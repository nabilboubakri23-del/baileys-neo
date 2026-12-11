// Maintained by NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Based on src/Utils/history-chunk-queue.ts of xhclintohn/Baileys (toxic-baileys, MIT, see vendor/NOTICES.md), redesigned by NABIL (NEO).
import type { proto } from '#vendor/protococktail';
import type { Rift } from '../Rift/index.js';
import type { ILogger } from './logger.js';

/** Every status a chunk can report. */
export type HistoryChunkStatus = 'queued' | 'downloading' | 'retrying' | 'waiting' | 'applying' | 'applied' | 'duplicate' | 'failed' | 'cancelled';
/** The states a chunk held by the queue can be in. */
export type HistoryChunkState = 'queued' | 'downloading' | 'retrying' | 'waiting' | 'applying';

export declare const HISTORY_CHUNK_STATUSES: readonly HistoryChunkStatus[];

/** What a chunk's `apply` receives besides the downloaded data. */
export interface HistoryChunkMeta {
    id?: string;
    /** `proto.HistorySync.HistorySyncType`, or -1 when the notification has none. */
    syncType: number;
    chunkOrder: number;
    /** The phone's progress percentage, when it sent one. */
    progress?: number;
    /** Download attempts so far (1 when the first one succeeded). */
    attempt: number;
}

/** One chunk to process. */
export interface HistoryChunkInput<T = unknown> {
    /** The id of the message that carried the notification; used to recognise a redelivery. */
    id?: string;
    notification: proto.Message.IHistorySyncNotification;
    /** Applies the downloaded data (emits `messaging-history.set` in a socket). Called once, never retried. */
    apply: (data: T, chunk: HistoryChunkMeta) => void | Promise<void>;
}

/** A chunk admitted to the queue. */
export interface HistoryChunkTicket {
    id?: string;
    /** Settles when the chunk is applied or recognised as a duplicate; rejects with a Rift when it fails or is cancelled. */
    done: Promise<HistoryChunkResult>;
}

export interface HistoryChunkResult {
    id?: string;
    status: 'applied' | 'duplicate';
    syncType: number;
    chunkOrder: number;
    attempts: number;
}

/** One step of one chunk, sent to `onEvent` and, in a socket, as `messaging-history.chunk`. */
export interface HistoryChunkEvent {
    id?: string;
    syncType: number;
    chunkOrder: number;
    progress?: number;
    status: HistoryChunkStatus;
    attempt: number;
    /** Chunks the queue holds after this step. */
    pending: number;
    /** On `retrying` and `failed`: why. */
    error?: Rift;
    /** On `retrying`: how long until the next attempt, in ms. */
    delayMs?: number;
}

export interface HistoryChunkQueueOptions<T = unknown> {
    /** Downloads and decodes one notification. */
    download: (notification: proto.Message.IHistorySyncNotification) => Promise<T>;
    /** Downloads at a time. Default 1. */
    concurrency?: number;
    /** Chunks held at once (queued, downloading, waiting, applying); `enqueue` waits for room. Default 16. */
    maxQueued?: number;
    /** Retries of a download that failed with a retryable error. Default 2. */
    maxRetries?: number;
    /** First retry delay in ms, doubled each retry. Default 1 000. */
    retryDelayMs?: number;
    /** Longest retry delay in ms. Default 30 000. */
    maxRetryDelayMs?: number;
    /** Time limit of one download in ms; 0 for none. Default 0. */
    downloadTimeoutMs?: number;
    /** Applied chunks remembered to recognise redeliveries (each by its message id and file). Default 500. */
    rememberCompleted?: number;
    /**
     * Longest time in ms a downloaded ordered chunk waits for an earlier chunk of its type that is still
     * held (downloading or retrying); then it applies anyway, counted in `orderTimeouts`. 0 waits without
     * limit. Default 60 000.
     */
    maxOrderWaitMs?: number;
    /** Sync types applied in `chunkOrder`. Default INITIAL_BOOTSTRAP, FULL, RECENT. */
    orderedSyncTypes?: readonly number[];
    /** Which download errors are retried. Default `isRetryableHistoryError`. */
    isRetryable?: (error: unknown) => boolean;
    onEvent?: (event: HistoryChunkEvent) => void;
    logger?: ILogger;
}

export declare const DEFAULT_HISTORY_CHUNK_QUEUE_OPTIONS: Readonly<{
    concurrency: number;
    maxQueued: number;
    maxRetries: number;
    retryDelayMs: number;
    maxRetryDelayMs: number;
    downloadTimeoutMs: number;
    rememberCompleted: number;
    maxOrderWaitMs: number;
    orderedSyncTypes: readonly number[];
}>;

/** Options of `HistoryChunkQueue.stop`. */
export interface HistoryChunkQueueStopOptions {
    /**
     * Let chunks already downloading or downloaded finish and be applied (no retries); queued and
     * retrying chunks are still cancelled. The socket stops its queue this way. Default false.
     */
    finishInFlight?: boolean;
}

export interface HistoryChunkSummary {
    id?: string;
    syncType: number;
    chunkOrder: number;
    progress?: number;
    state: HistoryChunkState;
    attempt: number;
}

export interface HistoryChunkQueueStats {
    queued: number;
    downloading: number;
    retrying: number;
    waiting: number;
    applying: number;
    /** Chunks held now. */
    held: number;
    /** Producers waiting for room. */
    waitingForRoom: number;
    enqueued: number;
    applied: number;
    duplicates: number;
    failed: number;
    cancelled: number;
    retries: number;
    /** Ordered chunks applied after a missing `chunkOrder`. */
    gaps: number;
    /** Ordered chunks applied before an earlier held chunk because they waited longer than `maxOrderWaitMs`. */
    orderTimeouts: number;
    /** Most chunks held at once. */
    maxHeld: number;
    /** Applied chunks remembered for dedupe (at most `rememberCompleted`). */
    remembered: number;
    /** The highest `chunkOrder` applied, by ordered sync type. */
    lastAppliedOrder: Record<string, number>;
    stopped: boolean;
}

export interface HistoryChunkQueue {
    /** Admits a chunk once there is room. */
    enqueue<T>(chunk: HistoryChunkInput<T>): Promise<HistoryChunkTicket>;
    /** Admits a chunk and waits until it is applied. */
    push<T>(chunk: HistoryChunkInput<T>): Promise<HistoryChunkResult>;
    list(): HistoryChunkSummary[];
    getStats(): HistoryChunkQueueStats;
    /** Resolves once nothing is held, downloading or applying (a download dropped by `stop()` does not count). */
    idle(): Promise<void>;
    readonly stopped: boolean;
    /**
     * Stops the queue: waiting producers and chunks not yet downloading are rejected with a CANCELLED
     * Rift and retry timers cleared; downloads still running are dropped unless `finishInFlight`.
     */
    stop(reason?: string, options?: HistoryChunkQueueStopOptions): void;
}

/** Whether a failed history download can succeed when tried again. */
export declare const isRetryableHistoryError: (error: unknown) => boolean;
export declare const makeHistoryChunkQueue: <T = unknown>(options: HistoryChunkQueueOptions<T>) => HistoryChunkQueue;
