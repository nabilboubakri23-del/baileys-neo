# Security Policy

Baileys-Neo
Copyright (C) 2026 NABIL (NEO). Maintained by NABIL (NEO).

## Reporting a vulnerability

Report vulnerabilities privately through [GitHub security advisories](https://github.com/nabilboubakri23-del/baileys-neo/security/advisories/new). Do not open a public issue. Include the affected version, a description and, if possible, a minimal reproduction. Reports are acknowledged as soon as possible and fixed in a patch release.

Supported versions: the latest minor release receives security fixes.

## Noise handshake certificate validation

Baileys-Neo's Noise handshake verifies the full certificate chain before it
accepts a server: the intermediate must be issued and signed by the pinned
root, the leaf must be issued and signed by the intermediate, and the leaf key
must match the server static key from the handshake. `Curve.verify` also
returns the underlying signature result, so invalid signatures are rejected.

This addresses the upstream advisory
[GHSA-xq6x-f65q-gm4j](https://github.com/WhiskeySockets/Baileys/security/advisories/GHSA-xq6x-f65q-gm4j).
The regression suite is maintained by **NABIL (NEO)** and covers valid chains,
invalid signatures, wrong issuers and mismatched server keys. The
`noiseCertificateRoot` option is intended only for controlled mock or test
servers; production connections use the pinned WhatsApp root by default.

## Protecting session data

An auth state holds the credentials and Signal keys of a WhatsApp account. Anyone who reads it can act as that account.

- **Encrypt it at rest.** Every built-in auth state accepts `encryptionKey`:

  ```js
  import { generateAuthKey, useSqliteAuthState } from 'baileys-neo'

  // once: generateAuthKey() -> store the value in a secret manager or an environment variable
  const auth = await useSqliteAuthState('./session.db', { encryptionKey: process.env.NEO_AUTH_KEY })
  ```

  Records are encrypted with AES-256-GCM, a fresh IV per record, and bound to their own name, so they cannot be read, edited or swapped without the key. A passphrase of 12+ characters also works and is stretched with scrypt. A wrong key raises `AuthDecryptError` and never replaces the session.
- **Keep the key apart from the data.** Never commit either. Add session folders and files to `.gitignore`.
- **File permissions.** Session files and SQLite databases created by Baileys-Neo are owner-only (`0600`, folders `0700`) on Unix systems. Run the bot under a dedicated service user.
- **Migrate existing sessions** by opening them with `encryptionKey`: plaintext records are read and encrypted on their next write. Set `requireEncryption: true` once migration is complete to refuse plaintext. `migrateFrom` reads an encrypted `useMultiFileAuthState` folder when given the same key; to change the key, copy the session with `migrateAuthState` between two stores opened with the old and the new key.

## Plugins are not a sandbox

Plugins run in the same Node.js process as your bot, with full access to the file system, the network and child processes. The plugin system isolates plugins from each other and from accidental misuse of the socket; it does not contain hostile code.

- Only load plugins you have reviewed or that come from a source you trust.
- Sensitive socket members need a declared permission: `credentials` (auth state, Signal repository, logout, pairing, pre-keys) and `transport` (raw WebSocket, `sendNode`, `query`, connection control).
- Cap what plugins may do with `pluginPolicy`:

  ```js
  makeWASocket({
    auth,
    plugins,
    pluginPolicy: { allow: ['commands', 'logger'], permissions: [] }
  })
  ```

- To run untrusted code, run it in a separate process or container and talk to the bot over a narrow API.

## Responsible use

Baileys-Neo is not affiliated with WhatsApp. Respect WhatsApp's Terms of Service, do not send unsolicited messages, and use a dedicated number for automation and live tests.
