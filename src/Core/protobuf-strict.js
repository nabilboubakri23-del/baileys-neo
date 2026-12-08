// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
//
// Reads a SyncActionData the way the WASM core's waproto codec (rev f326af6) did, before the lenient
// protococktail decoder sees it, so a decrypted app state action means the same thing as before:
// - the wire is strict: tags need a field number and a wire type 0-5, varints end within 10 bytes,
//   known fields arrive with their own wire type (repeated numbers may be packed), strings are UTF-8,
//   messages nest at most 100 deep; anything else is a decode failure;
// - what the core kept is kept: fields its schema does not know, and enum values outside a closed
//   enum, are dropped; a singular message field seen twice is merged; the last member of a oneof wins.
// The result is canonical protobuf bytes for protococktail to decode.
import { Boom } from '@hapi/boom';
import { SYNC_ACTION_SCHEMA } from './sync-action-schema.js';
const RECURSION_LIMIT = 100;
const MAX_MESSAGE_BYTES = 0x7fffffffn;
const WIRE = { v: 0, f64: 1, s: 2, b: 2, f32: 5 };
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const fail = (reason) => {
    throw new Boom(reason, { statusCode: 400, data: { protobufWire: true } });
};
const encodeVarint = (value) => {
    const out = [];
    let rest = BigInt.asUintN(64, BigInt(value));
    while (rest >= 0x80n) {
        out.push(Number(rest & 0x7fn) | 0x80);
        rest >>= 7n;
    }
    out.push(Number(rest));
    return Buffer.from(out);
};
const lengthDelimited = (number, payload) => Buffer.concat([encodeVarint((number << 3) | 2), encodeVarint(payload.length), payload]);
class Reader {
    constructor(bytes, start = 0, end = bytes.length) {
        this.bytes = bytes;
        this.pos = start;
        this.end = end;
    }
    get done() {
        return this.pos >= this.end;
    }
    varint() {
        let value = 0n;
        for (let i = 0; i < 10; i++) {
            if (this.pos >= this.end)
                fail('unexpected end of buffer');
            const byte = this.bytes[this.pos++];
            if (i === 9 && byte > 1)
                fail('varint exceeded maximum length of 10 bytes');
            value |= BigInt(byte & 0x7f) << BigInt(i * 7);
            if ((byte & 0x80) === 0)
                return value;
        }
        return fail('varint exceeded maximum length of 10 bytes');
    }
    tag() {
        const raw = this.varint();
        if (raw > 0xffffffffn)
            fail('invalid field number');
        const wire = Number(raw & 7n);
        const number = Number(raw >> 3n);
        if (wire > 5)
            fail(`invalid wire type: ${wire}`);
        if (number === 0)
            fail('invalid field number');
        return { number, wire };
    }
    take(length) {
        if (BigInt(length) > BigInt(this.end - this.pos))
            fail('unexpected end of buffer');
        const start = this.pos;
        this.pos += Number(length);
        return this.bytes.subarray(start, this.pos);
    }
    delimited(limit) {
        const length = this.varint();
        if (limit !== undefined && length > limit)
            fail('message length exceeds the size limit');
        return this.take(length);
    }
    skip(tag, depth) {
        switch (tag.wire) {
            case 0:
                this.varint();
                return;
            case 1:
                this.take(8);
                return;
            case 2:
                this.delimited();
                return;
            case 5:
                this.take(4);
                return;
            case 4:
                return fail('invalid wire type: 4');
            default: {
                if (depth === 0)
                    fail('recursion limit exceeded');
                for (;;) {
                    const child = this.tag();
                    if (child.wire === 4) {
                        if (child.number !== tag.number)
                            fail(`invalid end-group tag: field number ${child.number}`);
                        return;
                    }
                    this.skip(child, depth - 1);
                }
            }
        }
    }
}
const isEnum = (kind) => typeof kind === 'object' && kind !== null && 'enum' in kind;
const isMap = (kind) => typeof kind === 'object' && kind !== null && 'map' in kind;
const isScalar = (kind) => typeof kind === 'string' && kind in WIRE;
const wireOf = (kind) => (isEnum(kind) ? 0 : isScalar(kind) ? WIRE[kind] : 2);
const packable = (kind) => isEnum(kind) || kind === 'v' || kind === 'f32' || kind === 'f64';
const enumValue = (raw) => Number(BigInt.asIntN(32, raw));
/** Reads one value of a scalar kind; returns its bytes (without the tag), or undefined for a dropped enum value */
const readScalar = (reader, kind) => {
    const start = reader.pos;
    if (isEnum(kind)) {
        const value = reader.varint();
        return kind.enum.includes(enumValue(value)) ? reader.bytes.subarray(start, reader.pos) : undefined;
    }
    switch (kind) {
        case 'v':
            reader.varint();
            break;
        case 'f64':
            reader.take(8);
            break;
        case 'f32':
            reader.take(4);
            break;
        case 'b':
            reader.delimited();
            break;
        default: {
            const text = reader.delimited();
            try {
                UTF8.decode(text);
            }
            catch {
                fail('invalid UTF-8 in string field');
            }
        }
    }
    return reader.bytes.subarray(start, reader.pos);
};
const canonicalMapEntry = (payload, [keyKind, valueKind], depth) => {
    const reader = new Reader(payload);
    const parts = [];
    while (!reader.done) {
        const tag = reader.tag();
        const kind = tag.number === 1 ? keyKind : tag.number === 2 ? valueKind : undefined;
        if (kind === undefined) {
            reader.skip(tag, depth);
            continue;
        }
        if (tag.wire !== wireOf(kind))
            fail(`wire type mismatch on field ${tag.number}`);
        if (isScalar(kind) || isEnum(kind)) {
            const value = readScalar(reader, kind);
            if (value)
                parts.push(Buffer.concat([encodeVarint((tag.number << 3) | tag.wire), value]));
        }
        else {
            if (depth === 0)
                fail('recursion limit exceeded');
            parts.push(lengthDelimited(tag.number, canonicalMessage(reader.delimited(MAX_MESSAGE_BYTES), kind, depth - 1)));
        }
    }
    return Buffer.concat(parts);
};
const canonicalMessage = (payload, typeName, depth) => {
    const fields = SYNC_ACTION_SCHEMA[typeName] ?? {};
    const reader = new Reader(payload);
    // each kept occurrence, in wire order: { number, bytes } or, for a singular message, its pieces
    const kept = [];
    const singularMessages = new Map();
    while (!reader.done) {
        const tag = reader.tag();
        const declared = fields[tag.number];
        if (declared === undefined) {
            reader.skip(tag, depth);
            continue;
        }
        const repeated = Array.isArray(declared);
        const kind = repeated ? declared[0] : declared;
        const head = encodeVarint((tag.number << 3) | wireOf(kind));
        if (repeated && packable(kind) && tag.wire === 2) {
            const packed = new Reader(reader.delimited());
            while (!packed.done) {
                const value = readScalar(packed, kind);
                if (value)
                    kept.push({ number: tag.number, bytes: Buffer.concat([head, value]) });
            }
            continue;
        }
        if (tag.wire !== wireOf(kind))
            fail(`wire type mismatch on field ${tag.number}`);
        if (isScalar(kind) || isEnum(kind)) {
            const value = readScalar(reader, kind);
            if (value)
                kept.push({ number: tag.number, bytes: Buffer.concat([head, value]) });
            continue;
        }
        if (depth === 0)
            fail('recursion limit exceeded');
        const inner = reader.delimited(MAX_MESSAGE_BYTES);
        if (isMap(kind)) {
            kept.push({ number: tag.number, bytes: lengthDelimited(tag.number, canonicalMapEntry(inner, kind.map, depth - 1)) });
        }
        else if (repeated) {
            kept.push({ number: tag.number, bytes: lengthDelimited(tag.number, canonicalMessage(inner, kind, depth - 1)) });
        }
        else {
            // a singular message seen again merges into the first: decoding the joined payloads is the merge
            canonicalMessage(inner, kind, depth - 1);
            let entry = singularMessages.get(tag.number);
            if (!entry) {
                entry = { number: tag.number, kind, pieces: [] };
                singularMessages.set(tag.number, entry);
                kept.push(entry);
            }
            entry.pieces.push(inner);
        }
    }
    // a oneof keeps only its last member
    let chosen = kept;
    for (const group of fields.oneofs ?? []) {
        let last = -1;
        chosen.forEach((entry, i) => {
            if (group.includes(entry.number))
                last = i;
        });
        if (last < 0)
            continue;
        const winner = chosen[last].number;
        let boundary = -1;
        chosen.forEach((entry, i) => {
            if (group.includes(entry.number) && entry.number !== winner)
                boundary = i;
        });
        chosen = chosen.filter((entry, i) => !group.includes(entry.number) || (entry.number === winner && i > boundary));
    }
    return Buffer.concat(chosen.map((entry) => entry.pieces
        ? lengthDelimited(entry.number, canonicalMessage(Buffer.concat(entry.pieces), entry.kind, depth - 1))
        : entry.bytes));
};
/** Canonical bytes of a message read under the core's rules, or undefined when the core would not decode it */
export const canonicalProtobuf = (bytes, typeName = 'SyncActionData') => {
    try {
        return canonicalMessage(bytes, typeName, RECURSION_LIMIT);
    }
    catch (error) {
        if (error?.data?.protobufWire)
            return undefined;
        throw error;
    }
};
