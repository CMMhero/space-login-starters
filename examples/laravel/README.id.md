# Contoh Laravel: Sign in with Space

[English](README.md) | **Bahasa Indonesia**

Aplikasi Laravel 13 yang memasukkan user lewat provider Space (OIDC): authorization code + PKCE, confidential client. Aplikasi ini mengimplementasikan permukaan HTTP di [`docs/CONTRACT.id.md`](../../docs/CONTRACT.id.md), jadi front end React bersama bisa dipakai juga. Bedanya satu: session-nya milik Laravel sendiri (driver file), bukan cookie bertanda tangan yang stateless.

Tanpa database, tanpa Node (kecuali untuk mock provider dan test), tanpa langkah build. Butuh PHP 8.3+ dengan ekstensi Laravel yang umum (`curl`, `openssl`, `mbstring`, `dom`, `xml`, `tokenizer`) dan Composer.

## Jalankan dengan mock provider

```sh
# terminal 1, dari root repo
node mock-space/server.mjs                       # http://127.0.0.1:8011/auth/oidc

# terminal 2
cd examples/laravel
composer install
cp .env.example .env
php artisan key:generate
```

Edit `.env` untuk mock:

```ini
APP_BASE_URL=http://localhost:8040
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
```

```sh
php artisan serve --port=8040
```

Buka <http://localhost:8040>. Anda akan masuk ke halaman pemilih milik mock; `alice` admin, `bob` member, dan `carol` punya role yang tidak dikenal aplikasi sehingga jadi `member`.

Test menyalakan mock sendiri di port bebas (butuh `node` di PATH):

```sh
php artisan test
```

## Pakai provider asli

1. Di admin provider, daftarkan aplikasi. Redirect URI, harus sama persis: `<APP_BASE_URL>/api/auth/callback`. Atur role default.
2. Salin client id dan secret (secret hanya tampil sekali) ke `.env`:

   ```ini
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://app.example.com
   APP_BASE_URL=https://app.example.com
   SPACE_OIDC_ISSUER=https://space.example.com/auth/oidc
   SPACE_CLIENT_ID=...
   SPACE_CLIENT_SECRET=...
   ```

   `https://` di `APP_BASE_URL` mengaktifkan cookie `Secure`. Di belakang proxy, biarkan `APP_BASE_URL` berisi origin publik.
3. Sajikan `public/` dengan PHP-FPM atau sejenisnya. Pertahankan `SESSION_DRIVER=file` (atau driver server-side lain) dan pastikan `storage/` bisa ditulis. Cache file menyimpan dokumen discovery dan JWKS selama satu jam.
4. Sajikan logo aplikasi sebagai SVG di `<APP_BASE_URL>/favicon.svg` supaya provider bisa menampilkannya di halaman sign-in.

Kalau salah satu dari `APP_BASE_URL`, `SPACE_OIDC_ISSUER`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET` kosong, `/api/auth/login` menjawab `503` dengan halaman HTML singkat dan `/api/auth/me` menjawab `503 {"error":"not_configured"}`. Tidak ada issuer bawaan. `APP_KEY` (dari `key:generate`) menggantikan `SESSION_SECRET` di kontrak: Laravel mengenkripsi cookie session dengan kunci itu.

## Redirect URI yang didaftarkan

```
<APP_BASE_URL>/api/auth/callback
```

Di lokal, dengan mock: `http://localhost:8040/api/auth/callback` (mock menerima apa saja).

## Isi tiap file

| File | Tugas |
| --- | --- |
| `config/space.php` | Pengaturan khusus env, peta role provider ke role aplikasi, urutan role |
| `app/Services/SpaceOidc.php` | Discovery (di-cache), PKCE, state dan nonce, tukar token (Basic auth, `Http` milik Laravel), cek ID token dengan `firebase/php-jwt` |
| `app/Http/Controllers/SpaceAuthController.php` | `login`, `callback`, `me`, `logout`, plus contoh `/api/hello` dan `/api/admin/stats` |
| `app/Http/Middleware/EnsureSpaceRole.php` | `->middleware('space.role:admin')` (atau `space.role` / `space.auth` untuk user yang sudah login, role apa pun) |
| `routes/web.php` | Semua route, di grup `web` |
| `resources/views/` | `home`, `signed-out` (juga menampilkan banner `login_error`), layout. CSS biasa di `public/css/app.css` |
| `tests/Feature/SpaceLoginTest.php` | Seluruh alur diuji terhadap proses mock yang asli |

Lindungi route Anda sendiri:

```php
Route::middleware('space.role')->get('/reports', ...);          // role apa pun yang sudah login
Route::middleware('space.role:admin')->post('/api/users', ...); // khusus admin
```

Request `/api/*` dan caller JSON mendapat `401 {"error":"unauthorized"}` atau `403 {"error":"forbidden"}`; halaman browser dialihkan ke `/api/auth/login?next=<page>`. Di controller, `SpaceOidc::user(request()->session())` mengembalikan `{id, name, email, role, picture?}`. Jadikan `id` (yaitu `sub`) sebagai kunci data Anda, jangan email.

## Keputusan yang perlu diketahui

- Route ada di `web.php`, tanpa pengecualian CSRF. Kontrak menginginkan URL `/api/auth/*`, tapi grup `api` Laravel tidak punya session, jadi route-nya ditaruh di grup `web` dengan prefix `/api`. Satu-satunya route yang mengubah state, `POST /api/auth/logout`, tetap kena pengecekan CSRF Laravel. Halaman menaruh token di tag `<meta name="csrf-token">` dan mengirimnya sebagai `X-CSRF-TOKEN` dari `fetch`; tombol Sign out adalah form biasa dengan `@csrf`. Route GET tidak dicek CSRF oleh Laravel, dan callback dilindungi oleh `state` OIDC.
- Logout menjawab JSON (`{"ok":true}`) sesuai kontrak. Hanya form post dari browser (header `Accept` yang menyebut `text/html`) yang mendapat `303` ke `/signed-out`.
- Session. Session Laravel, id-nya di-regenerate saat login. User dan masa berlaku satu jam disimpan di dalamnya; setelah satu jam browser lewat Space lagi. `SESSION_LIFETIME=60` (idle timeout) menyesuaikan.
- Login yang tertunda (`state`, `nonce`, PKCE verifier, `next`) disimpan di session, dipakai sekali, berlaku 10 menit. Percobaan yang gagal juga menghanguskannya.
- `space_signed_out` adalah satu-satunya cookie yang tidak dienkripsi (HttpOnly, SameSite=Lax, Path `/`, tanpa expiry).
- Role. `config/space.php` memetakan key role provider ke role aplikasi; key yang tidak dikenal jadi `member`. `space.role:x` menerima siapa pun yang berada di `x` atau di atasnya menurut `role_order`.
- Callback tanpa `code` maupun `error` dilaporkan sebagai `upstream`; provider yang tidak bisa dijangkau saat login juga `upstream`.

## Tambahkan ke aplikasi Anda

Tempel prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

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
