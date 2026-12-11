# Kontrak auth

[English](CONTRACT.md) | **Bahasa Indonesia**

Setiap contoh backend (`python-react`, `node-react`, `nextjs`, `laravel`) mengimplementasikan permukaan HTTP ini (route, bentuk JSON, kode `login_error`, nama cookie yang disebutkan), jadi satu front end React bisa jalan dengan semuanya. Format cookie di bagian "Session" wajib untuk contoh stateless (`python-react`, `node-react`); `nextjs` dan `laravel` boleh memakai session bawaan framework-nya selama route dan JSON-nya sama. Contoh `php` yang polos berdiri sendiri dan memakai route-nya sendiri.

## Environment

| Var | Catatan |
| --- | --- |
| `APP_BASE_URL` | Origin publik app, tanpa trailing slash. Redirect URI adalah `<APP_BASE_URL>/api/auth/callback`. Cookie `Secure` kalau diawali `https://`. |
| `SPACE_OIDC_ISSUER` | Wajib, tanpa default. mis. `https://space.example.com/auth/oidc` |
| `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET` | Dari pendaftaran app di provider (hanya tampil sekali). |
| `SESSION_SECRET` | Minimal 32 karakter. Menandatangani cookie session dan pending-login. Tanpa default; kalau kosong atau terlalu pendek, auth menjawab "not configured". |
| `PORT` | Port listen. |

Kalau salah satu di atas hilang, `/api/auth/login` menjawab `503` dengan halaman HTML polos dan `/api/auth/me` menjawab `503 {"error":"not_configured"}`.

## Endpoint

| Route | Perilaku |
| --- | --- |
| `GET /api/auth/login?next=/path` | `302` ke URL authorize provider (response_type=code, scope `openid profile email`, state, nonce, PKCE S256). Menyimpan `{state, nonce, verifier, next}` di cookie HttpOnly bertanda tangan `oidc_pending` (Path `/api/auth`, 10 menit). `next` harus berupa path lokal (lihat di bawah). |
| `GET /api/auth/callback` | Memeriksa cookie pending, `state`, `iss` (RFC 9207, kalau ada), menukar code (client_secret_basic, body form-encoded, code_verifier), memverifikasi ID token. Sukses: menyetel cookie session, menghapus `space_signed_out`, menghapus cookie pending, `302` ke `next`. Gagal: menghapus cookie pending dan `302` ke `/?login_error=<code>`. |
| `GET /api/auth/me` | `200 {"user":{"id","name","email","picture"?},"role":"admin"\|"member"}` atau `401 {"error":"unauthorized","signed_out":bool}`. `signed_out` bernilai true kalau cookie `space_signed_out` ada (cookie itu HttpOnly, jadi front end hanya bisa tahu dari server). |
| `POST /api/auth/logout` | `200 {"ok":true}`. Menghapus cookie session, menyetel `space_signed_out=1` (HttpOnly, SameSite=Lax, Path `/`, tanpa expiry = browser session). Tidak mengakhiri session provider. |
| `GET /api/health` | `200 {"ok":true}`, publik. |
| `GET /api/hello` | Contoh route terproteksi, role apa pun yang sudah login. `401 {"error":"unauthorized"}` tanpa session. |
| `GET /api/admin/stats` | Contoh route khusus admin. `403 {"error":"forbidden"}` untuk role lain. |

Kode `login_error`: `expired` (cookie pending tidak ada/kedaluwarsa), `denied` (provider mengembalikan `error`), `state` (state atau iss tidak cocok), `upstream` (provider tidak terjangkau atau menolak code), `token` (ID token gagal verifikasi), `config` (belum dikonfigurasi).

## Session

- Stateless: cookie `app_session` bertanda tangan HMAC-SHA256 yang membawa `{sub, name, email, picture?, role, exp}`. `exp` adalah 1 jam. HttpOnly, SameSite=Lax, Path `/`, `Secure` di https.
- Nilai cookie adalah `base64url(json).hex(hmac)`; input HMAC-nya `<kind>.<body>` dengan kind `session` atau `oidc`, jadi satu cookie tidak pernah bisa di-replay sebagai yang lain. Bandingkan dengan fungsi constant-time.
- Key user pakai `sub`, jangan pernah email.

## Role

Satu tabel mapping di kode: role key provider ke role app. Key yang tidak dikenal dipetakan ke role terendah (`member`), tidak pernah lebih tinggi.

## Keamanan `next`

Terima hanya string yang diawali `/`, bukan `//`, tanpa `\`, tanpa karakter kontrol, dan tanpa scheme atau host setelah di-parse. Kalau tidak, pakai `/`.

## Verifikasi ID token

Hanya RS256 (tolak `alg` lain), key dipilih lewat `kid` dari JWKS (cache satu jam; fetch ulang sekali kalau `kid` tidak dikenal), cek `iss`, `aud` memuat client id, `exp` (leeway 30 detik), `iat`, `sub` ada, dan `nonce` sama dengan nonce pending.

## Front end

`AuthGate` memanggil `/api/auth/me`. 200: render app. 401 dengan `signed_out: true`: tampilkan layar "You're signed out" dengan sebuah tombol. 401 selain itu: pergi ke `/api/auth/login?next=<path saat ini>` sekali saja (cegah loop dengan timestamp di `sessionStorage`; dua lompatan dalam 15 detik menampilkan halaman tombol). `?login_error=` menampilkan pesan dan tombol. 401 berikutnya dari API menjalankan pengecekan ulang.

## Port dev

Mock provider `8011`, API Python `8020`, API Node `8030`, Vite `5173` (mem-proxy `/api` ke API). Di dev, `APP_BASE_URL=http://localhost:5173`.
