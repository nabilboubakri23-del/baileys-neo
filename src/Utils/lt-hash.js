// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { getBaileysCore } from './crypto-wasm.js';
/**
 * LT Hash is a summation based hash algorithm that maintains the integrity of a piece of data
 * over a series of mutations. You can add/remove mutations and it'll return a hash equal to
 * if the same series of mutations was made sequentially.
 */
let instance;
const getInstance = () => instance ??= new (getBaileysCore('LT_HASH_ANTI_TAMPERING').LTHashAntiTampering)();
export const LT_HASH_ANTI_TAMPERING = new Proxy({}, {
    get(_target, property) {
        const value = getInstance()[property];
        return typeof value === 'function' ? value.bind(getInstance()) : value;
    },
    set(_target, property, value) {
        getInstance()[property] = value;
        return true;
    }
});
