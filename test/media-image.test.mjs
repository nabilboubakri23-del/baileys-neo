// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// @napi-rs/image backend: selection, thumbnails, profile pictures, BaseBuilder.resize.
import assert from 'node:assert/strict'
import { Transformer } from '@napi-rs/image'
import {
	BaseBuilder,
	extractImageThumb,
	generateProfilePicture,
	getImageProcessingLibrary,
	getImageProcessingLibraryName,
	IMAGE_PROCESSING_LIBRARIES,
	setImageProcessingLibrary
} from '../src/index.js'

const ok = (name) => console.log('ok', name)

const pixels = (width, height) => {
	const data = new Uint8Array(width * height * 4)
	for (let i = 0; i < data.length; i += 4) data.set([200, 40, 90, 255], i)
	return data
}
const png = await Transformer.fromRgbaPixels(pixels(300, 200), 300, 200).png()
const size = async (buffer) => {
	const { width, height, format } = await new Transformer(buffer).metadata()
	return { width, height, format }
}

assert.deepEqual(IMAGE_PROCESSING_LIBRARIES, ['sharp', '@napi-rs/image', 'jimp'])
ok('backend order is sharp > @napi-rs/image > jimp')

setImageProcessingLibrary('napi')
assert.ok(typeof (await getImageProcessingLibrary()).image?.Transformer === 'function')
assert.equal(await getImageProcessingLibraryName(), '@napi-rs/image')
ok('setImageProcessingLibrary forces @napi-rs/image (alias "napi")')

const thumb = await extractImageThumb(png, 32)
assert.deepEqual(thumb.original, { width: 300, height: 200 })
const t = await size(thumb.buffer)
assert.equal(t.format, 'jpeg')
assert.equal(t.width, 32)
ok('extractImageThumb: 32px JPEG thumbnail with original size')

const { img } = await generateProfilePicture(png, { width: 640, height: 640 })
assert.deepEqual(await size(img), { width: 640, height: 640, format: 'jpeg' })
ok('generateProfilePicture: 640x640 JPEG, cropped to cover')

const resized = await BaseBuilder.resize(png, 100, 100, 'inside')
assert.deepEqual(await size(resized), { width: 100, height: 67, format: 'png' })
ok('BaseBuilder.resize falls back to @napi-rs/image when sharp is absent')

assert.throws(() => setImageProcessingLibrary('gimp'), /Unknown image processing library/)
ok('unknown backend name is rejected')

setImageProcessingLibrary('sharp')
await assert.rejects(getImageProcessingLibrary(), /"sharp" is not installed/)
ok('forcing a missing backend gives a clear error')

setImageProcessingLibrary(null)
assert.equal(await getImageProcessingLibraryName(), '@napi-rs/image')
ok('automatic selection picks the first installed backend')

console.log('ALL PASS media-image')
