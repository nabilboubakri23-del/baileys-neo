// Maintained by NABIL (NEO) for Baileys-Neo, GPL-3.0. Based on WhiskeySockets/Baileys (see NOTICE.md).
import { Rift } from '../Rift/index.js';

let corePromise;
let coreModule;

const missingWasmMessage = (error) => {
    const originalError = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return [
        'WASM file missing. baileys-neo crypto requires vendor/baileys-core/*.wasm.',
        'Fix: Re-install baileys-neo, or ensure your bundler copies .wasm files.',
        `Original error: ${originalError instanceof Error ? originalError.message : String(originalError)}`
    ].join('\n');
};

const asWasmRift = (error) => new Rift('WASM_ASSET_MISSING', missingWasmMessage(error), {
    operation: 'ensureCrypto',
    hint: 'Re-install baileys-neo or configure your bundler to copy vendor/baileys-core/*.wasm.',
    cause: error
});

/** Load the vendored core and its WASM exactly once, on demand. */
export async function ensureCrypto() {
    if (!corePromise) {
        corePromise = import('#vendor/baileys-core')
            .then(async (core) => {
            coreModule = core;
            await core.ensureWasm();
            return core;
        })
            .catch((error) => {
            coreModule = undefined;
            corePromise = undefined;
            throw asWasmRift(error);
        });
    }
    const core = await corePromise;
    return core.getWasmInstance();
}

/** Return the initialized core for synchronous legacy APIs without loading it implicitly. */
export function getBaileysCore(operation = 'crypto') {
    if (coreModule?.isWasmInitialized()) {
        return coreModule;
    }
    throw new Rift('CRYPTO_NOT_INITIALIZED', 'Synchronous crypto requires initialized Baileys Core WASM. Call `await ensureCrypto()` before using this operation.', {
        operation,
        hint: 'Call `await ensureCrypto()` before synchronous crypto operations or socket construction.'
    });
}

/** Convert an asynchronous initialization failure into the package's established error type. */
export function isWasmInitialized() {
    return coreModule?.isWasmInitialized() === true;
}
