// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import WebSocket from '#vendor/ws';
import { AbstractSocketClient } from './types.js';
export declare class WebSocketClient extends AbstractSocketClient {
    protected socket: WebSocket | null;
    get isOpen(): boolean;
    get isClosed(): boolean;
    get isClosing(): boolean;
    get isConnecting(): boolean;
    connect(): void;
    close(): Promise<void>;
    send(str: string | Uint8Array, cb?: (err?: Error) => void): boolean;
}
