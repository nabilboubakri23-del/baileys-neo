// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { proto } from '#vendor/protococktail';
import { type BinaryNode } from './types.js';
export declare const getBinaryNodeChildren: (node: BinaryNode | undefined, childTag: string) => BinaryNode[];
export declare const getBinaryNodeChild: (node: BinaryNode | undefined, childTag: string) => BinaryNode | undefined;
export declare const getAllBinaryNodeChildren: ({ content }: BinaryNode) => BinaryNode[];
export declare const getBinaryNodeChildBuffer: (node: BinaryNode | undefined, childTag: string) => Uint8Array<ArrayBufferLike> | Buffer<ArrayBufferLike> | undefined;
export declare const getBinaryNodeChildString: (node: BinaryNode | undefined, childTag: string) => string | undefined;
export declare const getBinaryNodeChildUInt: (node: BinaryNode, childTag: string, length: number) => number | undefined;
export declare const assertNodeErrorFree: (node: BinaryNode) => void;
export declare const reduceBinaryNodeToDictionary: (node: BinaryNode, tag: string) => {
    [_: string]: string;
};
export declare const getBinaryNodeMessages: ({ content }: BinaryNode) => proto.WebMessageInfo[];
export declare function binaryNodeToString(node: BinaryNode | BinaryNode['content'], i?: number): string;
/** Baileys-Neo: business node name for {@link getAdditionalNode} (`'interactive'`, `'buttons'`, `'list'`, a native flow / order name, or anything else for a plain biz node). */
export type AdditionalNodeName = 'interactive' | 'buttons' | 'list' | 'review_and_pay' | 'review_order' | 'payment_info' | 'payment_status' | 'payment_method' | 'cta_catalog' | 'mpm' | 'call_request' | 'view_catalog' | 'wa_pay_detail' | 'send_location' | (string & {});
/** Baileys-Neo: true when a node list carries a business (biz / interactive / buttons / list / bot) node. */
export declare const getBinaryNodeFilter: (node: BinaryNode[] | unknown) => boolean;
/** Baileys-Neo: business (biz) nodes that make buttons, lists and native flow messages render. */
export declare const getAdditionalNode: (name: AdditionalNodeName) => BinaryNode[];
