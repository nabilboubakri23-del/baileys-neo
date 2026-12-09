// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** Where a message type is handled: a Neo handler, the core builder, a reply, or media. */
export type MessageTypeGroup = 'neo' | 'content' | 'reply' | 'media';
/** One registry entry. */
export type MessageTypeEntry = {
    /** Registry name */
    readonly type: string;
    /** The content key (or keys) that select it */
    readonly key: string;
    /** The WhatsApp message it becomes */
    readonly builds: string;
    /** Other entry points and aliases that reach it */
    readonly also: readonly string[];
    /** The `Rich` function that builds this type (message types only). */
    readonly rich?: string;
};
export type MessageTypeDefinition = MessageTypeEntry & {
    readonly group: MessageTypeGroup;
};
/** Content that selects what `sendMessage` sends, in the order it is checked (first match wins). */
export declare const MESSAGE_TYPES: readonly MessageTypeDefinition[];
/** Fields that change how a message is sent rather than selecting its type. */
export declare const MESSAGE_MODIFIERS: readonly MessageTypeEntry[];
/** Entry points other than `sendMessage`; each relays through `sendPreparedMessage`. */
export declare const MESSAGE_ENTRY_POINTS: readonly MessageTypeEntry[];
/** The registry types a content object names, in the order `sendMessage` checks them. */
export declare const detectMessageTypes: (content: unknown) => string[];
/** The registry entry for a type name. */
export declare const getMessageTypeEntry: (type: string) => MessageTypeDefinition | undefined;
