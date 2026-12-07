import assert from 'node:assert/strict';
import { createMediaEngine, detectMediaType, detectMessageMediaType } from '../src/Utils/media-engine.js';

assert.equal(detectMediaType({ image: Buffer.alloc(0) }), 'image');
assert.equal(detectMediaType({ albumMessage: [] }), undefined);
assert.equal(detectMessageMediaType({ videoMessage: {} }), 'video');
assert.throws(() => detectMediaType({ image: {}, audio: {} }), /Expected one media type/);
assert.throws(() => detectMessageMediaType({ imageMessage: {}, stickerMessage: {} }), /Expected one media message/);

const mediaEngine = createMediaEngine({
    upload: async () => ({}),
    defaults: { logger: { debug() {}, info() {}, warn() {}, error() {} } }
});
assert.equal(mediaEngine.detect({ sticker: Buffer.from('x') }), 'sticker');
await assert.rejects(mediaEngine.prepareMany([], {}), /non-empty array/);
await assert.rejects(mediaEngine.prepare({ text: 'not media' }), /must contain/);
await assert.rejects(mediaEngine.reupload({ message: { conversation: 'hello' } }), /does not contain/);
await assert.rejects(mediaEngine.reupload({ message: { imageMessage: {} } }), /No reupload handler/);

// Validate actual preparation for mixed image/document entries.
const prepared = await mediaEngine.prepareMany([
    { image: Buffer.from('one'), jpegThumbnail: Buffer.alloc(0) },
    { document: Buffer.from('two'), fileName: 'two.txt', mimetype: 'text/plain' }
]);
assert.equal(prepared.length, 2);
assert.ok(prepared[0].imageMessage);
assert.ok(prepared[1].documentMessage);

const reuploadEngine = createMediaEngine({ upload: async () => ({}), reupload: async message => message });
const message = { key: { id: '1' }, message: { audioMessage: {} } };
assert.equal(await reuploadEngine.reupload(message), message);
console.log('ALL PASS media-engine');
