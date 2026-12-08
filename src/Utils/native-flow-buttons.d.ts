// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { InteractiveButton, NativeFlowButton } from '../Types/index.js';
/** Turn one button (raw or shorthand) into a native flow button; the icon is sent upper-case. */
export declare const toNativeFlowButton: (button: InteractiveButton) => NativeFlowButton;
/** Normalize a list of buttons (raw or shorthand). */
export declare const toNativeFlowButtons: (buttons?: InteractiveButton[]) => NativeFlowButton[];
