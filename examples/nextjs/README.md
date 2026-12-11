# Sign in with Space: Next.js

**English** | [Bahasa Indonesia](README.id.md)

Next.js (App Router, TypeScript strict) example of the [auth contract](../../docs/CONTRACT.md). It uses the stateless signed-cookie session, so the route handlers, JSON shapes and `login_error` codes match the Python and Node examples. Background on the provider is in [PROTOCOL.md](../../docs/PROTOCOL.md).

Dev port: 8050.

## Run it against the mock provider

From the repo root, start the mock (port 8011):

```sh
node mock-space/server.mjs
```

Then, in `examples/nextjs`:

```sh
pnpm install
cat > .env.local <<'ENV'
APP_BASE_URL=http://localhost:8050
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
SESSION_SECRET=any-random-string-of-at-least-32-characters
ENV
pnpm dev
```

Open <http://localhost:8050>. You land on the mock's picker: Alice (admin), Bob (member) or Carol (unknown role, becomes member). Add `&as=alice` to the authorize URL to skip the picker.

## Against a real provider

1. Register the app in the provider's admin. Redirect URI: `<APP_BASE_URL>/api/auth/callback`, for example `https://app.example.com/api/auth/callback` (exact match, https in production).
2. Copy `.env.example` to `.env.local` and fill in `SPACE_OIDC_ISSUER` (like `https://space.example.com/auth/oidc`), `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`, `APP_BASE_URL` and a `SESSION_SECRET` of 32+ characters (`openssl rand -base64 48`).
3. `pnpm build && pnpm start` (port 8050; put your reverse proxy in front).

If any variable is missing, `/api/auth/login` answers `503` and `/api/auth/me` answers `503 {"error":"not_configured"}`. There are no defaults.

## Scripts

| Command | Does |
| --- | --- |
| `pnpm dev` | `next dev -p 8050` |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest. Starts the mock on a free port and calls the route handlers directly |

## Layout

```
app/api/auth/{login,callback,me,logout}/route.ts   the contract's routes
app/api/{health,hello}/route.ts, app/api/admin/stats/route.ts
app/page.tsx             server component: greeting, email, role badge, login_error banner
app/signed-out/page.tsx  "You're signed out" + button
components/              SignInPanel (banner + button), Dashboard (client: API buttons, sign out)
proxy.ts                 cookie-only gate for page requests (Next 16's name for middleware.ts)
lib/config.ts            env, read per call; undefined until complete
lib/session.ts           HMAC cookie, roles, safeNext, getSession()
lib/edge-session.ts      the same cookie check in Web Crypto, for proxy.ts
lib/oidc.ts              discovery cache, PKCE, token exchange, ID token check (jose)
lib/http.ts              redirect/json helpers, requireRole()
tests/                   vitest + mock provider
```

## Decisions where the contract is silent

- `proxy.ts`, not `middleware.ts`. Next 16 renamed the file. On Next 15 or older, rename it to `middleware.ts` and the export to `middleware`.
- Two checks, two jobs. `proxy.ts` only checks that the session cookie is present, correctly signed and unexpired (Web Crypto), then redirects page requests to `/api/auth/login?next=...`. It never asks the provider and never decides roles. Route handlers (`requireRole`) and server components (`getSession`) do the real authorization.
- `space_signed_out` set: anonymous page requests go to `/signed-out` instead of login. `/signed-out` and `/?login_error=...` render without a session, so the button page cannot loop.
- Relative redirects. Handlers answer `302` with a relative `Location` (`/?login_error=expired`). `NextResponse.redirect` needs an absolute URL and would use the internal origin behind a proxy.
- Cookie `exp` is epoch seconds; the MAC is hex, as in the contract.
- `/api/hello` and `/api/admin/stats` answer `503 {"error":"not_configured"}` when auth is not configured.
- No refresh: the session lasts one hour, then the browser goes through the provider again, which re-reads the role.

## Add this to your own app / Tambahkan ke aplikasi Anda

Paste one of these prompts into an agent session (Claude Code, Codex, ...) inside your app's repo, on any machine. It only needs this public repo. You still register the app and create the client secret yourself in Space God Mode: see [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

Tempel salah satu prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

### English

```
Add "Sign in with Space" (OIDC) to this app. The reference is the public starters repo.

1. Clone https://github.com/CMMhero/space-login-starters into a scratch directory outside this repo. Read, in order:
   AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, docs/REGISTER-APP.md, and
   the closest example to this stack: examples/nextjs (others: python-react, node-react,
   nextjs, laravel, php).
2. Read this app's own auth, session, config, routing and test code before designing.
   Keep its framework, folder layout, error style and logging.
3. Port the example into this app. Adapt it, don't paste it. Keep the contract in
   docs/CONTRACT.md (routes, JSON, login_error codes) and every security rule in AGENTS.md.
4. Secrets. A person (me) creates the client in Space God Mode and the client secret by hand
   (docs/REGISTER-APP.md). Never ask me to paste the secret into chat, never invent one,
   never commit one. Read SPACE_OIDC_ISSUER, SPACE_CLIENT_ID, SPACE_CLIENT_SECRET,
   SESSION_SECRET and APP_BASE_URL from environment variables only, with no defaults, and add
   them to the env example with empty values. The issuer URL comes from the Space admin
   (it ends in /auth/oidc); if I haven't given it, leave it empty.
5. Develop and test against mock-space/server.mjs from the starters repo (Node 20+). Copy it
   into this app's test setup. Do not call a real Space.
6. Existing users: map them to Space accounts by email once, then store and key on `sub`.
   Tell me how you migrated. Keep any emergency login behind an explicit env flag.
7. Protect every route that needs a session, gate admin routes by role, and stamp audit or
   history entries with {id: sub, name, email}.
8. Prove it against the mock and paste the output: login redirect (PKCE, state, nonce),
   callback, /me, admin vs member, an unknown role falls to the lowest, replayed callback
   refused, tampered state refused, logout then signed_out.
9. Update README and PRD. Work on a branch, never on main.
10. Finish with a handoff list for me: the redirect URI and post-logout URI to register, the
    roles this app uses, the env vars I must fill in (names only), how to run the checks, and
    anything you changed from the contract and why.
```

### Bahasa Indonesia

```
Tambahkan "Sign in with Space" (OIDC) ke aplikasi ini. Acuannya adalah repo starter publik.

1. Clone https://github.com/CMMhero/space-login-starters ke folder sementara di luar repo ini. Baca berurutan:
   AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, docs/REGISTER-APP.md, dan contoh yang
   paling dekat dengan stack ini: examples/nextjs (lainnya: python-react, node-react,
   nextjs, laravel, php).
2. Baca dulu kode auth, session, config, routing, dan test milik aplikasi ini sebelum
   merancang. Ikuti framework, struktur folder, gaya error, dan logging yang ada.
3. Port contoh ke aplikasi ini. Sesuaikan, jangan tempel mentah. Pertahankan kontrak di
   docs/CONTRACT.md (route, JSON, kode login_error) dan semua aturan keamanan di AGENTS.md.
4. Rahasia. Orang (saya) yang membuat client di God Mode Space dan client secret secara
   manual (docs/REGISTER-APP.md). Jangan minta saya menempel secret ke chat, jangan
   mengarang, jangan di-commit. Baca SPACE_OIDC_ISSUER, SPACE_CLIENT_ID, SPACE_CLIENT_SECRET,
   SESSION_SECRET, dan APP_BASE_URL hanya dari environment variable, tanpa nilai bawaan, dan
   tambahkan ke contoh env dengan nilai kosong. URL issuer didapat dari admin Space
   (berakhiran /auth/oidc); kalau belum saya beri, biarkan kosong.
5. Kembangkan dan uji dengan mock-space/server.mjs dari repo starter (Node 20+). Salin ke
   setup test aplikasi ini. Jangan memanggil Space asli.
6. User yang sudah ada: petakan ke akun Space lewat email satu kali, lalu simpan dan pakai
   `sub` sebagai kunci. Jelaskan cara migrasinya. Login darurat, kalau ada, taruh di balik
   env flag eksplisit.
7. Lindungi semua route yang butuh session, batasi route admin berdasarkan role, dan cap
   entri audit atau riwayat dengan {id: sub, name, email}.
8. Buktikan dengan mock dan tempel hasilnya: redirect login (PKCE, state, nonce), callback,
   /me, admin vs member, role tak dikenal jatuh ke role terendah, callback yang diputar ulang
   ditolak, state yang diubah ditolak, logout lalu signed_out.
9. Perbarui README dan PRD. Kerjakan di branch, jangan di main.
10. Akhiri dengan daftar serah terima untuk saya: redirect URI dan post-logout URI yang harus
    didaftarkan, role yang dipakai aplikasi, env var yang harus saya isi (nama saja), cara
    menjalankan pengecekan, dan apa pun yang berbeda dari kontrak beserta alasannya.
```
