# node-react

[English](README.md) | **Bahasa Indonesia**

Backend Hono (TypeScript) (`server/`) dan front end React + TypeScript (`web/`). Mengimplementasikan [`docs/CONTRACT.id.md`](../../docs/CONTRACT.id.md). Front end-nya sama dengan yang ada di `python-react`.

## Jalankan dengan mock provider

```sh
# 1. mock provider di :8011
node ../../mock-space/server.mjs

# 2. API di :8030
cd server
cp .env.example .env     # lalu isi: SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
                         #           SPACE_CLIENT_ID=demo-client  SPACE_CLIENT_SECRET=demo-secret
                         #           APP_BASE_URL=http://localhost:5173
                         #           SESSION_SECRET=<32+ karakter acak, mis. openssl rand -hex 32>
pnpm install && pnpm dev

# 3. web di :5173 (proxy /api ke :8030)
cd ../web && pnpm install && pnpm dev
```

Buka http://localhost:5173, lalu pilih Alice (admin) atau Bob (member).

## Bentuk production

Jalankan `cd web && pnpm build`, lalu `pnpm start` di `server/`: server menyajikan `web/dist` dengan fallback single-page-app, satu proses dan satu origin. Isi `APP_BASE_URL` dengan origin https publik, lalu daftarkan `<APP_BASE_URL>/api/auth/callback` di provider.

Test: `cd server && pnpm test` (butuh Node untuk mock), `cd web && pnpm test`.

## Tambahkan ke aplikasi Anda

Tempel prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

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
