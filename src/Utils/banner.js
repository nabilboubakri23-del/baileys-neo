// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * The startup banner: one line, printed once per process, the first time a socket is created.
 *
 * The text is fixed here and nowhere else: no socket option, file or package field changes it.
 * The only way to hide it is the environment variable BAILEYS_NEO_QUIET (1, true or yes).
 * It goes straight to console.log, not the injected logger, so a silent or custom logger
 * never hides it and it always comes before the first log, QR code or pairing code.
 * Internal: not exported from the package.
 */
const BANNER = 'Thank you for using my baileys-neo library — by NABIL (NEO)';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const QUIET_VALUES = new Set(['1', 'true', 'yes']);

let bannerShown = false;

const isQuiet = (env) => QUIET_VALUES.has(String(env.BAILEYS_NEO_QUIET ?? '').trim().toLowerCase());

/** Cyan on a terminal that shows colors; plain text when piped or when NO_COLOR is set. */
const useColor = (env) => process.stdout?.isTTY === true && !env.NO_COLOR;

/** Print the banner the first time it is called in this process; every later call does nothing. */
export const showBanner = () => {
    if (bannerShown) {
        return;
    }
    bannerShown = true;
    const env = process.env;
    if (isQuiet(env)) {
        return;
    }
    console.log(useColor(env) ? `${CYAN}${BANNER}${RESET}` : BANNER);
};
