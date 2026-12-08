// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/** Native flow button names that map to an order or payment flow node. */
export declare const NATIVE_FLOW_BUTTON_MAP: Readonly<Record<string, string>>;
/** The biz node type an outgoing message needs (carousels included), or null. */
export declare const getInteractiveBizType: (message: object | null | undefined) => 'list' | 'buttons' | 'interactive' | string | null;
/** Indexes of carousel cards without an image or video header (such carousels show as an empty bubble on Android). */
export declare const getCarouselCardsWithoutMedia: (cards: Array<{ header?: { imageMessage?: unknown; videoMessage?: unknown } | null } | null | undefined> | null | undefined) => number[];
