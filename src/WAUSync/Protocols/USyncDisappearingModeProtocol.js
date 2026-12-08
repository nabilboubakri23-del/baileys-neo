// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Unchanged from upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { assertNodeErrorFree } from '../../WABinary/index.js';
export class USyncDisappearingModeProtocol {
    constructor() {
        this.name = 'disappearing_mode';
    }
    getQueryElement() {
        return {
            tag: 'disappearing_mode',
            attrs: {}
        };
    }
    getUserElement() {
        return null;
    }
    parser(node) {
        if (node.tag === 'disappearing_mode') {
            assertNodeErrorFree(node);
            const duration = +node?.attrs.duration;
            const setAt = new Date(+(node?.attrs.t || 0) * 1000);
            return {
                duration,
                setAt
            };
        }
    }
}
