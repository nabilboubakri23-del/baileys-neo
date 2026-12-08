// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** The oldest Node.js major version Baileys-Neo supports. */
export declare const MIN_NODE_MAJOR = 20;
/** Throws a 426 Boom when `version` (default: this process) is older than `MIN_NODE_MAJOR`. */
export declare const assertSupportedNode: (version?: string) => void;
