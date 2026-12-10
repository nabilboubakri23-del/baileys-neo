// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { makeAIGroupsSocket } from './aigroups.js'
import type { SocketStatus, UserFacingSocketConfig } from '../Types/index.js'

declare const makeWASocket: (config: UserFacingSocketConfig) => Omit<ReturnType<typeof makeAIGroupsSocket>, 'user'> & {
	user: import('../index.js').Contact | undefined
} & {
	readonly status: SocketStatus
	readonly plugins: import('../Utils/plugins.js').PluginHost
}
export default makeWASocket
