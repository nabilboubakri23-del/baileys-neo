// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** Sort key of a {@link KeyedDB}: `key` maps a value to a string, `compare` orders two keys. */
export interface Comparable<T, K extends string = string> {
    key: (value: T) => K;
    compare: (a: K, b: K) => number;
}
/**
 * A list kept sorted by a key, with O(1) lookup by id.
 * API compatible with `@adiwajshing/keyed-db`.
 */
export declare class KeyedDB<T, K extends string = string> {
    #private;
    /**
     * @param spec sort key
     * @param id id getter (defaults to the sort key)
     */
    constructor(spec: Comparable<T, K>, id?: (value: T) => string);
    readonly length: number;
    get(id: string): T | undefined;
    /** Insert values whose id is not stored yet. Returns the inserted values. */
    insertIfAbsent(...values: T[]): T[];
    /** Insert or merge values by id. Returns the stored values. */
    upsert(...values: T[]): T[];
    /** Change a stored value in place and keep the order right: 1 position held, 2 moved, undefined not found. */
    update(id: string, callback: (value: T) => void): 1 | 2 | undefined;
    deleteById(id: string, assertPresent?: true): T;
    deleteById(id: string, assertPresent: boolean): T | undefined;
    delete(value: T | null | undefined): T | null;
    /** A new KeyedDB with the values that match. */
    filter(predicate?: (value: T, index: number) => boolean): KeyedDB<T, K>;
    /** Up to `limit` values after the value with id `afterId` (or from the start). */
    paginated(afterId?: string | null, limit?: number): T[];
    clear(): void;
    all(): T[];
    toJSON(): T[];
}
