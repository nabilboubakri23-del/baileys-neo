// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { createPluginHost } from '../Utils/plugins.js';
import { normalizeLogger } from '../Utils/logger.js';
// Baileys-Neo (NABIL): the one-time startup banner, printed before anything else the socket logs
import { showBanner } from '../Utils/banner.js';
// Baileys-Neo (NABIL): Payments is the top layer now, above Chat Theme
import { makePaymentSocket } from './payments.js';
// export the last socket layer: Payments sits above Chat Theme, which sits above Group/Channel Status
const makeWASocket = (config) => {
    showBanner();
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config,
        logger: normalizeLogger(config?.logger)
    };
    const sock = makePaymentSocket(newConfig);
    // the socket layers copy each other with `...sock`, which turns getters into the
    // value they had when the socket was created; define the live ones on the final object
    const { creds } = sock.authState;
    Object.defineProperties(sock, {
        user: {
            get: () => creds.me,
            enumerable: true,
            configurable: true
        },
        status: {
            get: sock.getStatus,
            enumerable: true,
            configurable: true
        }
    });
    // Baileys-Neo: plugins run last, on the finished socket, behind a guarded view of it
    const plugins = createPluginHost(sock, {
        plugins: newConfig.plugins ?? [],
        useGlobal: newConfig.globalPlugins !== false,
        logger: newConfig.logger,
        policy: newConfig.pluginPolicy
    });
    return Object.defineProperty(sock, 'plugins', { value: plugins, enumerable: true });
};
export default makeWASocket;
