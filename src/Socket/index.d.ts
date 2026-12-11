// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo (NABIL): Payments is the top socket layer
import { makePaymentSocket } from './payments.js';
import type { SocketStatus, UserFacingSocketConfig } from '../Types/index.js';
declare const makeWASocket: (config: UserFacingSocketConfig) => Omit<ReturnType<typeof makePaymentSocket>, 'user'> & {
    user: import("../index.js").Contact | undefined;
} & {
    /** Where the socket is in its life: see `SocketStatus`. */
    readonly status: SocketStatus;
    /** Plugins running on this socket: use, remove, list, api. */
    readonly plugins: import('../Utils/plugins.js').PluginHost;
};
export default makeWASocket;
