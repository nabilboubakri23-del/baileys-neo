// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Baileys-Neo deprecation notices. Each deprecated API warns once per process with a stable
 * code, so an application can find it (`node --trace-deprecation`) or silence it
 * (`process.removeAllListeners('warning')`, `--no-deprecation`).
 */
/** The deprecated APIs, their codes and what replaces them. */
export const DEPRECATIONS = Object.freeze({
    NEO_DEP_BUILDERS: 'Button, ButtonV2, Carousel and AIRich are deprecated and are planned for removal in v4: build the content with Rich (Rich.buttons, Rich.list, Rich.carousel, Rich.ai) and send it with sock.sendMessage. See docs/MIGRATING-TO-RICH.md.',
    NEO_DEP_COMPAT: 'sock.sendAdvancedMessage and sock.messageCompat are deprecated and are planned for removal in v4: build the content with Rich and send it with sock.sendMessage. See docs/MIGRATING-TO-RICH.md.'
});
const warned = new Set();
/** Emits the DeprecationWarning for `code` the first time it is called in this process. */
export const warnDeprecated = (code) => {
    if (warned.has(code)) return false;
    warned.add(code);
    process.emitWarning(DEPRECATIONS[code], { type: 'DeprecationWarning', code });
    return true;
};
