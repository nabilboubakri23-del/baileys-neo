// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { BaileysEventEmitter, BaileysEventMap } from '../Types/index.js';
import type { WASocket } from '../index.js';
import type { ILogger } from './logger.js';
import type { AdvancedTypeBuilder } from './message-compat.js';

/**
 * Baileys-Neo (NABIL): permission-gated socket members. Plugins are not sandboxed;
 * permissions narrow what a trusted plugin touches by accident, they do not contain hostile code.
 *   credentials: authState, signalRepository, logout, requestPairingCode, pre-key upload and rotation
 *   transport:   ws, sendNode, query, sendRawMessage, sendWAMBuffer, connect, disconnect, end, destroy
 */
export type PluginPermission = 'credentials' | 'transport';
export declare const PLUGIN_PERMISSIONS: Readonly<Record<PluginPermission, readonly string[]>>;

/** What the app lets plugins do. */
export interface PluginPolicy {
    /** Only these plugin names may run. */
    allow?: string[];
    /** The most a plugin may be granted; a plugin asking for more fails to start. */
    permissions?: PluginPermission[];
}

export type PluginStatus = 'pending' | 'initializing' | 'ready' | 'failed' | 'destroyed';
export type PluginStage = 'initialize' | 'onConnect' | 'onDisconnect' | 'destroy' | 'setTimeout' | 'setInterval' | 'event process' | `event ${string}`;

/** The socket as a plugin sees it: every function callable, nothing replaceable. */
export type PluginSocket<TSock = WASocket> = Readonly<TSock>;

export interface PluginContext<TSock = WASocket> {
    readonly name: string;
    readonly version?: string;
    /** Permissions this plugin was granted. */
    readonly permissions: readonly PluginPermission[];
    /** Child logger tagged with the plugin name. */
    readonly logger: ILogger;
    /** Guarded socket (the same object `initialize` receives). */
    readonly sock: PluginSocket<TSock>;
    /** Aborted when the plugin is destroyed; pass it to fetch() and other cancellable work. */
    readonly signal: AbortSignal;
    /** Private per-socket storage for this plugin. */
    readonly storage: Map<string, unknown>;
    /** Listen to a socket event; removed automatically on destroy. Returns an unsubscribe function. */
    on<E extends keyof BaileysEventMap>(event: E, handler: (data: BaileysEventMap[E]) => void | Promise<void>): () => void;
    off<E extends keyof BaileysEventMap>(event: E, handler: (data: BaileysEventMap[E]) => void | Promise<void>): boolean;
    setTimeout<TArgs extends unknown[]>(fn: (...args: TArgs) => void, ms?: number, ...args: TArgs): ReturnType<typeof setTimeout>;
    setInterval<TArgs extends unknown[]>(fn: (...args: TArgs) => void, ms?: number, ...args: TArgs): ReturnType<typeof setInterval>;
    clearTimeout(handle: ReturnType<typeof setTimeout>): void;
    clearInterval(handle: ReturnType<typeof setInterval>): void;
    /** Share an API: other plugins read it with ctx.use(name), the app with sock.plugins.api(name). */
    expose<T extends object>(api: T): T;
    /** The API of a plugin listed in `dependencies`. */
    use<T = unknown>(dependency: string): T;
    /** Add a sendAdvancedMessage type, removed when the plugin is destroyed. */
    registerMessageType(type: string, build: AdvancedTypeBuilder): void;
}

export interface DisconnectInfo {
    error?: Error;
    date?: Date;
}

export interface BaileysPlugin<TSock = WASocket> {
    /** Lower-case name, optionally scoped: 'neo-extension', '@neo/commands'. */
    name: string;
    version?: string;
    description?: string;
    /** Plugins that must be ready first; their APIs are reachable through ctx.use(). */
    dependencies?: string[];
    /** Time limit for each hook, in ms (default 10000). */
    timeoutMs?: number;
    /** Sensitive socket members this plugin needs (default none). */
    permissions?: PluginPermission[];
    /** Once per socket, when the plugin starts. */
    initialize(sock: PluginSocket<TSock>, ctx: PluginContext<TSock>): void | Promise<void>;
    /** Every time the connection opens (also right away when it is already open). */
    onConnect?(sock: PluginSocket<TSock>, ctx: PluginContext<TSock>): void | Promise<void>;
    /** Every time the connection closes. */
    onDisconnect?(ctx: PluginContext<TSock>, info: DisconnectInfo): void | Promise<void>;
    /** Once, when the plugin is removed or the socket is destroyed. Listeners and timers are released after it. */
    destroy?(ctx: PluginContext<TSock>): void | Promise<void>;
}

export interface PluginError {
    stage: PluginStage;
    message: string;
    at: number;
}

export interface PluginInfo {
    name: string;
    version?: string;
    status: PluginStatus;
    dependencies: string[];
    permissions: PluginPermission[];
    hasApi: boolean;
    readyAt?: number;
    /** Why the plugin failed to start. */
    failure?: string;
    /** Last errors from its hooks and handlers (up to 20). */
    errors: PluginError[];
    listeners: number;
    timers: number;
}

export interface PluginHost {
    /** Resolves once the plugins present at creation finished initializing (or failed). */
    readonly ready: Promise<PluginInfo[]>;
    use(plugin: BaileysPlugin): Promise<PluginInfo>;
    /** Destroy one plugin; throws while running plugins depend on it. */
    remove(name: string): Promise<boolean>;
    has(name: string): boolean;
    get(name: string): PluginInfo | undefined;
    api<T = unknown>(name: string): T | undefined;
    list(): PluginInfo[];
    destroy(): Promise<void>;
}

export interface PluginHostOptions {
    plugins?: BaileysPlugin[];
    /** Include plugins added with registerPlugin (default true). */
    useGlobal?: boolean;
    logger?: ILogger;
    /** Called for every error a plugin raises. */
    onError?: (error: unknown, where: { plugin: string; stage: PluginStage }) => void;
    /** Which plugins may run and what they may be granted. */
    policy?: PluginPolicy;
}

export declare const definePlugin: <TSock = WASocket>(plugin: BaileysPlugin<TSock>) => Readonly<BaileysPlugin<TSock>>;
export declare const registerPlugin: (plugin: BaileysPlugin, options?: { replace?: boolean }) => () => boolean;
export declare const unregisterPlugin: (name: string) => boolean;
export declare const getRegisteredPlugins: () => string[];
export declare const createPluginHost: (sock: object & { ev: BaileysEventEmitter }, options?: PluginHostOptions) => PluginHost;
