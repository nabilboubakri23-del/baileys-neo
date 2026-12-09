// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { Rift } from './index.js';
import type { RiftCategory } from './codes.js';
/** An ANSI color name used by `format()`. */
export type RiftColor = 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan' | 'gray' | 'brightRed' | 'brightYellow' | 'brightBlue' | 'brightMagenta' | 'brightCyan' | 'orange';
export interface RiftFormatOptions {
    /** Color the output; default: on for a terminal or FORCE_COLOR, off with NO_COLOR. */
    colors?: boolean;
    /** Add the stack frames. Default `false`. */
    stack?: boolean;
    /** Add the cause line. Default `true`. */
    cause?: boolean;
}
export declare const RIFT_CATEGORY_COLORS: Readonly<Record<RiftCategory, RiftColor>>;
export declare const supportsColor: () => boolean;
export declare const formatRift: (error: Rift, options?: RiftFormatOptions) => string;
