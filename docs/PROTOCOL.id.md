# Space OIDC: apa yang diberikan provider

[English](PROTOCOL.md) | **Bahasa Indonesia**

Space adalah provider OpenID Connect (fork Plane dengan modul OIDC). Ganti host dengan milikmu sendiri.

- Issuer: `https://space.example.com/auth/oidc`. Discovery: `<issuer>/.well-known/openid-configuration`. Ambil endpoint dari sana.
- Flow: authorization code dengan PKCE `S256`, wajib. Implicit dan password grant dimatikan.
- Client: confidential. Secret lewat HTTP Basic (`client_secret_basic`) atau di body form.
- Scope: `openid profile email`. ID token memakai RS256; `kid` cocok dengan JWKS. Respons authorization membawa `iss`.
- Token berlaku 1 jam. Refresh token dirotasi dan mati 7 hari setelah access token terakhir.

## Claim

| Claim | Arti |
| --- | --- |
| `sub` | ID user (UUID). Stabil. Jadikan key untuk user-mu. |
| `email`, `email_verified` | |
| `name`, `preferred_username` | Nama lengkap, nama tampilan |
| `picture` | Hanya kalau orangnya punya |
| `role` | Salah satu role key milik app. Nilai tak dikenal: perlakukan sebagai role terendah. |

## Role dan pencabutan akses

Akses diputuskan di Space: akun dinonaktifkan atau app dimatikan berarti tidak ada akses (tidak ada code yang diterbitkan); selain itu berlaku override per app, atau kalau tidak ada, role default app. Perubahan role menghapus token yang masih hidup, jadi refresh dan `/userinfo` langsung gagal. App yang session-nya lebih panjang dari satu jam sebaiknya refresh atau memanggil `/userinfo` tiap jam dan membuang session kalau gagal. Contoh-contoh di repo ini cukup membuat session kedaluwarsa pada satu jam lalu mengirim browser lewat Space lagi.

## Logout

App hanya logout dari dirinya sendiri: hapus cookie session, setel cookie browser-session `space_signed_out=1`. Tanpa session dan tanpa cookie itu, app langsung mengirim browser ke login, dan Space menjawab tanpa prompt selama orangnya masih login di sana. Dengan cookie itu, tampilkan halaman "signed out" dan sebuah tombol.

Ada endpoint end-session untuk app yang juga harus mengakhiri session Space: `<issuer>/logout/?id_token_hint=<id_token>&post_logout_redirect_uri=<registered uri>`.

## Mendaftarkan app

Di admin provider: nama, slug, base URL, redirect URI (harus persis sama, hanya https di production), role default, aktif. Client secret hanya tampil sekali. Sajikan logo app sebagai SVG di `<base_url>/favicon.svg` tanpa perlu login, supaya provider bisa menampilkannya di halaman sign-in.
