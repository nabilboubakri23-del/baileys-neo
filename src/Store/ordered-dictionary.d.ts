// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** Ordered dictionary: oldest first, O(1) lookup by id, optional size limit that drops the oldest entries. */
export interface OrderedDictionary<T> {
    /** The items, oldest first. Read it; change it through the methods. */
    readonly array: T[];
    readonly size: number;
    get(id: string): T | undefined;
    /** Replace an item with the same id, or add it at the end (`'append'`) or the start (`'prepend'`). */
    upsert(item: T, mode?: 'append' | 'prepend'): void;
    /** Replace an item with the same id; false when there is none. */
    update(item: T): boolean;
    remove(item: T): boolean;
    /** Merge changes into the item with this id (re-indexed when its id changes); false when there is none. */
    updateAssign(id: string, changes: Partial<T>): boolean;
    clear(): void;
    /** Keep only the items that match. */
    filter(keep: (item: T) => boolean): void;
    toJSON(): T[];
    fromJSON(items: T[]): void;
}
export declare function makeOrderedDictionary<T>(idGetter: (item: T) => string, options?: {
    /** Keep at most this many items (default Infinity) */
    limit?: number;
}): OrderedDictionary<T>;
