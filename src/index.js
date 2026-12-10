// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
// Baileys-Neo (NABIL): the Node.js version check runs first (it replaces the preinstall script)
import './runtime-check.js';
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
export { makeWASocket };
export default makeWASocket;
