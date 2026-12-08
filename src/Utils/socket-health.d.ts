// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { EventEmitter } from 'events';
import type { BaileysEventEmitter } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
export type SocketHealthStatus = 'healthy' | 'degraded' | 'unhealthy' | 'offline' | 'stopped';
export type SocketHealthIssueType = 'transport-stall' | 'event-stall' | 'high-latency' | 'ping-failure' | 'reconnect-storm';
export declare const SOCKET_HEALTH_STATUSES: readonly SocketHealthStatus[];
export declare const SOCKET_HEALTH_ISSUES: readonly SocketHealthIssueType[];

export type SocketHealthOptions = {
    /** How often stalls and health are re-evaluated (default 5000). */
    checkIntervalMs?: number;
    /** Active latency probe interval; 0 turns it off (default 30000). */
    pingIntervalMs?: number;
    pingTimeoutMs?: number;
    /** Consecutive failed probes before `ping-failure` (default 2). */
    pingFailureThreshold?: number;
    /** Average latency above this raises `high-latency` (default 2000). */
    latencyWarnMs?: number;
    latencySampleSize?: number;
    /** No inbound data for this long while open raises `transport-stall` (default 75000). */
    transportStallMs?: number;
    /** No application events for this long while open raises `event-stall`; 0 turns it off (default). */
    eventStallMs?: number;
    reconnectWindowMs?: number;
    /** More reconnects than this inside the window raises `reconnect-storm` (default 5). */
    reconnectStormThreshold?: number;
    maxErrors?: number;
    maxDisconnects?: number;
};
export declare const DEFAULT_SOCKET_HEALTH_OPTIONS: Readonly<Required<SocketHealthOptions>>;

export type SocketHealthIssue = {
    type: SocketHealthIssueType;
    severity: 'critical' | 'warning';
    since: number;
    details: Record<string, unknown>;
};
export type SocketHealthResolvedIssue = SocketHealthIssue & { resolvedAt: number; durationMs: number };
export type SocketHealthError = {
    at: number;
    source: 'transport' | 'disconnect' | 'ping';
    message: string;
    statusCode?: number;
    code?: string;
    [extra: string]: unknown;
};
export type SocketHealthDisconnect = {
    at: number;
    statusCode?: number;
    reason: string;
    initiatedBy?: string;
    message?: string;
    connectedForMs?: number;
};
export type SocketLatencyStats = {
    lastMs?: number;
    avgMs?: number;
    p95Ms?: number;
    minMs?: number;
    maxMs?: number;
    samples: number;
};
export type SocketHealthSnapshot = {
    status: SocketHealthStatus;
    statusSince: number;
    connection: 'open' | 'connecting' | 'close';
    uptimeMs: number;
    lastFrameAt?: number;
    lastEventAt?: number;
    latency: SocketLatencyStats;
    reconnects: { total: number; inWindow: number; windowMs: number };
    issues: SocketHealthIssue[];
    disconnects: SocketHealthDisconnect[];
    errors: SocketHealthError[];
};
export type SocketHealthEventMap = {
    status: { status: SocketHealthStatus; previous: SocketHealthStatus; at: number; issues: SocketHealthIssueType[] };
    issue: SocketHealthIssue;
    resolved: SocketHealthResolvedIssue;
    latency: SocketLatencyStats & { latencyMs: number };
    disconnect: SocketHealthDisconnect;
    error: SocketHealthError;
};
export type SocketHealthMonitor = {
    start(): SocketHealthMonitor;
    stop(): SocketHealthMonitor;
    /** Re-evaluate every rule now and return the snapshot. */
    check(): SocketHealthSnapshot;
    /** One ping round trip, in milliseconds. */
    ping(): Promise<number>;
    snapshot(): SocketHealthSnapshot;
    readonly status: SocketHealthStatus;
    isHealthy(): boolean;
    on<E extends keyof SocketHealthEventMap>(event: E, listener: (payload: SocketHealthEventMap[E]) => void): SocketHealthMonitor;
    once<E extends keyof SocketHealthEventMap>(event: E, listener: (payload: SocketHealthEventMap[E]) => void): SocketHealthMonitor;
    off<E extends keyof SocketHealthEventMap>(event: E, listener: (payload: SocketHealthEventMap[E]) => void): SocketHealthMonitor;
    reset(): SocketHealthMonitor;
};
export type SocketHealthMonitorOptions = SocketHealthOptions & {
    logger?: Partial<Pick<ILogger, 'info' | 'warn'>>;
    /** Clock in milliseconds (default Date.now). */
    now?: () => number;
    /** Attach immediately (default true). */
    autoStart?: boolean;
};
export declare const createSocketHealthMonitor: (sock: {
    ev: Pick<BaileysEventEmitter, 'on'> & Partial<Pick<BaileysEventEmitter, 'off'>> & { process?(handler: (events: Record<string, unknown>) => void | Promise<void>): () => void };
    ws?: Partial<Pick<EventEmitter, 'on' | 'off'>>;
    query?: (node: BinaryNode, timeoutMs?: number) => Promise<unknown>;
    getStatus?: () => string;
    logger?: ILogger;
}, options?: SocketHealthMonitorOptions) => SocketHealthMonitor;
