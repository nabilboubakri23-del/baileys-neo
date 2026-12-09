// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo runtime check: v2.20 supports Node.js 20 through 24. This replaces the old
 * `preinstall` script, which ran in every consumer install; the check now runs once, on import.
 */
import { Boom } from '@hapi/boom';
/** The oldest Node.js major version Baileys-Neo supports. */
export const MIN_NODE_MAJOR = 20;
/** The newest Node.js major version v2.20 supports. */
const MAX_NODE_MAJOR = 24;
/** Throws a 426 Boom when `version` (default: this process) is outside the v2.20 range. */
export const assertSupportedNode = (version = process.versions.node) => {
    const major = Number.parseInt(String(version).split('.')[0], 10);
    if (!(major >= MIN_NODE_MAJOR && major <= MAX_NODE_MAJOR)) {
        throw new Boom(`Baileys-Neo needs Node.js ${MIN_NODE_MAJOR} through ${MAX_NODE_MAJOR}; this is Node.js ${version}`, { statusCode: 426, data: { version, required: `>=${MIN_NODE_MAJOR}.0.0 <${MAX_NODE_MAJOR + 1}.0.0` } });
    }
};
assertSupportedNode();
