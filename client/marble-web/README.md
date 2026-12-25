# marble-web

Browser-only build of the Marble client. No Tauri, no Rust.

The frontend and the Go backend are served from the **same origin**: the Go
server embeds `dist/` (`client/embed.go`) and exposes the API on the same
host/port (default `:6280`). The client therefore calls the API with relative
paths (`/auth/signup`, `/auth/login`, `/auth/refresh`, `/actv`) and never
configures a server address at runtime.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # -> dist/
```

`vite.config.ts` proxies `/auth`, `/account` and `/actv` (WebSocket) to
`http://localhost:6280` so `npm run dev` talks to a locally running
`go run main.go` while keeping the same relative URLs.

## Security model: Daily Passphrase only

The web client supports **Daily Passphrase mode only**. `keychain`,
`keychain-passphrase` and hybrid modes are removed from the UI, types, states,
key generation and storage.

- The Local Master Key is derived locally from the **Master Recovery Key**
  with Argon2id (`v0x13, m=65536, t=3, p=1`, 64-byte output split into a
  32-byte local key and a 32-byte server auth hash).
- The master key at rest in IndexedDB (`users.encrypted_master_key`) is
  wrapped with a key derived from the **Daily Passphrase**
  (Argon2id over a fixed salt).
- The Daily Passphrase is asked for every time the app is opened. It is kept
  only in memory while unlocked.
- **Nothing secret is persisted in `localStorage`**. There is no silent
  unlock, no OS keychain fallback and no persistent wrapper key.
- The Master Recovery Key can recover the local vault if the daily passphrase
  is forgotten.

## Argon2 compatibility

The Rust side derived keys with `Argon2id, v0x13, m=65536, t=3, p=1`.
`hash-wasm` is called with exactly those params and was verified to produce
byte-identical output, so recovery phrases and server auth hashes keep working.

## Storage

`sql.js` keeps the whole SQLite file in memory. After every mutation the file is
exported and written to IndexedDB (`marble-web-v2` / `kv` / `app.db`), debounced
100ms, plus a forced flush on `pagehide`.

`shortcut: whole-file rewrite per mutation; batch the flush if the sqlite file
grows large enough that this becomes visible.`

## Data compatibility

- IndexedDB `marble-web-v2` is preserved; it is not deleted on startup.
- `users.server_url` is dropped and rows with removed auth methods
  (`keychain`, `keychain-passphrase`) are removed on first start (their
  `pgp_profile`/`tokens`/`audience`/`session`/`message` rows cascade).
- Existing `passphrase` users keep their rows, encrypted metadata, tokens,
  sessions and messages untouched.
- Legacy `localStorage` entries under the old `keychain:Marble:` namespace are
  removed; no other key is touched.
- The legacy `marble-web` IndexedDB database (pre-fix) is left alone and unused.

## Known gaps

- WebCrypto requires a secure context: use `localhost` or HTTPS. On plain HTTP
  over a LAN IP, `crypto.subtle` is unavailable.
- `runOnStartup` has no meaning in a browser.
