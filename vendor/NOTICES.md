# Third-party notices

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

The complete record of third-party code in Baileys-Neo: the upstream copyright and MIT notice for code derived from MIT-licensed repositories, and the vendored runtime packages with their versions, sources, retained license files and WASM fingerprints. Update it with every vendor change, as [docs/vendor-update.md](../docs/vendor-update.md) describes. The short notice is [NOTICE.md](../NOTICE.md).

## Upstream copyright

| Repository | Copyright | License |
| --- | --- | --- |
| [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) | Copyright (c) 2026 Rajeh Taher/WhiskeySockets | MIT |
| [raoltech/baileys](https://github.com/raoltech/baileys) | Copyright (C) 2026 raoltech | GPL-3.0 |
| [itsliaaa/baileys](https://github.com/itsliaaa/baileys) | Copyright (c) Lia Wynn | MIT |
| [xhclintohn/Baileys](https://github.com/xhclintohn/Baileys) (toxic-baileys) | Copyright (c) 2025 xhclintohn (xh_clinton) / Rajeh Taher/WhiskeySockets | MIT; the view-once handler that `src/Utils/view-once.js` is based on, the pairing helper that `src/Utils/pairing.js` is based on, `src/Socket/payment.ts` that `src/Socket/payments.js` and `src/Utils/payment-requests.js` are based on, and the history chunk queue that `src/Utils/history-chunk-queue.js` is based on |

## MIT license

The following applies to the MIT-licensed projects listed above.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Vendored runtime packages

Baileys-Neo includes the following upstream runtime distributions. Their generated runtime code and data are retained from the exact npm releases listed here. Local changes are limited to import resolution and package metadata needed to resolve sibling vendor files.

| Package | Version | Source | License and notices |
| --- | --- | --- | --- |
| `@whiskeysockets/baileys-core` | `0.6.0` | [WhiskeySockets/Baileys, packages/core](https://github.com/WhiskeySockets/Baileys/tree/master/packages/core); [npm release](https://www.npmjs.com/package/%40whiskeysockets%2Fbaileys-core/v/0.6.0) | MIT; `vendor/baileys-core/LICENSE` and the complete upstream `THIRD_PARTY_LICENSES.md` are included. The latter includes licenses for the Rust crates compiled into both WASM binaries. |
| `libsignal` | `7.0.0` | [WhiskeySockets/Baileys, packages/libsignal](https://github.com/WhiskeySockets/Baileys/tree/master/packages/libsignal); [npm release](https://www.npmjs.com/package/libsignal/v/7.0.0) | MIT; upstream `LICENSE` retained at `vendor/libsignal/LICENSE`. Its build-time Baileys Core imports are locally redirected to `vendor/baileys-core`. |
| `protococktail` | `2.1057646942.0` | [WhiskeySockets/Baileys, packages/proto](https://github.com/WhiskeySockets/Baileys/tree/master/packages/proto); [npm release](https://www.npmjs.com/package/protococktail/v/2.1057646942.0) | MIT; upstream `LICENSE` retained at `vendor/protococktail/LICENSE`. Its `long`, `protobufjs`, and `@protobufjs/*` runtime closure is vendored under `vendor/protococktail/deps/`. |

The following additional distributions are vendored. Each package's upstream license/copyright files are retained beside its runtime files. Runtime dependency closures are listed where they are nested under the package directory.

| Package | Version | Source | License and retained notices |
| --- | --- | --- | --- |
| `long` | `5.3.2` | [npm release](https://www.npmjs.com/package/long/v/5.3.2) | Apache-2.0; `vendor/long/LICENSE`. |
| `lru-cache` | `11.5.4` | [npm release](https://www.npmjs.com/package/lru-cache/v/11.5.4) | BlueOak-1.0.0; `vendor/lru-cache/LICENSE.md`. |
| `ws` | `8.23.1` | [npm release](https://www.npmjs.com/package/ws/v/8.23.1) | MIT; `vendor/ws/LICENSE`. Declarations are provided by `@types/ws` `8.18.2` under `vendor/ws/types/`, with its license retained there. The `bufferutil` and `utf-8-validate` performance add-ons remain optional upstream peers and are not required. |
| `async-mutex` | `0.5.0` | [npm release](https://www.npmjs.com/package/async-mutex/v/0.5.0) | MIT; `vendor/async-mutex/LICENSE`. Its `tslib` `2.9.1` runtime dependency and 0BSD notice are retained under `vendor/async-mutex/deps/tslib/`. |
| `@cacheable/node-cache` | `1.7.6` | [npm release](https://www.npmjs.com/package/%40cacheable%2Fnode-cache/v/1.7.6) | MIT; `vendor/node-cache/LICENSE`. Runtime closure: `cacheable` `2.5.0`, `hookified` `1.15.1` and `2.2.0`, `keyv` `5.6.0`, `@cacheable/memory` `2.2.0`, `@cacheable/utils` `2.5.0`, `@keyv/bigmap` `1.3.1`, `@keyv/serialize` `1.1.1`, `hashery` `1.5.1`, and `qified` `0.10.1`; their individual MIT license files are retained under `vendor/node-cache/deps/`. |
| `protobufjs` | `7.6.6` | [npm release](https://www.npmjs.com/package/protobufjs/v/7.6.6) | BSD-3-Clause; `vendor/protococktail/deps/protobufjs/LICENSE`. Its runtime closure `@protobufjs/aspromise` `1.1.2`, `base64` `1.1.2`, `codegen` `2.0.5`, `eventemitter` `1.1.1`, `fetch` `1.1.1`, `float` `1.0.2`, `path` `1.1.2`, `pool` `1.1.0`, `utf8` `1.1.2`, plus `long` `5.3.2`, is retained below the same directory with upstream license files. `@types/node` `26.6.11` and `undici-types` `8.9.0` are retained for declaration resolution; their MIT licenses are included. |

## WASM integrity fingerprints

These SHA-256 values identify the current Baileys Core 0.6.0 binaries included in this package. Recheck the hashes after a deliberate upstream update and change this record only with the corresponding vendor files.

| File | SHA-256 |
| --- | --- |
| `vendor/baileys-core/dist/wasm/nosimd.wasm` | `173b62eae1df208ce981a5e584662d68171ef0077ff2caddccc3eb48d6a5da2d` |
| `vendor/baileys-core/dist/wasm/simd.wasm` | `b53b78f351b2748cc0ca664b274cd72076d2ab0779b98a82484dd27d2f4f18ec` |

### MIT license for `@whiskeysockets/baileys-core`

Copyright (c) João Lucas

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
