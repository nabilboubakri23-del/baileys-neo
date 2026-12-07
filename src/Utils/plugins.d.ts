import type { BaileysEventMap } from '../Types/index.js';
import type { ILogger } from './logger.js';
import type { AdvancedTypeBuilder } from './message-compat.js';

export type PluginStatus = 'pending' | 'initializing' | 'ready' | 'failed' | 'destroyed';
export type PluginStage = 'initialize' | 'onConnect' | 'onDisconnect' | 'destroy' | 'setTimeout' | 'setInterval' | 'event process' | `event ${string}`;

/** The socket as a plugin sees it: every function callable, nothing replaceable. */
export type PluginSocket<TSock = any> = Readonly<TSock>;

export interface PluginContext<TSock = any> {
    readonly name: string;
    readonly version?: string;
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
    setTimeout(fn: (...args: any[]) => void, ms?: number, ...args: any[]): ReturnType<typeof setTimeout>;
    setInterval(fn: (...args: any[]) => void, ms?: number, ...args: any[]): ReturnType<typeof setInterval>;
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

export interface BaileysPlugin<TSock = any> {
    /** Lower-case name, optionally scoped: 'neo-extension', '@neo/commands'. */
    name: string;
    version?: string;
    description?: string;
    /** Plugins that must be ready first; their APIs are reachable through ctx.use(). */
    dependencies?: string[];
    /** Time limit for each hook, in ms (default 10000). */
    timeoutMs?: number;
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
}

export declare const definePlugin: <TSock = any>(plugin: BaileysPlugin<TSock>) => Readonly<BaileysPlugin<TSock>>;
export declare const registerPlugin: (plugin: BaileysPlugin, options?: { replace?: boolean }) => () => boolean;
export declare const unregisterPlugin: (name: string) => boolean;
export declare const getRegisteredPlugins: () => string[];
export declare const createPluginHost: (sock: { ev: any; [key: string]: any }, options?: PluginHostOptions) => PluginHost;
