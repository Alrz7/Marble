# marble-web

Browser-only build of the Marble client. No Tauri, no Rust.

Everything under `src/` is copied from `../Marble/src` and differs only in the
four Tauri touchpoints, which were replaced one-for-one:

| was (Tauri) | now (browser) | file |
|---|---|---|
| `invoke("derive_raw_key_from_password")` → Rust `argon2` | `hash-wasm` `argon2id` | `src/logic/enc/encAuth.ts` |
| `tauri-plugin-keyring-api` (OS keychain) | `localStorage` | `src/logic/enc/keyChain.ts` |
| `@tauri-apps/plugin-sql` (native sqlite file) | `sql.js` + IndexedDB | `src/logic/db/dbCore.ts` |
| `@tauri-apps/plugin-http` `fetch` | global `fetch` | auth modules |
| `@tauri-apps/plugin-clipboard-manager` | `navigator.clipboard` | `MessageBubble.tsx` |

## Argon2 compatibility

The Rust side derived keys with `Argon2id, v0x13, m=65536, t=3, p=1`.
`hash-wasm` is called with exactly those params and was verified to produce
byte-identical output, so recovery phrases and server auth hashes keep working.

## Storage

`sql.js` keeps the whole SQLite file in memory. After every mutation the file is
exported and written to IndexedDB (`marble-web` / `kv` / `app.db`), debounced
100ms, plus a forced flush on `pagehide`.

`shortcut: whole-file rewrite per mutation; batch the flush if the sqlite file
grows large enough that this becomes visible.`

## Known gaps

- **CORS**: the Go API sends no `Access-Control-Allow-*` headers, so a browser
  served from another origin cannot call `/auth/login`, `/auth/signup`,
  `/auth/refresh`. Serve `dist/` from the same origin as the API, or add CORS
  middleware server-side. The WebSocket works (`CheckOrigin` already returns true).
- `keychain` / `keychain-passphrase` auth methods are no longer OS-backed: the
  wrapping key sits in `localStorage`. `passphrase` mode is unaffected.
- WebCrypto requires a secure context: use `localhost` or HTTPS. On plain HTTP
  over a LAN IP, `crypto.subtle` is unavailable.
- `runOnStartup` has no meaning in a browser.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # -> dist/
```
