# space-login-php

**English** | [Bahasa Indonesia](README.id.md)

A small PHP app that signs people in with their Space account (the OpenID Connect provider). No framework, no Composer packages. It needs PHP 8.1+ with `curl` and `openssl`.

## How it works

```
Browser            This app                         Space
   | GET /            |                               |
   |----------------->| no session                    |
   |<-- 302 /login ---|                               |
   | GET /login       |                               |
   |----------------->| makes state, nonce, PKCE      |
   |<-- 302 Space authorize?code_challenge=... -------|
   | (Space signs the person in, or already has)      |
   |<-- 302 /callback?code=..&state=..&iss=.. --------|
   | GET /callback    |                               |
   |----------------->| check state + iss             |
   |                  |-- POST /token (code + verifier, Basic auth) -->|
   |                  |<-- id_token (RS256) -----------|
   |                  | verify signature (JWKS), iss, aud, exp, nonce
   |                  | start session {id, name, email, role}
   |<-- 302 / --------|                               |
```

- Flow: authorization code with PKCE (S256), confidential client, secret sent with HTTP Basic.
- The user key is the `sub` claim (a UUID), never the email.
- `role` is this app's role from Space. Unknown values fall to `member`, never higher.
- The session lasts one hour, the same as the token. After that the browser goes through Space again, which re-reads the role.
- Logout ends this app's session only and sets `space_signed_out=1`, so `/` shows a "Sign in with Space" button instead of bouncing straight back in. This is how the other internal apps behave.

## Try it now (no credentials needed)

`mock/index.php` is a stand-in for Space with the same endpoints and rules. `demo.sh` starts it plus the app and walks the whole flow with curl:

```sh
./demo.sh
```

Or click through it in a browser:

```sh
cp .env.demo .env
php -S 127.0.0.1:8011 mock/index.php &                 # mock Space
php -S 127.0.0.1:8010 -t public public/index.php       # the app
# open http://127.0.0.1:8010 and pick Alice (admin) or Bob (member)
```

## Use the real Space

1. In Space God Mode, Sign-in & access, Apps, **Register app**. Use the redirect URI `<APP_BASE_URL>/callback`, for example `https://myapp.example.com/callback`. Copy the client secret, it shows once.
2. `cp .env.example .env` and fill in `APP_BASE_URL`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`.
3. Run behind HTTPS in production. The session cookie is `Secure` when `APP_BASE_URL` starts with `https://`.

## Layout

| Path | What |
| --- | --- |
| `public/index.php` | Router: `/`, `/login`, `/callback`, `/logout` (POST), `/me`, `/admin` |
| `src/Auth.php` | The OIDC flow, session, role mapping, safe `next` redirect |
| `src/Jwt.php` | RS256 ID token check against the JWKS (JWK to PEM by hand) |
| `src/Http.php`, `src/Env.php` | curl JSON client, `.env` reader |
| `mock/index.php` | Fake Space for local runs. Never deploy it |
| `demo.sh` | End-to-end walkthrough |

## Protecting a page

```php
$u = Auth::user() ?? (header('Location: /login?next=/reports') ?: exit);
if ($u['role'] !== 'admin') { http_response_code(403); exit('Admins only'); }
```

## Add this to your own app / Tambahkan ke aplikasi Anda

Paste one of these prompts into an agent session (Claude Code, Codex, ...) inside your app's repo, on any machine. It only needs this public repo. You still register the app and create the client secret yourself in Space God Mode: see [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

Tempel salah satu prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

### English

```
Add "Sign in with Space" (OIDC) to this app. The reference is the public starters repo.

1. Clone https://github.com/CMMhero/space-login-starters into a scratch directory outside this repo. Read, in order:
   AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, docs/REGISTER-APP.md, and
   the closest example to this stack: examples/php (others: python-react, node-react,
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
   paling dekat dengan stack ini: examples/php (lainnya: python-react, node-react,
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
