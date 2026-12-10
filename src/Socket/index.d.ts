// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeGroupStatusSocket } from './group-status.js';
import type { SocketStatus, UserFacingSocketConfig } from '../Types/index.js';
declare const makeWASocket: (config: UserFacingSocketConfig) => Omit<ReturnType<typeof makeGroupStatusSocket>, 'user'> & {
    user: import("../index.js").Contact | undefined;
} & {
    /** Where the socket is in its life: see `SocketStatus`. */
    readonly status: SocketStatus;
    /** Plugins running on this socket: use, remove, list, api. */
    readonly plugins: import('../Utils/plugins.js').PluginHost;
};
export default makeWASocket;
