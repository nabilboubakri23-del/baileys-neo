// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** CRC-32 of a buffer. */
export declare const crc32: (buffer: Buffer) => number;
/** Build a ZIP archive (deflate or store per file). */
export declare const createZip: (files: {
    name: string;
    data: Buffer;
}[]) => Buffer;
