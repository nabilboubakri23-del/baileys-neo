// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export type LoggerArguments = unknown[];
export type LoggerMethod = (...args: LoggerArguments) => unknown;

/** Logger accepted by makeWASocket. All methods are optional and missing methods are ignored. */
export interface LoggerLike {
    level?: string;
    trace?: LoggerMethod;
    debug?: LoggerMethod;
    info?: LoggerMethod;
    warn?: LoggerMethod;
    error?: LoggerMethod;
    child?: (bindings?: Record<string, unknown>) => LoggerLike;
}

export type LoggerInput = LoggerLike;

/** Fully normalized logger used within the socket implementation. */
export interface ILogger {
    level?: string;
    child(bindings?: Record<string, unknown>): ILogger;
    trace(...args: LoggerArguments): void;
    debug(...args: LoggerArguments): void;
    info(...args: LoggerArguments): void;
    warn(...args: LoggerArguments): void;
    error(...args: LoggerArguments): void;
}

export declare const normalizeLogger: (logger?: LoggerLike | null) => ILogger;
export declare const createConsoleLogger: (target?: Console) => ILogger;
export declare const createWinstonLogger: (logger: LoggerLike) => ILogger;
export declare const silentLogger: ILogger;
declare const _default: ILogger;
export default _default;
