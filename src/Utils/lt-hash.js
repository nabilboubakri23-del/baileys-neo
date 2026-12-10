// Modified by NABIL (NEO) for Baileys-Neo, GPL-3.0. Upstream: raoltech/baileys and WhiskeySockets/Baileys (see NOTICE.md).
import { LTHashAntiTampering } from '../Internal/primitives.js';
/**
 * LT Hash is a summation based hash algorithm that maintains the integrity of a piece of data
 * over a series of mutations. You can add/remove mutations and it'll return a hash equal to
 * if the same series of mutations was made sequentially.
 *
 * The singleton is a forwarding proxy so importing the public entry point does not construct
 * the WASM-backed class. Its real instance is created on the first method/property access.
 */
let instance;
const getInstance = () => instance ??= new LTHashAntiTampering();

export const LT_HASH_ANTI_TAMPERING = new Proxy(Object.create(null), {
    get(_target, property) {
        const target = getInstance();
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
    },
    set(_target, property, value) {
        return Reflect.set(getInstance(), property, value, getInstance());
    },
    has(_target, property) {
        return property in getInstance();
    },
    getPrototypeOf() {
        return Reflect.getPrototypeOf(getInstance());
    }
});
