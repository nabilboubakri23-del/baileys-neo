// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
/**
 * Minimal ZIP writer (deflate), enough for WhatsApp sticker packs. No dependencies.
 *
 * Baileys-Neo.
 */
import * as zlib from 'zlib';

const { crc32: nodeCrc32, deflateRawSync } = zlib;

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();

/** CRC-32 (zlib.crc32 where the runtime provides it, table fallback elsewhere). */
export const crc32 = (buffer) => {
    if (typeof nodeCrc32 === 'function') return nodeCrc32(buffer) >>> 0;
    let c = 0xffffffff;
    for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};

/**
 * Build a ZIP archive.
 * @param {{ name: string, data: Buffer }[]} files
 * @returns {Buffer}
 */
export const createZip = (files) => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const { name, data } of files) {
        const fileName = Buffer.from(name, 'utf8');
        const compressed = deflateRawSync(data);
        // keep whichever is smaller: deflate (8) or store (0)
        const method = compressed.length < data.length ? 8 : 0;
        const body = method === 8 ? compressed : data;
        const crc = crc32(data);

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4); // version needed
        local.writeUInt16LE(0x0800, 6); // utf-8 names
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(0, 10); // time + date
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(body.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(fileName.length, 26);
        local.writeUInt16LE(0, 28);
        locals.push(local, fileName, body);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4); // version made by
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(0, 12);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(body.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(fileName.length, 28);
        central.writeUInt32LE(offset, 42);
        centrals.push(central, fileName);

        offset += local.length + fileName.length + body.length;
    }
    const centralSize = centrals.reduce((size, part) => size + part.length, 0);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(centralSize, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, ...centrals, end]);
};
