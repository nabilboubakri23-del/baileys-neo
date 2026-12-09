// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** The deprecated APIs, their warning codes and what replaces them. */
export declare const DEPRECATIONS: Readonly<{ NEO_DEP_BUILDERS: string; NEO_DEP_COMPAT: string }>;
export type DeprecationCode = keyof typeof DEPRECATIONS;
/** Emits the DeprecationWarning for `code` once per process; true when it was emitted now. */
export declare const warnDeprecated: (code: DeprecationCode) => boolean;
