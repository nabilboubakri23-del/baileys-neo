// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** Map-backed repository (used for labels). */
export declare class ObjectRepository<T extends object> {
    readonly entityMap: Map<string, T>;
    constructor(entities?: Record<string, T>);
    findById(id: string): T | undefined;
    findAll(): T[];
    /** Stores a shallow copy of the entity. */
    upsertById(id: string, entity: T): Map<string, T>;
    deleteById(id: string): boolean;
    count(): number;
    toJSON(): T[];
}
