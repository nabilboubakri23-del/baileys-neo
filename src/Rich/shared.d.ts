// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { Readable } from 'stream';
import type { AdvancedButton, AdvancedContact, AdvancedListSection, AdvancedMediaSource } from '../Utils/message-compat.js';
/** Size limits the builders enforce. */
export declare const LIMITS: Readonly<{ buttons: 10; cards: 10; pollOptions: 12; albumItems: 30; listRows: 100 }>;
export declare const MEDIA_TYPES: readonly ('image' | 'video' | 'audio' | 'document' | 'sticker')[];
/** Fields every non-AI spec accepts (applied by the spec engine). */
export declare const COMMON_FIELDS: readonly ('mentions' | 'contextInfo' | 'externalAdReply' | 'flags')[];
/** Throws a 400 Rift. */
export declare const fail: (message: string) => never;
export declare const isPlainObject: (value: unknown) => value is Record<string, unknown>;
export declare const nonEmptyString: (value: unknown) => value is string;
type Spec = { type: string; [field: string]: unknown };
export declare const requireString: (spec: Spec, field: string, label?: string) => string;
export declare const optionalString: (spec: Spec, field: string) => string | undefined;
export declare const requireArray: (spec: Spec, field: string, min: number, max: number) => unknown[];
/** A media source: URL or path string, Buffer, { url }, or { stream }. */
export declare const toMediaSource: (source: AdvancedMediaSource, where?: string) => Uint8Array | { url: string } | { stream: Readable };
export declare const mediaOf: (spec: Spec, where: string) => Uint8Array | { url: string } | { stream: Readable };
export declare const headerMedia: (spec: Spec, where: string) => Record<string, unknown>;
export declare const validateButtons: (buttons: AdvancedButton[], where: string) => AdvancedButton[];
export declare const validateSections: (sections: AdvancedListSection[], where: string) => AdvancedListSection[];
export declare const vcardOf: (contact: AdvancedContact, index: number) => { displayName: string; vcard: string };
export {};
