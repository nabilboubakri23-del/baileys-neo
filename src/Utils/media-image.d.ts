// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
/** Supported image backends, in automatic selection order. */
export declare const IMAGE_PROCESSING_LIBRARIES: readonly ['sharp', '@napi-rs/image', 'jimp'];
export type ImageProcessingLibraryName = (typeof IMAGE_PROCESSING_LIBRARIES)[number];
/** Short names accepted by {@link setImageProcessingLibrary} for `@napi-rs/image`. */
export type ImageProcessingLibraryAlias = 'napi' | 'napi-rs' | 'image';
/**
 * The loaded backend module. It holds exactly one key: `sharp`, `image` (@napi-rs/image) or `jimp`.
 * The modules are optional peer dependencies, so their own types are not referenced here.
 */
export type ImageProcessingLibrary = {
    sharp: unknown;
    image?: undefined;
    jimp?: undefined;
} | {
    image: unknown;
    sharp?: undefined;
    jimp?: undefined;
} | {
    jimp: unknown;
    sharp?: undefined;
    image?: undefined;
};
/**
 * Force one backend, or pass `null` to go back to automatic selection
 * (sharp > @napi-rs/image > jimp). Throws on an unknown name.
 */
export declare const setImageProcessingLibrary: (name: ImageProcessingLibraryName | ImageProcessingLibraryAlias | null) => void;
/** Resolve (and cache) the image backend. Throws when the forced or any backend is not installed. */
export declare const getImageProcessingLibrary: () => Promise<ImageProcessingLibrary>;
/** Name of the backend in use. */
export declare const getImageProcessingLibraryName: () => Promise<ImageProcessingLibraryName | undefined>;
