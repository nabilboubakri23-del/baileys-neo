// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo runtime check: the library needs Node.js 20 or newer. This replaces the old
 * `preinstall` script, which ran in every consumer install; the check now runs once, on import.
 */
import { Rift } from './Rift/index.js';
/** The oldest Node.js major version Baileys-Neo supports. */
export const MIN_NODE_MAJOR = 20;
/** Throws a 426 Rift when `version` (default: this process) is older than `MIN_NODE_MAJOR`. */
export const assertSupportedNode = (version = process.versions.node) => {
    const major = Number.parseInt(String(version).split('.')[0], 10);
    if (!(major >= MIN_NODE_MAJOR)) {
        throw new Rift('UPGRADE_REQUIRED', `Baileys-Neo needs Node.js ${MIN_NODE_MAJOR} or newer; this is Node.js ${version}`, { data: { version, required: `>=${MIN_NODE_MAJOR}` }, operation: 'assertSupportedNode' });
    }
};
assertSupportedNode();
