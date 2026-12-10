// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import makeWASocket from './Socket/index.js';
export { proto } from '#vendor/protococktail';
export * from './Utils/index.js';
export * from './Types/index.js';
export * from './Defaults/index.js';
export * from './WABinary/index.js';
export * from './WAM/index.js';
export * from './WAUSync/index.js';
export * from './Builders/index.js';
export * from './Rich/index.js';
export * from './Rift/index.js';
export * from './Ads.js';
export * from './Store/index.js';
export type { IdentityInput, ResolvedIdentity } from './Socket/chats.js';
export type WASocket = ReturnType<typeof makeWASocket>;
export { makeWASocket };
export default makeWASocket;
