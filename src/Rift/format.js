// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo Rift: terminal output.
 *
 * `formatRift(error)` draws a Rift as a short block: the code, status and category on the first
 * line, the message, then only the fields that are set. Colors follow the category and the retry
 * advice, and turn on only where they can be seen: a terminal, `FORCE_COLOR`, or `colors: true`.
 * `NO_COLOR` turns them off. Without colors the text is the same, so logs stay readable.
 *
 *   ✖ Rift LOGGED_OUT · 401 · auth
 *     Logged out of WhatsApp
 *     jid      212600000000@s.whatsapp.net
 *     session  bot-1
 *     reason   loggedOut
 *     retry    no · delete the auth state and pair again
 *
 *   ✖ Rift INVALID_ARGUMENT · 400 · validation
 *     poll: "options" needs 2 to 12 items, got 0
 *     at       poll → options
 *     retry    no · fix the argument named by error.field
 */

const ANSI = Object.freeze({
    reset: 0, bold: 1, dim: 2,
    red: 31, green: 32, yellow: 33, blue: 34, magenta: 35, cyan: 36, gray: 90,
    brightRed: 91, brightYellow: 93, brightBlue: 94, brightMagenta: 95, brightCyan: 96,
    orange: '38;5;208'
});

/** The color of each category, so a glance tells connection trouble from bad input. */
export const RIFT_CATEGORY_COLORS = Object.freeze({
    connection: 'yellow',
    auth: 'red',
    session: 'magenta',
    protocol: 'brightMagenta',
    server: 'orange',
    message: 'cyan',
    media: 'brightCyan',
    validation: 'brightYellow',
    plugin: 'blue',
    dependency: 'brightBlue',
    'rate-limit': 'brightYellow',
    operation: 'cyan',
    internal: 'brightRed'
});

const env = () => (typeof process !== 'undefined' && process.env) || {};

/** Whether colors can be seen on standard error (where errors are usually printed). */
export const supportsColor = () => {
    const vars = env();
    if ('NO_COLOR' in vars) return false;
    if ('FORCE_COLOR' in vars) return vars.FORCE_COLOR !== '0' && vars.FORCE_COLOR !== 'false';
    const stream = typeof process !== 'undefined' ? process.stderr : undefined;
    return Boolean(stream?.isTTY) && vars.TERM !== 'dumb';
};

const painter = (enabled) => (style, text) => {
    if (!enabled) return text;
    const codes = style.split('.').map((name) => ANSI[name]).filter((code) => code !== undefined);
    return codes.length ? `\u001b[${codes.join(';')}m${text}\u001b[0m` : text;
};

const LABEL_WIDTH = 9;

/**
 * A Rift as a block of text.
 * @param error the Rift
 * @param options colors (default: auto), stack (default: false), cause (default: true)
 */
export const formatRift = (error, { colors = supportsColor(), stack = false, cause = true } = {}) => {
    const paint = painter(colors);
    const tone = RIFT_CATEGORY_COLORS[error.category] ?? 'red';
    const dot = paint('gray', ' · ');
    const lines = [
        `${paint(`bold.${tone}`, '✖')} ${paint('bold', error.name)} ${paint(`bold.${tone}`, error.code)}${dot}${paint(tone, String(error.statusCode))}${dot}${paint('dim', error.category)}`,
        `  ${error.message}`
    ];
    const row = (label, value) => lines.push(`  ${paint('gray', label.padEnd(LABEL_WIDTH))}${value}`);
    if (error.operation || error.field) {
        row('at', [error.operation && paint('bold', error.operation), error.field && paint(tone, error.field)].filter(Boolean).join(paint('gray', ' → ')));
    }
    if (error.jid) row('jid', paint('cyan', error.jid));
    if (error.sessionId) row('session', paint('cyan', error.sessionId));
    if (error.disconnectReason) row('reason', paint(tone, error.disconnectReason));
    const retry = error.handledBy === 'library'
        ? paint('bold.green', 'handled by the library')
        : error.retryable
            ? paint('bold.green', error.retryAfter === undefined ? 'yes' : error.retryAfter === 0 ? 'yes, now' : `yes, after ${error.retryAfter} ms`)
            : paint('bold.red', 'no');
    row('retry', error.hint ? `${retry}${dot}${error.hint}` : retry);
    if (error.data !== null && error.data !== undefined) row('data', paint('dim', preview(error.data)));
    if (cause && error.cause !== undefined) {
        const text = error.cause instanceof Error ? `${error.cause.name}${error.cause.code ? ` ${error.cause.code}` : ''}: ${error.cause.message}` : preview(error.cause);
        row('cause', paint('dim', text));
    }
    if (stack && typeof error.stack === 'string') {
        for (const frame of error.stack.split('\n').slice(1)) lines.push(paint('gray', `  ${frame.trim()}`));
    }
    return lines.join('\n');
};

/** A short one-line preview of any value, never throwing and never longer than 120 characters. */
const preview = (value) => {
    let text;
    try {
        text = typeof value === 'string' ? value : JSON.stringify(value, (_, item) => (typeof item === 'bigint'
            ? `${item}n`
            : item?.type === 'Buffer' && Array.isArray(item.data) ? `<Buffer ${item.data.length} bytes>` : item));
    }
    catch {
        // a circular or hostile value: name its type instead
        text = `[${Object.prototype.toString.call(value).slice(8, -1)}]`;
    }
    text = text ?? String(value);
    return text.length > 120 ? `${text.slice(0, 117)}...` : text;
};
