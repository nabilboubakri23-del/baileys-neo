// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: log-safe copies of error details. Used by `toJSON()` and `format()`, so a
 * printed or shipped error never carries a private key, a media key or a whole binary payload.
 */
/** Keys whose values are secrets: never written to logs by `toJSON()`. */
export const SECRET_KEY_PATTERN = /(?:priv(?:ate)?_?key|secret|password|passphrase|token|cookie|authorization|media_?key|cipher_?key|mac_?key|enc_?key|noise_?key|pre_?key|identity_?key|adv_?secret|^key_?data$)/i;
const REDACTED = '[redacted]';
const MAX_REDACT_DEPTH = 6;
const MAX_REDACT_ITEMS = 100;
/**
 * A copy of `data` safe for logs: secret keys hidden, binary shown as its size, cycles cut, and
 * very deep or very long values shortened. The error itself keeps the original `data`.
 */
export const redactValue = (value, depth = 0, seen = new WeakSet()) => {
    if (value === null || typeof value !== 'object') return typeof value === 'bigint' ? `${value}n` : value;
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) return `[binary ${value.byteLength} bytes]`;
    if (value?.type === 'Buffer' && Array.isArray(value.data)) return `[binary ${value.data.length} bytes]`;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Error) return { name: value.name, message: value.message, ...(value.code !== undefined ? { code: value.code } : {}) };
    if (seen.has(value)) return '[circular]';
    if (depth >= MAX_REDACT_DEPTH) return Array.isArray(value) ? '[array]' : '[object]';
    seen.add(value);
    let out;
    if (Array.isArray(value)) {
        out = value.slice(0, MAX_REDACT_ITEMS).map((item) => redactValue(item, depth + 1, seen));
        if (value.length > MAX_REDACT_ITEMS) out.push(`[${value.length - MAX_REDACT_ITEMS} more]`);
    }
    else {
        out = {};
        for (const [key, item] of Object.entries(value)) {
            out[key] = SECRET_KEY_PATTERN.test(key) && item !== undefined && item !== null ? REDACTED : redactValue(item, depth + 1, seen);
        }
    }
    seen.delete(value);
    return out;
};
