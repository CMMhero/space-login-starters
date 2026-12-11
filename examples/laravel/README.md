# Laravel example: Sign in with Space

**English** | [Bahasa Indonesia](README.id.md)

Laravel 13 app that signs people in through a Space (OIDC) provider: authorization code + PKCE, confidential client. It implements the HTTP surface in [`docs/CONTRACT.md`](../../docs/CONTRACT.md), so the shared React front end works against it too. The one difference: the session is Laravel's own (file driver), not the stateless signed cookie.

No database, no Node (except for the mock provider and the tests), no build step. Requires PHP 8.3+ with the usual Laravel extensions (`curl`, `openssl`, `mbstring`, `dom`, `xml`, `tokenizer`) and Composer.

## Run it against the mock provider

```sh
# terminal 1, from the repo root
node mock-space/server.mjs                       # http://127.0.0.1:8011/auth/oidc

# terminal 2
cd examples/laravel
composer install
cp .env.example .env
php artisan key:generate
```

Edit `.env` for the mock:

```ini
APP_BASE_URL=http://localhost:8040
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
```

```sh
php artisan serve --port=8040
```

Open <http://localhost:8040>. You land on the mock's picker; `alice` is an admin, `bob` a member, `carol` has a role the app does not know and becomes `member`.

Tests start the mock themselves on a free port (needs `node` on the PATH):

```sh
php artisan test
```

## Use a real provider

1. In the provider's admin, register the app. Redirect URI, exact match: `<APP_BASE_URL>/api/auth/callback`. Set the default role.
2. Copy the client id and secret (the secret is shown once) into `.env`:

   ```ini
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://app.example.com
   APP_BASE_URL=https://app.example.com
   SPACE_OIDC_ISSUER=https://space.example.com/auth/oidc
   SPACE_CLIENT_ID=...
   SPACE_CLIENT_SECRET=...
   ```

   `https://` in `APP_BASE_URL` turns on `Secure` cookies. Behind a proxy, keep `APP_BASE_URL` the public origin.
3. Serve `public/` with PHP-FPM or similar. Keep `SESSION_DRIVER=file` (or any server-side driver) and make `storage/` writable. The file cache holds the discovery document and the JWKS for an hour.
4. Serve the app logo as SVG at `<APP_BASE_URL>/favicon.svg` so the provider can show it on its sign-in page.

If any of `APP_BASE_URL`, `SPACE_OIDC_ISSUER`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET` is empty, `/api/auth/login` answers `503` with a short HTML page and `/api/auth/me` answers `503 {"error":"not_configured"}`. There is no default issuer. `APP_KEY` (from `key:generate`) stands in for the contract's `SESSION_SECRET`: Laravel encrypts the session cookie with it.

## Redirect URI to register

```
<APP_BASE_URL>/api/auth/callback
```

Locally, with the mock: `http://localhost:8040/api/auth/callback` (the mock accepts any).

## What is where

| File | Job |
| --- | --- |
| `config/space.php` | Env-only settings, the provider-role to app-role map, role order |
| `app/Services/SpaceOidc.php` | Discovery (cached), PKCE, state and nonce, token exchange (Basic auth, Laravel `Http`), ID token check with `firebase/php-jwt` |
| `app/Http/Controllers/SpaceAuthController.php` | `login`, `callback`, `me`, `logout`, plus the example `/api/hello` and `/api/admin/stats` |
| `app/Http/Middleware/EnsureSpaceRole.php` | `->middleware('space.role:admin')` (or `space.role` / `space.auth` for any signed-in user) |
| `routes/web.php` | All routes, in the `web` group |
| `resources/views/` | `home`, `signed-out` (also shows the `login_error` banner), layout. Plain CSS in `public/css/app.css` |
| `tests/Feature/SpaceLoginTest.php` | The whole flow against the real mock process |

Protect your own routes:

```php
Route::middleware('space.role')->get('/reports', ...);          // any signed-in role
Route::middleware('space.role:admin')->post('/api/users', ...); // admin only
```

`/api/*` and JSON callers get `401 {"error":"unauthorized"}` or `403 {"error":"forbidden"}`; browser pages are redirected to `/api/auth/login?next=<page>`. In a controller, `SpaceOidc::user(request()->session())` returns `{id, name, email, role, picture?}`. Key your own data on `id` (the `sub`), never on email.

## Decisions worth knowing

- Routes live in `web.php`, with no CSRF exemptions. The contract wants `/api/auth/*` URLs, but Laravel's `api` group has no session, so they sit in the `web` group under a `/api` prefix. The only state-changing route, `POST /api/auth/logout`, keeps Laravel's CSRF check. The page puts the token in a `<meta name="csrf-token">` tag and sends it as `X-CSRF-TOKEN` from `fetch`; the Sign out button is a normal form with `@csrf`. The GET routes are not CSRF-checked by Laravel, and the callback is protected by the OIDC `state`.
- Logout answers JSON (`{"ok":true}`) as the contract says. Only a browser form post (an `Accept` header naming `text/html`) gets a `303` to `/signed-out`.
- Session. Laravel's session, id regenerated at login. The user and a one-hour expiry live in it; after an hour the browser goes through Space again. `SESSION_LIFETIME=60` (idle timeout) matches.
- Pending login (`state`, `nonce`, PKCE verifier, `next`) is stored in the session, used once, valid for 10 minutes. A failed attempt burns it too.
- `space_signed_out` is the only cookie left unencrypted (HttpOnly, SameSite=Lax, Path `/`, no expiry).
- Roles. `config/space.php` maps provider role keys to app roles; unknown keys become `member`. `space.role:x` accepts anyone at or above `x` in `role_order`.
- A callback with neither `code` nor `error` is reported as `upstream`; a provider that cannot be reached at login is `upstream` too.

## Add this to your own app / Tambahkan ke aplikasi Anda

Paste one of these prompts into an agent session (Claude Code, Codex, ...) inside your app's repo, on any machine. It only needs this public repo. You still register the app and create the client secret yourself in Space God Mode: see [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

Tempel salah satu prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

### English

```
Add "Sign in with Space" (OIDC) to this app. The reference is the public starters repo.

1. Clone https://github.com/CMMhero/space-login-starters into a scratch directory outside this repo. Read, in order:
   AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, docs/REGISTER-APP.md, and
   the closest example to this stack: examples/laravel (others: python-react, node-react,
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
   paling dekat dengan stack ini: examples/laravel (lainnya: python-react, node-react,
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
