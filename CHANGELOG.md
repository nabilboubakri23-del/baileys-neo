# Changelog

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

All notable changes to Baileys-Neo. Releases before 2.17.0 are described on the [Releases](https://github.com/nabilboubakri23-del/baileys-neo/releases) page.

## Unreleased

### Added
- Feature inventory (`docs/FEATURES.md`): every public API by category with its documentation, test and live status, and the Phase 2 order. `test/feature-inventory.test.mjs` keeps it in step with the code.

## 2.17.0

Phase 1 hardening. No new message features and no change to what is sent.

### Changed
- Every error the library throws is a Boom error with a status code that names the problem (see README, Errors). Messages are unchanged. `AuthDecryptError`, `AuthFileCorruptError` and `LTHashMismatchError` are now Boom errors (`isBoom`, status 422) and keep their classes, names and fields.
- Library code imports protocol buffers from `protococktail` only. `WAProto/` stays as a compatibility re-export.
- `package.json` has an `exports` map: the main entry, `WAProto`, `src/*` deep imports and `package.json`.

### Fixed
- Six catch blocks that discarded errors now log them: websocket close (two places), a failing plugin `onError` handler, the `node:sqlite` fallback, the session-file permission change, and a failed SQLite rollback.

### Added
- `useSqliteAuthState` accepts an optional `logger`.
- `test/library-hardening.test.mjs` keeps these guarantees: Boom errors only, no empty catch blocks, one protobuf source, working entry points.

### Removed
- Three empty `import {}` statements.
