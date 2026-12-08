// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { captureRejectionSymbol, EventEmitter } from 'events';
import { URL } from 'url';
export class AbstractSocketClient extends EventEmitter {
    constructor(url, config) {
        super({ captureRejections: true });
        this.url = url;
        this.config = config;
        this.setMaxListeners(0);
    }
    [captureRejectionSymbol](err, event) {
        if (this.onListenerError) {
            this.onListenerError(err, event);
        }
        else {
            this.emit('error', err);
        }
    }
}
