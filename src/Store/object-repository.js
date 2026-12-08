// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
/**
 * Map-backed repository (used for labels).
 *
 * Baileys-Neo. Based on the original Baileys store (MIT).
 */
export class ObjectRepository {
    constructor(entities = {}) {
        this.entityMap = new Map(Object.entries(entities));
    }
    findById(id) {
        return this.entityMap.get(id);
    }
    findAll() {
        return Array.from(this.entityMap.values());
    }
    upsertById(id, entity) {
        return this.entityMap.set(id, { ...entity });
    }
    deleteById(id) {
        return this.entityMap.delete(id);
    }
    count() {
        return this.entityMap.size;
    }
    toJSON() {
        return this.findAll();
    }
}
