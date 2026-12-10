// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
export declare function ensureCrypto(): Promise<WebAssembly.Instance>;
export declare function getBaileysCore(operation?: string): typeof import('#vendor/baileys-core');
export declare function isWasmInitialized(): boolean;
