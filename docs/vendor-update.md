# Vendor update procedure

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Use this procedure when reviewing an upstream release that may change code or data bundled by Baileys-Neo. Do not copy a new version until its runtime closure, license terms, module format and platform requirements have been checked. Keep protocol and cryptographic implementations unchanged unless a separately reviewed feature change requires otherwise.

## Current pinned upstream versions

| Package | Bundled version | Upstream source | License |
| --- | --- | --- | --- |
| `@whiskeysockets/baileys-core` | `0.6.0` | [WhiskeySockets/Baileys packages/core](https://github.com/WhiskeySockets/Baileys/tree/master/packages/core) | MIT |
| `libsignal` | `7.0.0` | [WhiskeySockets/Baileys packages/libsignal](https://github.com/WhiskeySockets/Baileys/tree/master/packages/libsignal) | MIT |
| `protococktail` | `2.1057646942.0` | [WhiskeySockets/Baileys packages/proto](https://github.com/WhiskeySockets/Baileys/tree/master/packages/proto) | MIT |
| `long` | `5.3.2` | [npm package](https://www.npmjs.com/package/long/v/5.3.2) | Apache-2.0 |
| `lru-cache` | `11.5.4` | [npm package](https://www.npmjs.com/package/lru-cache/v/11.5.4) | BlueOak-1.0.0 |
| `ws` | `8.23.1` | [npm package](https://www.npmjs.com/package/ws/v/8.23.1) | MIT |
| `async-mutex` | `0.5.0` | [npm package](https://www.npmjs.com/package/async-mutex/v/0.5.0) | MIT |
| `@cacheable/node-cache` | `1.7.6` | [npm package](https://www.npmjs.com/package/%40cacheable%2Fnode-cache/v/1.7.6) | MIT |

The exact nested runtime and declaration dependencies are recorded in [vendor/NOTICES.md](../vendor/NOTICES.md). Treat that inventory as part of the vendor manifest; update it whenever the copied closure changes.

## Identify and inspect an upstream update

Check the upstream repository, release notes, package registry metadata and package tarball. Pin every candidate to an exact version. For packages distributed through npm, inspect metadata and unpack the exact tarball outside the repository:

```bash
npm view PACKAGE@VERSION version license dist.tarball dist.integrity
mkdir -p /tmp/baileys-vendor-review
npm pack PACKAGE@VERSION --pack-destination /tmp/baileys-vendor-review
mkdir /tmp/baileys-vendor-review/unpacked
tar -xzf /tmp/baileys-vendor-review/PACKAGE-VERSION.tgz \
   -C /tmp/baileys-vendor-review/unpacked
find /tmp/baileys-vendor-review/unpacked/package -maxdepth 4 -type f | sort
```

Inspect the package manifest, `exports`, `main`, `module`, `types`, files list, ESM/CJS builds, runtime data and all static, dynamic and CommonJS imports. Follow each runtime dependency recursively. Confirm that every external package specifier resolves either to a built-in Node module or to a file included in `vendor/`. Do not copy only a top-level package when it has runtime dependencies.

For the current vendored set, temporary exact development dependencies can be staged with:

```bash
npm install --save-dev --save-exact \
  @whiskeysockets/baileys-core@0.6.0 \
  libsignal@7.0.0 \
  protococktail@2.1057646942.0 \
  long@5.3.2 lru-cache@11.5.4 ws@8.23.1 \
  async-mutex@0.5.0 @cacheable/node-cache@1.7.6
```

Replace versions only after reviewing the release. Remove temporary direct dependencies that are not needed for ongoing tests or builds, and keep `package.json` and `package-lock.json` synchronized.

## Review licenses before copying

Read the upstream license, copyright notices and any third-party notices in the package tarball. Repeat this for every transitive runtime dependency and for the source crates named by WASM notices. Stop the update if the license does not permit the intended redistribution or if required attribution is unclear. Keep each license and notice beside its vendored files. Record package name, exact version, source URL, license and retained notice path in `NOTICE.md`.

## Copy built runtime files and update aliases

Copy only files required by the published runtime: built JavaScript, declarations needed by the package, required data, package metadata used for resolution, licenses and notices. Exclude tests, examples and development-only tools. Preserve the upstream package structure where relative imports depend on it. Do not rebuild cryptographic, protocol or WASM implementations from source as part of a routine vendor update.

Use the package's `exports` map to choose the correct ESM or CommonJS distribution. Update `package.json` `imports` aliases such as `#vendor/libsignal` only when the copied paths change. Rewrite internal imports to the local aliases or relative vendor paths, then search `src/` and `vendor/` for any remaining external references. Verify the entire transitive closure; the package must not depend on an undeclared `node_modules` tree inside the tarball.

For WASM updates, copy the binary from the exact upstream release without rebuilding or changing its bytes. Retain the SIMD and non-SIMD variants and all associated license notices. Compare each copied binary with its source using `sha256sum`, then update the hashes in `NOTICE.md`. A mismatch is a stop condition until the source and copy are reconciled.

```bash
sha256sum vendor/baileys-core/dist/wasm/*.wasm
```

The hashes in `vendor/NOTICES.md` are the expected fingerprints for the currently bundled Baileys Core `0.6.0` files. Change them only with an intentional vendor update.

## Check upstream behavior and breaking changes

Compare upstream release notes and API changes with the currently pinned compatibility fixture. Review changed exports, signatures, error behavior, protocol payloads, runtime requirements and platform-specific code. Run the compatibility test before accepting an update. Do not refresh protocol snapshots merely to make a test pass; investigate payload changes and use the live verification procedure where a change affects behavior visible to WhatsApp users.

## Verify imports, dependency closure and package contents

Search for prohibited runtime imports and inspect every result before release:

```bash
grep -R "from '@whiskeysockets/baileys-core'" src/ || true
grep -R "from 'libsignal'" src/ || true
grep -R "from 'protococktail'" src/ || true
grep -R "from 'pino'" src/ || true
rg -n "from |import\\(|require\\(" src vendor
npm ls --prod
npm pack --dry-run
npm pack
```

Confirm that the npm pack file list contains every required vendor runtime file, license, WASM binary and generated data module, and contains no `node_modules/`. Declarations under `vendor/` are published only when a `package.json` `imports` alias or the published type graph reaches them: the `files` array excludes them by default and re-includes the ones that are needed, so a new declaration that is required must be added to that list. Check package root, `WAProto`, declared wildcard subpaths, dynamic imports and `require()` behavior on supported Node versions. Optional peers such as `music-metadata` must remain optional and must load only when the related feature is called.

## Run tests and an independent consumer install

Run the complete suite and public API compatibility check. Then install the actual generated tarball in a clean temporary consumer. The consumer smoke must import the installed package, initialize a socket without connecting, exercise public message and event APIs, generate a Signal key to load WASM, and verify the clear missing-`music-metadata` error when the peer is absent.

```bash
npm test
node test/baileys-compat.test.mjs
npm run test:types
npm run test:consumer
```

Inspect the consumer's `node_modules` and `npm ls --prod` output. It must not resolve files from the Baileys-Neo checkout, and no mandatory external runtime package may appear. Report actual test outcomes and any failure causes; do not mark a failed suite as skipped.

## Update notices and prepare a release

Update `vendor/NOTICES.md` with every changed direct and transitive version, source URL, license, attribution and WASM checksum. Update the compatibility documentation and changelog when behavior or supported versions change. Check `npm pack --dry-run`, inspect the real tarball, and repeat the clean consumer test against that tarball.

Use a patch release for a backward-compatible vendor refresh or packaging fix that does not add user-facing features. Use a minor release for backward-compatible public functionality. A breaking API or runtime change requires a major release and migration notes. Run the release workflow only after tests, license checks and package verification pass; tag and publish the reviewed artifact, not an unverified working directory.
