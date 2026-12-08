# Phase 1 Audit: Baileys-Neo as a Standalone Library

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

Audited on 2026-12-08 against `main` at `8953d1b` (v2.16.2).

## Purpose

Phase 1 turns Baileys-Neo into a mature, standalone package that a developer installs and uses without NEO-BOT. It adds no new features. Each workstream below is an audit finding with the change it calls for. A test-driven bot (a later phase) will then verify the library in a real application; unit, protocol, and live checks stay in place.

## Current state

| Area | Finding |
| --- | --- |
| Size | 138 source files in `src/`, about 27,500 lines outside the generated `src/WAM/constants.js` (22,852 lines). |
| Largest modules | `messages-recv.js` 2,024 lines; `messages-send.js` 1,664; `socket.js` 1,446; `chats.js` 1,195; `Builders/index.js` 1,053; `messages.js` 1,002. |
| Package entry | `main` and `types` only; no `exports` map, so every internal file is importable and becomes public API by accident. |
| Install hook | `preinstall` runs `engine-requirements.js` in every consumer install. |
| Dependencies | 11 runtime dependencies, all used. Protobufs come from `protococktail` (38 imports) while `WAProto/` is still imported in 28 places: two sources for the same types. |
| Peer dependencies | Six peers (`sharp`, `jimp`, `@napi-rs/image`, `audio-decode`, `better-sqlite3`, `link-preview-js`), all optional through `peerDependenciesMeta`. `sharp` is pinned to `*`. |
| Message APIs | Three ways to build interactive messages: `sendMessage` content (`generateWAMessageContent`), `MessageBuilders` in `src/Socket/message-builders.js`, and the `Builders` export (`Button`, `ButtonV2`, `Carousel`, `AIRich`). |
| Errors | 125 `throw new Boom` and 90 `throw new Error`; no shared error codes. 6 empty `catch { }` blocks (`socket.js` 750 and 932, `plugins.js` 185, `use-sqlite-auth-state.js` 47, 129, 156). |
| Open protocol work | 42 TODO/FIXME comments, most on LID/PN mapping in `messages-recv.js`, `groups.js`, `communities.js`. |
| Deprecated | `useMultiFileAuthState` (prefer SQLite or encrypted state) and a `tc-token-utils` helper (prefer `commitTcTokenWithIndex`). |
| Types | A hand-written `.d.ts` beside every file (enforced by the repo-hygiene test); 82 uses of `any`. |
| Tests | 18 unit and integration suites, protocol snapshots, type check, live check; CI on Node 20, 22, 24 plus package and audit jobs. |
| Docs | README of 1,895 lines in 27 sections; COMPATIBILITY.md, SECURITY.md, NOTICE.md. No CHANGELOG, CONTRIBUTING, or runnable examples. |
| Attribution | 11 source files carry the NABIL header; inline changes are marked `Baileys-Neo (NABIL):`. |

## Workstreams

Ordered by risk to users. Each one is its own pull request with its own tests; anything that breaks a public API waits for v3.0.0.

| # | Workstream | Change | Release |
| --- | --- | --- | --- |
| 1 | Error handling | One `NeoError` built on Boom with stable `code` values; replace bare `Error` throws in public paths; log or justify every empty `catch`. | 2.17.0 |
| 2 | Public API surface | List every intended export in one file and test it; add an `exports` map with a compatibility subpath for current deep imports. | 2.18.0 (map in 3.0.0) |
| 3 | Message API unification | `sendMessage` content stays the single entry point; `MessageBuilders` and `Builders` become thin wrappers over it, with one test matrix for all three. | 2.19.0 |
| 4 | Protobuf source | Choose `protococktail` as the single source; `WAProto/` becomes a re-export, then is removed in 3.0.0. | 2.19.x |
| 5 | Auth, storage, encryption | Review key handling, file permissions, and migration paths; encrypted SQLite as the documented default; `useMultiFileAuthState` kept but marked for development only. | 2.20.0 |
| 6 | Plugins | Stable plugin interface version, documented lifecycle, and permission checks covered by tests. Plugins stay unsandboxed: trusted code only. | 2.20.x |
| 7 | Type definitions | Replace `any` in public types; type tests for every exported function. | 2.21.0 |
| 8 | Node.js and dependencies | Node 20, 22, 24 kept; `preinstall` replaced by a runtime check; `sharp` peer range pinned; dependency review. | 2.21.x |
| 9 | Performance and memory | Benchmarks for message encode and decode, event buffer, and caches; heap snapshot over a long session; cache limits documented. | 2.22.0 |
| 10 | Protocol compatibility | LID/PN TODOs resolved or tracked as issues; WA Web version policy (update only after a live run); upstream changes reviewed against COMPATIBILITY.md. | ongoing |
| 11 | Documentation | README split into `docs/` guides; CHANGELOG; CONTRIBUTING; runnable `examples/`; one style for every example. | 2.22.x |
| 12 | v3.0.0 | `exports` map enforced, deprecated helpers and `WAProto/` removed, migration guide. | 3.0.0 |

## Rules for Phase 1

- No new message features; fixes and structure only.
- Every change keeps `npm test`, the type check, protocol snapshots, and CI green.
- A payload builder that changes intentionally comes with `npm run protocol:update`.
- Behaviour visible on a phone is confirmed with the live check before release.

## Exit criteria

- A new project installs Baileys-Neo, follows the README, and sends and receives messages without NEO-BOT.
- One documented way to send each message type.
- Every public export typed without `any` and covered by a test.
- No silent error paths.
- A CHANGELOG entry and a migration note for every behaviour change.
