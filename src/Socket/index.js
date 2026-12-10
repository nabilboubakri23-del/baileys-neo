// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js'
import { createPluginHost } from '../Utils/plugins.js'
import { normalizeLogger } from '../Utils/logger.js'
import { makeAIGroupsSocket } from './aigroups.js'

// export the last socket layer (AI Groups sits above communities)
const makeWASocket = (config) => {
	const newConfig = {
		...DEFAULT_CONNECTION_CONFIG,
		...config,
		logger: normalizeLogger(config?.logger)
	}
	const sock = makeAIGroupsSocket(newConfig)
	const { creds } = sock.authState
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
	})
	const plugins = createPluginHost(sock, {
		plugins: newConfig.plugins ?? [],
		useGlobal: newConfig.globalPlugins !== false,
		logger: newConfig.logger,
		policy: newConfig.pluginPolicy
	})
	return Object.defineProperty(sock, 'plugins', { value: plugins, enumerable: true })
}
export default makeWASocket
