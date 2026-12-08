// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
type ScalarKind = 'v' | 'f32' | 'f64' | 's' | 'b';
type FieldKind = ScalarKind | string | { enum: number[] } | { map: [ScalarKind, FieldKind] };
/** Wire shape of SyncActionData and every message it reaches (generated) */
export declare const SYNC_ACTION_SCHEMA: Record<string, Record<number, FieldKind | [FieldKind]> & { oneofs?: number[][] }>;
export {};
