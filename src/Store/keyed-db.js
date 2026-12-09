// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';
/**
 * KeyedDB: a list kept sorted by a key, with O(1) lookup by id.
 * API compatible with @adiwajshing/keyed-db, the structure the original Baileys store used.
 *
 * Baileys-Neo.
 */
export class KeyedDB {
    #spec;
    #idOf;
    #items = [];
    #byId = new Map();

    /**
     * @param {{ key: (value: any) => string, compare: (a: string, b: string) => number }} spec sort key
     * @param {(value: any) => string} [id] id getter (defaults to the sort key)
     */
    constructor(spec, id) {
        if (typeof spec?.key !== 'function' || typeof spec?.compare !== 'function') {
            throw new Rift('INVALID_ARGUMENT', 'KeyedDB needs { key(value), compare(a, b) }', { operation: 'new KeyedDB' });
        }
        if (id !== undefined && typeof id !== 'function') {
            throw new Rift('INVALID_ARGUMENT', 'KeyedDB id must be a function', { operation: 'new KeyedDB' });
        }
        this.#spec = spec;
        this.#idOf = id || spec.key;
    }

    get length() {
        return this.#items.length;
    }

    #indexOf(value) {
        const key = this.#spec.key(value);
        let low = 0;
        let high = this.#items.length;
        while (low < high) {
            const mid = (low + high) >>> 1;
            if (this.#spec.compare(this.#spec.key(this.#items[mid]), key) < 0) {
                low = mid + 1;
            }
            else {
                high = mid;
            }
        }
        // several values may share a sort key: walk to the exact one
        for (let i = low; i < this.#items.length && this.#spec.compare(this.#spec.key(this.#items[i]), key) === 0; i++) {
            if (this.#items[i] === value) {
                return i;
            }
        }
        return low;
    }

    #insert(value) {
        this.#items.splice(this.#indexOf(value), 0, value);
        this.#byId.set(this.#idOf(value), value);
    }

    #remove(value) {
        const index = this.#indexOf(value);
        if (this.#items[index] === value) {
            this.#items.splice(index, 1);
        }
        else {
            const fallback = this.#items.indexOf(value);
            if (fallback >= 0) this.#items.splice(fallback, 1);
        }
        this.#byId.delete(this.#idOf(value));
    }

    get(id) {
        return this.#byId.get(id);
    }

    /** Insert values whose id is not stored yet. Returns the inserted values. */
    insertIfAbsent(...values) {
        const inserted = [];
        for (const value of values) {
            if (value && !this.#byId.has(this.#idOf(value))) {
                this.#insert(value);
                inserted.push(value);
            }
        }
        return inserted;
    }

    /** Insert or merge values by id. Returns the stored values. */
    upsert(...values) {
        const stored = [];
        for (const value of values) {
            if (!value) continue;
            const existing = this.#byId.get(this.#idOf(value));
            if (existing) {
                this.#remove(existing);
                Object.assign(existing, value);
                this.#insert(existing);
                stored.push(existing);
            }
            else {
                this.#insert(value);
                stored.push(value);
            }
        }
        return stored;
    }

    /**
     * Change a stored value in place and keep the order right.
     * @returns {1 | 2 | undefined} 1 when the position held, 2 when it moved, undefined when not found
     */
    update(id, callback) {
        const value = this.#byId.get(id);
        if (!value) return undefined;
        const before = this.#spec.key(value);
        this.#remove(value);
        callback(value);
        this.#insert(value);
        return this.#spec.compare(before, this.#spec.key(value)) === 0 ? 1 : 2;
    }

    deleteById(id, assertPresent = true) {
        const value = this.#byId.get(id);
        if (!value) {
            if (assertPresent) throw new Rift('NOT_FOUND', 'Value not found', { operation: 'KeyedDB.deleteById' });
            return undefined;
        }
        this.#remove(value);
        return value;
    }

    delete(value) {
        if (value == null) return null;
        const stored = this.#byId.get(this.#idOf(value));
        if (!stored) return null;
        this.#remove(stored);
        return stored;
    }

    /** A new KeyedDB with the values that match. */
    filter(predicate = () => true) {
        const result = new KeyedDB(this.#spec, this.#idOf);
        this.#items.forEach((value, index) => {
            if (predicate(value, index)) {
                result.#items.push(value);
                result.#byId.set(this.#idOf(value), value);
            }
        });
        return result;
    }

    /** Up to `limit` values after the value with id `afterId` (or from the start). */
    paginated(afterId, limit = Infinity) {
        const start = afterId ? this.#items.indexOf(this.#byId.get(afterId)) + 1 : 0;
        return this.#items.slice(start, start + limit);
    }

    clear() {
        this.#items.length = 0;
        this.#byId.clear();
    }

    all() {
        return [...this.#items];
    }

    toJSON() {
        return this.all();
    }
}
