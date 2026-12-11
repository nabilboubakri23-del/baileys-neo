// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { AnyMessageContent, MiscMessageGenerationOptions, WAMessage } from '../Types/index.js';
export type OutboundSchedulerStage = 'queued' | 'started' | 'completed' | 'failed' | 'discarded' | 'configured' | 'paused' | 'resumed' | 'closed';
export type OutboundSchedulerEvent = {
    stage: OutboundSchedulerStage;
    jid?: string;
    queueSize: number;
    inFlight: number;
    durationMs?: number;
    error?: unknown;
    maxConcurrent?: number;
    minIntervalMs?: number;
    maxQueueSize?: number;
    discarded?: number;
};
export type OutboundSendSchedulerOptions = {
    /** Maximum number of sends in flight across different chats (default 4; maximum 256). */
    maxConcurrent?: number;
    /** Minimum time between starting any two sends, in milliseconds (default 0). */
    minIntervalMs?: number;
    /** Maximum number of waiting sends, not counting in-flight sends (default 1000). */
    maxQueueSize?: number;
    /** Optional metrics hook; synchronous or asynchronous hook failures are contained. */
    onEvent?: (event: OutboundSchedulerEvent) => void | Promise<void>;
};
export type OutboundSchedulerSnapshot = {
    queueSize: number;
    inFlight: number;
    activeChats: number;
    paused: boolean;
    accepting: boolean;
    closed: boolean;
    maxConcurrent: number;
    minIntervalMs: number;
    maxQueueSize: number;
    accepted: number;
    started: number;
    completed: number;
    failed: number;
    rejected: number;
    discarded: number;
};
export type OutboundSendScheduler = {
    /** Queue one message for one chat; preserves FIFO order for that jid. */
    send(jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions): Promise<WAMessage | undefined>;
    /** Change pacing or capacity without replacing the scheduler. */
    configure(options: Partial<OutboundSendSchedulerOptions>): OutboundSendScheduler;
    /** Pause new sends while allowing in-flight work to finish. */
    pause(): OutboundSendScheduler;
    /** Resume queued work. */
    resume(): OutboundSendScheduler;
    /** Resolve once no queued or in-flight sends remain. */
    drain(): Promise<void>;
    /** Stop accepting sends; optionally drain waiting work before closing. */
    close(options?: { drain?: boolean }): Promise<void>;
    /** Return queue state and lifetime counters. */
    snapshot(): OutboundSchedulerSnapshot;
};
/** Create an optional, bounded send queue around a Baileys-Neo socket. */
export declare const createOutboundSendScheduler: (sock: {
    sendMessage(jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions): Promise<WAMessage | undefined>;
}, options?: OutboundSendSchedulerOptions) => OutboundSendScheduler;
