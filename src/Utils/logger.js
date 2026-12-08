// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import P from 'pino';
export default P({ timestamp: () => `,"time":"${new Date().toJSON()}"` });
