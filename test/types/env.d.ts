// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions: environment shims for the type check only (not shipped).
//
// The check runs with skipLibCheck off so every src/**/*.d.ts is verified. Two third-party
// declaration gaps would otherwise fail it; consumers with skipLibCheck on never see them.
//  - @whiskeysockets/baileys-core references a global `EncodingNode` it never declares, and
//    needs the DOM lib (wasm-bindgen output uses WebAssembly / BufferSource / RequestInfo).
//  - With the DOM lib, the global RequestInit is the DOM one, which lacks undici's `dispatcher`
//    that the Baileys link preview options refer to.
import type { Dispatcher } from 'undici-types'

declare global {
    type EncodingNode = unknown
    interface RequestInit {
        dispatcher?: Dispatcher
    }
}
