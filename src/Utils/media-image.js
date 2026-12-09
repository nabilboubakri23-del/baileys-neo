// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';

/**
 * Image processing backends used for thumbnails, profile pictures and resizing.
 *
 * Baileys-Neo: adds @napi-rs/image as a backend between sharp and jimp.
 * It ships prebuilt Rust binaries (no libvips), so it installs on hosts where
 * sharp does not, and it is much faster than jimp.
 *
 * Automatic order: sharp > @napi-rs/image > jimp (first one installed wins).
 * Force a backend with setImageProcessingLibrary('sharp' | '@napi-rs/image' | 'jimp')
 * or the BAILEYS_IMAGE_LIBRARY environment variable.
 */

/** Supported backends, in automatic selection order. */
export const IMAGE_PROCESSING_LIBRARIES = ['sharp', '@napi-rs/image', 'jimp'];

/** Key each backend is exposed under in the object getImageProcessingLibrary() returns. */
const LIBRARY_KEY = { sharp: 'sharp', '@napi-rs/image': 'image', jimp: 'jimp' };

const ALIASES = { napi: '@napi-rs/image', 'napi-rs': '@napi-rs/image', image: '@napi-rs/image' };

const LOADERS = {
    sharp: () => import('sharp'),
    '@napi-rs/image': () => import('@napi-rs/image'),
    jimp: () => import('jimp')
};

/** A loaded module is usable only when it exposes the API the media helpers call. */
const IS_USABLE = {
    sharp: (mod) => typeof mod?.default === 'function',
    '@napi-rs/image': (mod) => typeof mod?.Transformer === 'function',
    jimp: (mod) => typeof mod?.Jimp === 'function'
};

let preferred = null;
let cached = null;

const normalizeName = (name) => {
    if (name === null || name === undefined || name === '') {
        return null;
    }
    const value = String(name).trim().toLowerCase();
    const resolved = ALIASES[value] || value;
    if (!IMAGE_PROCESSING_LIBRARIES.includes(resolved)) {
        throw new Rift('INVALID_ARGUMENT', `Unknown image processing library "${name}". Use one of: ${IMAGE_PROCESSING_LIBRARIES.join(', ')}`, { operation: 'setImageProcessingLibrary', field: 'name' });
    }
    return resolved;
};

const load = async (name) => {
    const mod = await LOADERS[name]().catch(() => undefined);
    return IS_USABLE[name](mod) ? { [LIBRARY_KEY[name]]: mod } : undefined;
};

/**
 * Force one backend, or pass null to go back to automatic selection.
 * @param {'sharp' | '@napi-rs/image' | 'jimp' | null} name
 */
export const setImageProcessingLibrary = (name) => {
    preferred = normalizeName(name);
    cached = null;
};

/**
 * Resolve the image backend. The result is cached; it holds exactly one of
 * `sharp`, `image` (@napi-rs/image) or `jimp`.
 */
export const getImageProcessingLibrary = async () => {
    if (cached) {
        return cached;
    }
    const forced = preferred || normalizeName(process.env.BAILEYS_IMAGE_LIBRARY);
    if (forced) {
        const lib = await load(forced);
        if (!lib) {
            throw new Rift('DEPENDENCY_MISSING', `Image processing library "${forced}" is not installed. Install it with: npm i ${forced}`, { operation: 'getImageProcessingLibrary' });
        }
        cached = lib;
        return cached;
    }
    for (const name of IMAGE_PROCESSING_LIBRARIES) {
        const lib = await load(name);
        if (lib) {
            cached = lib;
            return cached;
        }
    }
    throw new Rift('DEPENDENCY_MISSING', 'No image processing library available. Install one of: sharp, @napi-rs/image, jimp', { operation: 'getImageProcessingLibrary' });
};

/** Name of the backend in use ('sharp', '@napi-rs/image' or 'jimp'). */
export const getImageProcessingLibraryName = async () => {
    const lib = await getImageProcessingLibrary();
    return IMAGE_PROCESSING_LIBRARIES.find((name) => LIBRARY_KEY[name] in lib);
};
