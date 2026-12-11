# Sign in with Space: Next.js

[English](README.md) | **Bahasa Indonesia**

Contoh Next.js (App Router, TypeScript strict) dari [kontrak auth](../../docs/CONTRACT.id.md). Contoh ini memakai session stateless berbasis cookie bertanda tangan, jadi route handler, bentuk JSON, dan kode `login_error`-nya sama dengan contoh Python dan Node. Latar belakang provider ada di [PROTOCOL.id.md](../../docs/PROTOCOL.id.md).

Port dev: **8050**.

## Jalankan dengan mock provider

Dari root repo, nyalakan mock (port 8011):

```sh
node mock-space/server.mjs
```

Lalu, di `examples/nextjs`:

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

Buka <http://localhost:8050>. Anda akan masuk ke halaman pemilih milik mock: Alice (admin), Bob (member), atau Carol (role tidak dikenal, jadi member). Tambahkan `&as=alice` ke URL authorize untuk melewati halaman pemilih.

## Dengan provider asli

1. Daftarkan aplikasi di admin provider. Redirect URI: `<APP_BASE_URL>/api/auth/callback`, misalnya `https://app.example.com/api/auth/callback` (harus sama persis, https di production).
2. Salin `.env.example` ke `.env.local`, lalu isi `SPACE_OIDC_ISSUER` (seperti `https://space.example.com/auth/oidc`), `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`, `APP_BASE_URL`, dan `SESSION_SECRET` sepanjang 32+ karakter (`openssl rand -base64 48`).
3. `pnpm build && pnpm start` (port 8050; taruh reverse proxy Anda di depannya).

Kalau ada variabel yang belum diisi, `/api/auth/login` menjawab `503` dan `/api/auth/me` menjawab `503 {"error":"not_configured"}`. Tidak ada nilai bawaan.

## Script

| Perintah | Fungsi |
| --- | --- |
| `pnpm dev` | `next dev -p 8050` |
| `pnpm build` / `pnpm start` | Build production dan server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest. Menyalakan mock di port bebas dan memanggil route handler secara langsung |

## Struktur

```
app/api/auth/{login,callback,me,logout}/route.ts   route sesuai kontrak
app/api/{health,hello}/route.ts, app/api/admin/stats/route.ts
app/page.tsx             server component: sapaan, email, badge role, banner login_error
app/signed-out/page.tsx  "You're signed out" + tombol
components/              SignInPanel (banner + tombol), Dashboard (client: tombol API, sign out)
proxy.ts                 gerbang khusus cookie untuk request halaman (nama middleware.ts di Next 16)
lib/config.ts            env, dibaca tiap panggilan; undefined sampai lengkap
lib/session.ts           cookie HMAC, role, safeNext, getSession()
lib/edge-session.ts      pengecekan cookie yang sama via Web Crypto, untuk proxy.ts
lib/oidc.ts              cache discovery, PKCE, tukar token, cek ID token (jose)
lib/http.ts              helper redirect/json, requireRole()
tests/                   vitest + mock provider
```

## Keputusan di bagian yang tidak diatur kontrak

- `proxy.ts`, bukan `middleware.ts`. Next 16 mengganti nama file ini. Di Next 15 atau lebih lama, ganti namanya jadi `middleware.ts` dan export-nya jadi `middleware`.
- Dua pengecekan, dua tugas. `proxy.ts` hanya memeriksa bahwa cookie session ada, tanda tangannya benar, dan belum kedaluwarsa (Web Crypto), lalu mengalihkan request halaman ke `/api/auth/login?next=...`. Ia tidak pernah bertanya ke provider dan tidak menentukan role. Otorisasi sebenarnya dikerjakan route handler (`requireRole`) dan server component (`getSession`).
- Kalau `space_signed_out` di-set: request halaman anonim diarahkan ke `/signed-out`, bukan ke login. `/signed-out` dan `/?login_error=...` dirender tanpa session, jadi halaman tombol tidak bisa looping.
- Redirect relatif. Handler menjawab `302` dengan `Location` relatif (`/?login_error=expired`). `NextResponse.redirect` butuh URL absolut dan akan memakai origin internal di belakang proxy.
- `exp` di cookie berupa epoch detik; MAC-nya hex, sama seperti di kontrak.
- `/api/hello` dan `/api/admin/stats` menjawab `503 {"error":"not_configured"}` kalau auth belum dikonfigurasi.
- Tanpa refresh: session berlaku satu jam, setelah itu browser lewat provider lagi, yang membaca ulang role.

## Tambahkan ke aplikasi Anda

Tempel prompt ini ke sesi agent di dalam repo aplikasi Anda, di mesin mana pun. Hanya butuh repo publik ini. Pendaftaran aplikasi dan pembuatan client secret tetap Anda lakukan sendiri di God Mode Space: lihat [`docs/REGISTER-APP.md`](../../docs/REGISTER-APP.md).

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
