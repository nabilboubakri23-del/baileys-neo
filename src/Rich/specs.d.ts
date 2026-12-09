// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { AdvancedMessagePlan, AdvancedMessageSpec, AdvancedTypeBuilder } from '../Utils/message-compat.js';
/** Built-in spec builders, one per type. */
export declare const BUILDERS: Readonly<Record<string, AdvancedTypeBuilder>>;
/** Spec type aliases (buttons, contacts, react, voice). */
export declare const ALIASES: Readonly<Record<string, string>>;
/** Built-in types, aliases included. */
export declare const ADVANCED_MESSAGE_TYPES: readonly string[];
/** The payload plan for a spec, without sending. */
export declare const buildAdvancedMessage: (spec: AdvancedMessageSpec, options?: { types?: Record<string, AdvancedTypeBuilder> }) => AdvancedMessagePlan;
