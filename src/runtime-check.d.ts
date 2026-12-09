// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** The oldest Node.js major version Baileys-Neo v2.20 supports. */
export declare const MIN_NODE_MAJOR = 20;
/** Throws a 426 Boom when `version` (default: this process) is outside the v2.20 Node.js 20–24 range. */
export declare const assertSupportedNode: (version?: string) => void;
