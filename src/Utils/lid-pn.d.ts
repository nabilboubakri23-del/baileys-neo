// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import type { GroupMetadata } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
/** A user's LID and phone number jids. */
export type LidPnPair = { lid: string; pn: string };
/** Valid, de-duplicated pairs (device parts removed); a pair given in either order is accepted. */
export declare const collectLidPnPairs: (candidates: readonly (Partial<Record<'lid' | 'pn', string | null | undefined>> | null | undefined)[] | null | undefined) => LidPnPair[];
/** Pairs named by group metadata: the owner, the subject and description owners, every participant. */
export declare const getGroupMetadataLidPnPairs: (metadata: GroupMetadata | null | undefined) => LidPnPair[];
/** Pairs named by a `w:gp2` group notification: the acting participant and each affected participant. */
export declare const getGroupNotificationLidPnPairs: (node: BinaryNode | null | undefined) => LidPnPair[];
