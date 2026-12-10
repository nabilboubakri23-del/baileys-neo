// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import { proto } from '#vendor/protococktail';
import type { NeoMessageOptions } from '../Types/index.js';
/** Names of the content flags that wrap or mark a message. */
export declare const MESSAGE_FLAGS: readonly ['spoiler', 'groupStatus', 'isLottie', 'viewOnceV2', 'viewOnceV2Extension', 'interactiveAsTemplate'];
export type MessageFlag = (typeof MESSAGE_FLAGS)[number];
/** True when the content asks for at least one flag. */
export declare const hasMessageFlags: (content: unknown) => boolean;
/**
 * Apply the flags in `content` to the generated message `m` (context flags first, then wrappers
 * from the inside out: template > lottie > view once > spoiler > group status).
 * Returns `m` unchanged when no flag is set; throws a 400 Rift on an invalid combination.
 */
export declare const applyMessageFlags: <T extends proto.IMessage | null | undefined>(m: T, content: (NeoMessageOptions & {
    viewOnce?: boolean;
}) | null | undefined) => T | proto.IMessage;
