// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
/**
 * Ordered dictionary: messages of one chat, oldest first, with O(1) lookup by id
 * and an optional size limit that drops the oldest entries.
 *
 * Baileys-Neo. Based on the original Baileys store (MIT).
 */
export function makeOrderedDictionary(idGetter, { limit = Infinity } = {}) {
    const array = [];
    const dict = new Map();

    const trim = () => {
        const excess = array.length - limit;
        if (excess > 0) {
            for (const item of array.splice(0, excess)) {
                dict.delete(idGetter(item));
            }
        }
    };

    const get = (id) => dict.get(id);

    const update = (item) => {
        const id = idGetter(item);
        const current = dict.get(id);
        if (!current) return false;
        array[array.indexOf(current)] = item;
        dict.set(id, item);
        return true;
    };

    const upsert = (item, mode = 'append') => {
        if (update(item)) return;
        if (mode === 'append') array.push(item);
        else array.unshift(item);
        dict.set(idGetter(item), item);
        trim();
    };

    const remove = (item) => {
        const id = idGetter(item);
        const current = dict.get(id);
        if (!current) return false;
        array.splice(array.indexOf(current), 1);
        dict.delete(id);
        return true;
    };

    return {
        array,
        get,
        upsert,
        update,
        remove,
        get size() {
            return array.length;
        },
        updateAssign: (id, changes) => {
            const item = dict.get(id);
            if (!item) return false;
            Object.assign(item, changes);
            const newId = idGetter(item);
            if (newId !== id) {
                dict.delete(id);
                dict.set(newId, item);
            }
            return true;
        },
        clear: () => {
            array.length = 0;
            dict.clear();
        },
        filter: (keep) => {
            for (let i = array.length - 1; i >= 0; i--) {
                if (!keep(array[i])) {
                    dict.delete(idGetter(array[i]));
                    array.splice(i, 1);
                }
            }
        },
        toJSON: () => array,
        fromJSON: (items) => {
            array.splice(0, array.length, ...items);
            dict.clear();
            for (const item of array) dict.set(idGetter(item), item);
            trim();
        }
    };
}
