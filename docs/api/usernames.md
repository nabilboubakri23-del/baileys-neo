# Usernames

A WhatsApp account can claim one `@username`, pin it, and be found by it. This layer adds the username calls to every socket. The `findUserByUsername` and `fetchContactUsernames` lookups already ship with the Chats layer and are documented in [Connection](connection.md); this layer does not replace them.

Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.

```ts
const check = await sock.checkUsername('neo.one')
if (check.available) await sock.setUsername(check.username, { sessionId: check.session_id })
```

## The rules

`normalizeUsername(raw)` strips leading `@`, trims, lowercases and validates: 3 to 30 characters, lowercase letters, digits, `.` and `_`, no leading or trailing dot, no double dots. Anything else raises `INVALID_ARGUMENT` with `field: 'username'`. The socket method takes the raw value; the exported `normalizeUsername(method, raw, field?)` takes the operation name first, which is what the other methods pass.

## Checking

### `checkUsername(username, includeSuggestions?, sessionId?)`

Returns `{ available, username, session_id, suggestions, rejectionReasons, suggestionsEligible? }`. Keep `session_id` and pass it to `setUsername` so the claim continues the same check. `available` is true when the server answers `SUCCESS`.

### `checkUsernameMulti(usernames)`

Checks several names in one call and returns the server's `xwa2_username_check_multi` payload. Each name is normalized; the error names the index, for example `field: 'usernames[1]'`.

## Claiming

### `setUsername(username, options?)`

Claims a username. Options are `source` (`USER_INPUT`, `SUGGESTION`, `FB`, `IG`), `sessionId`, `pin` and `reserved` (default true). A `source` outside `USERNAME_SOURCE` or a `pin` that is not 4 to 8 digits raises `INVALID_ARGUMENT`.

### `claimUsername(username, options?)`

Check then set in one call. Returns `{ claimed, check, setResult }`; a taken name returns `claimed: false` and sends no set call. The set call reuses the check's session id.

### `deleteUsername()`

Releases the account's username.

### `setUsernamePin(pin)`

Sets the pin, or clears it when `pin` is `null`.

## Reading

### `getMyUsername()`

The account's current username, or `null`.

### `getUsernameRecommendations(source?)`

The server's suggestions, optionally filtered by `source`.

## Query ids

`USERNAME_QUERY_IDS` holds the GraphQL query ids for each call. WhatsApp rotates them, so `setUsernameQueryIds({ CHECK: '...' })` overrides them in place and returns the new map. The ids are also on the socket.

`USERNAME_CHECK_RESULT` (`SUCCESS`, `INVALID`) and `USERNAME_SOURCE` (`FB`, `IG`, `USER_INPUT`, `SUGGESTION`) are frozen constants, exported and on the socket.
