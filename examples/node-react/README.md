# node-react

**English** | [Bahasa Indonesia](README.id.md)

Hono (TypeScript) backend (`server/`) and a React + TypeScript front end (`web/`). Implements [`docs/CONTRACT.md`](../../docs/CONTRACT.md). The front end is the same as in `python-react`.

## Run against the mock provider

```sh
# 1. mock provider on :8011
node ../../mock-space/server.mjs

# 2. API on :8030
cd server
cp .env.example .env     # then set: SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
                         #           SPACE_CLIENT_ID=demo-client  SPACE_CLIENT_SECRET=demo-secret
                         #           APP_BASE_URL=http://localhost:5173
                         #           SESSION_SECRET=<32+ random chars, e.g. openssl rand -hex 32>
pnpm install && pnpm dev

# 3. web on :5173 (proxies /api to :8030)
cd ../web && pnpm install && pnpm dev
```

Open http://localhost:5173, pick Alice (admin) or Bob (member).

## Production shape

`cd web && pnpm build`, then `pnpm start` in `server/`: it serves `web/dist` with a single-page-app fallback, one process and one origin. Set `APP_BASE_URL` to the public https origin and register `<APP_BASE_URL>/api/auth/callback` in the provider.

Tests: `cd server && pnpm test` (needs Node for the mock), `cd web && pnpm test`.

## Add this to your own app / Tambahkan ke aplikasi Anda

Paste one of these prompts into an agent session (Claude Code, Codex, ...) inside your app's repo, on any machine. It only needs this public repo. You still register the app and create the client secret yourself in Space God Mode: see [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

Tempel salah satu prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

### English

```
Add "Sign in with Space" (OIDC) to this app. The reference is the public starters repo.

1. Clone https://github.com/CMMhero/space-login-starters into a scratch directory outside this repo. Read, in order:
   AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, docs/REGISTER-APP.md, and
   the closest example to this stack: examples/node-react (others: python-react, node-react,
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
   paling dekat dengan stack ini: examples/node-react (lainnya: python-react, node-react,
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
