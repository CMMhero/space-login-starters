# space-login-php

[English](README.md) | **Bahasa Indonesia**

Aplikasi PHP kecil yang memasukkan user lewat akun Space mereka (provider OpenID Connect). Tanpa framework, tanpa package Composer. Butuh PHP 8.1+ dengan `curl` dan `openssl`.

## Cara kerjanya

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

- Alur: authorization code dengan PKCE (S256), confidential client, secret dikirim lewat HTTP Basic.
- Kunci user adalah claim `sub` (UUID), jangan pernah email.
- `role` adalah role user di aplikasi ini yang berasal dari Space. Nilai yang tidak dikenal jatuh ke `member`, tidak pernah lebih tinggi.
- Session berlaku satu jam, sama dengan token. Setelah itu browser lewat Space lagi, yang membaca ulang role.
- Logout hanya mengakhiri session aplikasi ini dan men-set `space_signed_out=1`, sehingga `/` menampilkan tombol "Sign in with Space" dan tidak langsung memantul masuk lagi. Begitu juga perilaku aplikasi internal lainnya.

## Coba sekarang (tanpa credential)

`mock/index.php` adalah pengganti Space dengan endpoint dan aturan yang sama. `demo.sh` menyalakannya bersama aplikasi lalu menjalankan seluruh alur dengan curl:

```sh
./demo.sh
```

Atau coba lewat browser:

```sh
cp .env.demo .env
php -S 127.0.0.1:8011 mock/index.php &                 # mock Space
php -S 127.0.0.1:8010 -t public public/index.php       # aplikasinya
# buka http://127.0.0.1:8010 lalu pilih Alice (admin) atau Bob (member)
```

## Pakai Space asli

1. Di Space God Mode, Sign-in & access, Apps, **Register app**. Pakai redirect URI `<APP_BASE_URL>/callback`, misalnya `https://myapp.example.com/callback`. Salin client secret, hanya tampil sekali.
2. `cp .env.example .env` lalu isi `APP_BASE_URL`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`.
3. Di production, jalankan di belakang HTTPS. Cookie session bersifat `Secure` kalau `APP_BASE_URL` diawali `https://`.

## Struktur

| Path | Isi |
| --- | --- |
| `public/index.php` | Router: `/`, `/login`, `/callback`, `/logout` (POST), `/me`, `/admin` |
| `src/Auth.php` | Alur OIDC, session, pemetaan role, redirect `next` yang aman |
| `src/Jwt.php` | Cek ID token RS256 terhadap JWKS (JWK ke PEM dikerjakan manual) |
| `src/Http.php`, `src/Env.php` | Client JSON berbasis curl, pembaca `.env` |
| `mock/index.php` | Space palsu untuk run lokal. Jangan pernah di-deploy |
| `demo.sh` | Walkthrough end-to-end |

## Melindungi sebuah halaman

```php
$u = Auth::user() ?? (header('Location: /login?next=/reports') ?: exit);
if ($u['role'] !== 'admin') { http_response_code(403); exit('Admins only'); }
```

## Tambahkan ke aplikasi Anda

Tempel prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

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
