// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** Keys whose values are secrets and are never written to logs. */
export declare const SECRET_KEY_PATTERN: RegExp;
/** A copy safe for logs: secret keys hidden, binary shown as its size, cycles cut, deep or long values shortened. */
export declare const redactValue: (value: unknown) => unknown;
