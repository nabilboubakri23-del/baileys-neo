/** Native flow button names that map to an order or payment flow node. */
export declare const NATIVE_FLOW_BUTTON_MAP: Readonly<Record<string, string>>;
/** The biz node type an outgoing message needs (carousels included), or null. */
export declare const getInteractiveBizType: (message: object | null | undefined) => 'list' | 'buttons' | 'interactive' | string | null;
