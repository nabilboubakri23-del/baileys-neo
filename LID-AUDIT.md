# LID / PN / Hosted identity audit

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

PR 2.1 documents the Step 2 identity contract and names the existing three-day cache TTL. Hosted validation and device-JID behavior are unchanged in this PR. PR 2.2 and PR 2.3 require separate approval and separate pull requests.

The audited base is `main` at `8c2dbaa3f7dcc9c565a843eb716a21862191c9ef`. Its package version is **2.19.5**, rather than the 2.19.1 named in the task. This PR does not change the version or backport to an older commit. [1]

## Identity rules

A mapping relates an account's PN user to its LID user. Storage uses account user IDs, not device-specific strings. A successful conversion preserves the source device and addressing family: `@s.whatsapp.net` corresponds to `@lid`, and `@hosted` corresponds to `@hosted.lid`. The existing Hosted helpers and domain constants define these formats; no new Hosted format is proposed. [2] [3]

The required device-output rule for PR 2.3 is: omit the device suffix when the device is `0` or undefined, and retain `:device` when the device is greater than zero. The existing `jidEncode` helper already omits zero and undefined. PR 2.1 does not change any JID construction. [2]

**Chosen unknown-identity rule: SAME JID, not throw.** An identity-returning resolver keeps its input JID when no counterpart mapping is available. It must not invent a counterpart or throw solely because a mapping is absent. Existing decryption and token resolvers demonstrate this fallback. [4] [5]

Raw mapping-store APIs keep their v2.x contracts: `getLIDForPN` and `getPNForLID` return `null` for an unresolved lookup. Batch getters return only resolved pairs, or `null` if no pair resolves, including empty input. Callers obtain the SAME JID fallback with `mapped ?? inputJid`. An unresolved pair must not be fabricated in a batch or persisted. Database and network failures remain errors, not missing mappings. These distinctions preserve the existing declarations and behavior. [3] [6]

This fallback concerns identity resolution, not every operation that needs an identity. `findUserId` retains the normalized known identity and returns `undefined` for the missing counterpart. `updateBlockStatus` currently requires a counterpart and can throw when it is unavailable. Those operation-specific contracts are outside this PR and remain unchanged. [7]

## Required behavior by case

The table specifies the intended Step 2 behavior, not a claim that PR 2.1 fixes it. Directional columns use the PN or LID source shown in that cell. An input already in the target family is retained by an identity-returning resolver; passing the wrong family to a raw directional getter does not prove a mapping.

The requested PN and LID numbers below are synthetic audit fixtures. Hosted suffixes come from existing code, and the group participant uses an existing repository test fixture. [2] [8]

| Case and example | What should happen PN → LID | What should happen LID → PN | What should happen on store | What should happen on unknown |
| --- | --- | --- | --- | --- |
| PN normal: `212600000000@s.whatsapp.net` | Resolve to `123456789@lid` when the account pair is known. | The paired `123456789@lid` resolves to `212600000000@s.whatsapp.net`, without `:0`. | Accept `{ pn: '212600000000@s.whatsapp.net', lid: '123456789@lid' }`; write both user-key directions. | SAME JID at the identity resolver; raw missing lookup returns `null`. |
| LID normal: `123456789@lid` | Its paired `212600000000@s.whatsapp.net` resolves to this LID. | Resolve this LID to `212600000000@s.whatsapp.net`, without `:0`. | Accept the normal PN/LID pair; store account IDs, not an assumed phone number derived from the LID digits. | SAME JID at the identity resolver; raw missing lookup returns `null`. |
| Hosted PN: `212600000000@hosted`; device example `212600000000:99@hosted` | Resolve to `123456789@hosted.lid`; the device example resolves to `123456789:99@hosted.lid`. Preserve Hosted addressing on cache, DB, and USync paths. | The corresponding Hosted LID resolves back to the Hosted PN with the same nonzero device. | Accept Hosted PN with its Hosted LID counterpart. A known account pair must be usable through Hosted addresses in both directions. | SAME Hosted input JID at the identity resolver; raw missing lookup returns `null`. |
| Hosted LID: `123456789@hosted.lid`; device example `123456789:99@hosted.lid` | Its paired Hosted PN resolves to this Hosted LID, preserving a nonzero device. | Resolve to `212600000000@hosted`, or `212600000000:99@hosted` for the device example. | Accept Hosted LID with its Hosted PN counterpart. Hosted acceptance must not depend on lookup direction. | SAME Hosted input JID at the identity resolver; raw missing lookup returns `null`. |
| Device JID: `212600000000:1@s.whatsapp.net` | Resolve to `123456789:1@lid`. | `123456789:1@lid` resolves back to `212600000000:1@s.whatsapp.net`. | Accept the pair; persist `212600000000 ↔ 123456789` independently of device `1`. | SAME input JID, retaining `:1`, at the identity resolver; raw missing lookup returns `null`. |
| Device 0: `212600000000:0@s.whatsapp.net` | A successful conversion returns `123456789@lid`, never `123456789:0@lid`. | `123456789:0@lid`, or the primary `123456789@lid`, successfully resolves to `212600000000@s.whatsapp.net`, never a PN with `:0`. | Accept the pair; persist account user IDs with no device suffix. Treat explicit zero and undefined as the primary device. | No counterpart is invented. The identity resolver keeps the input on a miss; raw missing lookup returns `null`. The device-output rule governs successful conversion. |
| Group participant: group `120363000000000002@g.us`, participant PN `212633333333@s.whatsapp.net`, LID `100000000033@lid` | Resolve the participant PN to `100000000033@lid`; leave the group address unchanged. | Resolve the participant LID to `212633333333@s.whatsapp.net`; leave the group address unchanged. | Learn the participant pair from metadata or notifications. Never store the `@g.us` address as a PN/LID account pair. | Keep the known participant identity and the group address; do not fabricate the missing counterpart. Raw missing lookup returns `null`. |
| Unknown mapping: `212600000000@s.whatsapp.net` or `123456789@lid` absent from DB and cache | PN lookup may ask the configured USync resolver. If that also supplies no pair, the identity resolver retains the PN. | With no reverse pair, the identity resolver retains the LID. | A supplied valid pair can establish the mapping even when DB is empty. A miss alone writes nothing. | SAME JID, not throw solely for absence. Single getters return `null`; unresolved batch entries are omitted, with `null` when all entries are unresolved. |

## Current code findings

`storeLIDPNMappings` accepts only normal `isLidUser` / `isPnUser` combinations. Forward lookup accepts normal PN and `isHostedPnUser`; reverse lookup accepts only `isLidUser`. Thus, a Hosted PN can resolve a normal stored account pair, but the Hosted LID cannot resolve it in reverse. Hosted PN with normal LID, Hosted LID with normal PN, and a fully Hosted pair are all currently rejected on store. [3]

Forward cache and DB results choose Hosted LID addressing from the input server. The USync path instead chooses Hosted addressing when `device === 99`. With a synthetic normal pair returned by USync, `212600000000@hosted` currently resolves to `123456789@lid`, while `212600000000:99@hosted` resolves to `123456789:99@hosted.lid`. PR 2.2 needs consistent Hosted behavior across these paths, not just a validator that permits the suffixes. [3]

Forward mapping already omits `:0`. Reverse mapping interpolates `${pnUser}:${lidDevice}` even when the source device is undefined or zero. That produces a primary PN with an explicit `:0`. The format differs even though the account identity is the same. [3]

The group helper validates normal account pairs, normalizes their user JIDs, and removes duplicates. The existing test fixture provides both PN-primary and LID-primary participants. The group socket learns these pairs and emits `lid-mapping.update`; the group address itself is not a user mapping. No group or message logic changes belong to PR 2.1. [8] [9] [10]

## Cache TTL decision

The cache TTL is **3 days**, or **259,200,000 milliseconds**, not 7 days. PR 2.1 introduces only this module-local constant and uses it in the existing cache options:

```js
const LID_CACHE_TTL = 3 * 24 * 60 * 60 * 1000; // 3 days

// Existing LRUCache options:
ttl: LID_CACHE_TTL,
```

The constant is not exported. `ttlAutopurge: true` and `updateAgeOnGet: true` remain unchanged. Reads therefore continue to refresh cache age; this is not a three-day lifetime for the persisted database mapping. [3]

## Round-trip evidence before the logic fixes

An out-of-repository harness stores the synthetic normal pair in a transactional in-memory key store and exercises the existing mapping implementation. The following observations are identical before and after the TTL-only edit:

```text
Normal PN primary:
212600000000@s.whatsapp.net
  -> 123456789@lid
  -> 212600000000:0@s.whatsapp.net
Exact string round-trip: FAIL, existing device-zero bug.
After jidNormalizedUser: PASS, original PN identity retained.

Normal LID primary:
123456789@lid
  -> 212600000000:0@s.whatsapp.net
  -> 123456789@lid
Exact string round-trip: PASS; intermediate PN still contains :0.

Device 1:
212600000000:1@s.whatsapp.net
  -> 123456789:1@lid
  -> 212600000000:1@s.whatsapp.net
Exact round-trip in both directions: PASS.

Hosted PN, using a known account pair:
212600000000@hosted
  -> 123456789@hosted.lid
  -> null
Exact round-trip: FAIL, existing Hosted reverse-validation gap.

Unknown normal identity:
Raw PN -> LID lookup: null.
Raw LID -> PN lookup: null.
Identity-returning fallback: original input JID, with no missing-mapping exception.
```

These are regression observations, not a claim that Hosted IDs or device-zero output are already fixed. PR 2.2 must prove Hosted store and round-trip success. PR 2.3 must prove canonical primary-device output and exact nonzero-device round trips.

## JID construction sites for PR 2.3

`src/Signal/lid-mapping.js` manually builds device JIDs in cache/DB forward results, USync forward results, and reverse results. `src/Signal/libsignal.js` also constructs the PN JID for a Signal address. `src/WABinary/decode.js` manually constructs AD-JID and interop-JID output. These sites are recorded for the later approved PR; none is changed here. [3] [11] [12]

The existing central encoder is `jidEncode`, not a new public API. The interop decoder also includes an integrator component, so preserving that grammar requires care when applying a central construction helper. Protected message files, builders, `src/Core`, dependencies, exports, engines, and `WAProto` remain outside the permitted edits. [2] [12]

## PR sequence and validation scope

PR 2.1 adds this audit and extracts the unchanged TTL expression into a local constant. No identity validator, JID output, public declaration, dependency, or existing test changes. Its validation compares the existing test suite and type check before and after the edit. The separate audit harness checks 19 current behaviors and compares their observations byte-for-byte. The PR description records the executed test results.

PR 2.2 is pending approval. Its scope is shared mapping-JID validation and consistent Hosted store/get/reverse-get behavior, with new Hosted regression tests.

PR 2.3 is not started. Its scope is the prescribed device-zero rule, reuse of central JID construction, and new round-trip and unknown-mapping tests. Step 3 is not started.

## References

[1]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/package.json#L1-L4 "Audited main package version"
[2]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/WABinary/jid-utils.js#L8-L95 "Existing JID domains, Hosted helpers, decoding and central encoding"
[3]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Signal/lid-mapping.js "Audited mapping implementation and cache configuration"
[4]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Utils/decode-wa-message.js#L8-L14 "Existing decryption identity fallback"
[5]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Utils/tc-token-utils.js#L119-L140 "Existing forward and reverse token identity fallbacks"
[6]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Signal/lid-mapping.d.ts#L11-L17 "Nullable v2.x mapping-store API declarations"
[7]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Socket/chats.js#L351-L415 "Existing findUserId and block-operation contracts"
[8]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/test/lid-pn.test.mjs#L9-L89 "Existing normal and group participant fixtures and assertions"
[9]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Utils/lid-pn.js#L16-L63 "Group pair collection, normalization and validation"
[10]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Socket/groups.js#L19-L46 "Group pair persistence and mapping events"
[11]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/Signal/libsignal.js#L14-L24 "Manual Signal PN JID construction"
[12]: https://github.com/nabilboubakri23-del/baileys-neo/blob/8c2dbaa3f7dcc9c565a843eb716a21862191c9ef/src/WABinary/decode.js#L125-L160 "Manual AD-JID and interop-JID decoding constructions"
