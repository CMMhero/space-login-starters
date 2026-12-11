# space-login-starters

[English](README.md) | **Bahasa Indonesia**

Contoh kerja "Sign in with Space": OpenID Connect (authorization code + PKCE) ke provider Space, dengan stack yang memang kita pakai sehari-hari. Semuanya jalan end to end terhadap mock provider lokal, jadi bisa dicoba tanpa kredensial.

| Contoh | Stack | Port dev |
| --- | --- | --- |
| [`examples/python-react`](examples/python-react/README.id.md) | FastAPI + React/Vite | API 8020, web 5173 |
| [`examples/node-react`](examples/node-react/README.id.md) | Hono (TypeScript) + React/Vite | API 8030, web 5173 |
| [`examples/nextjs`](examples/nextjs/README.id.md) | Next.js App Router | 8050 |
| [`examples/laravel`](examples/laravel/README.id.md) | Laravel, session bawaan | 8040 |
| [`examples/php`](examples/php/README.id.md) | PHP biasa, tanpa dependency | 8010 |
| [`mock-space`](mock-space) | Provider palsu (Node, tanpa dependency) | 8011 |

## Coba satu

```sh
node mock-space/server.mjs                  # terminal 1: mock provider di :8011
cd examples/python-react/api && cp .env.example .env   # terminal 2: lihat README di folder itu
```

README tiap contoh berisi perintah lengkap dan nilai env untuk mock (client `demo-client`, secret `demo-secret`).

## Pasang ke app yang sudah ada dengan satu prompt

[`PROMPT.md`](PROMPT.md) berisi prompt, dalam bahasa Inggris dan Bahasa Indonesia, yang tinggal kamu paste ke sesi agent di dalam repo app, di mesin mana pun. Prompt yang sama ada di bagian bawah README tiap contoh. Isinya menyuruh agent meng-clone repo ini, membaca [`AGENTS.md`](AGENTS.md) dan [kontrak](docs/CONTRACT.id.md), memindahkan contoh yang paling mirip ke struktur app itu sendiri, mengetes terhadap mock, lalu memberimu checklist. Mendaftarkan app dan membuat client secret dilakukan manual di Space God Mode: [`docs/REGISTER-APP.md`](docs/REGISTER-APP.md). Salin hanya promptnya: [English](https://raw.githubusercontent.com/CMMhero/space-login-starters/main/prompts/prompt.en.txt), [Bahasa Indonesia](https://raw.githubusercontent.com/CMMhero/space-login-starters/main/prompts/prompt.id.txt).

## Dokumentasi

- [`docs/PROTOCOL.id.md`](docs/PROTOCOL.id.md): apa yang dikirim provider dan aturan yang mengikutinya (sub sebagai key, fallback role, jendela satu jam, logout hanya di app).
- [`docs/CONTRACT.id.md`](docs/CONTRACT.id.md): permukaan HTTP yang diimplementasikan semua contoh.
- [`docs/REGISTER-APP.md`](docs/REGISTER-APP.md): mendaftarkan app dan membuat client secret di Space God Mode (bahasa Inggris dan Bahasa Indonesia).

## Yang dilakukan setiap contoh

PKCE S256, `state` dan `iss` dicek, ID token diverifikasi (RS256 dikunci, `iss`, `aud`, `exp`, `nonce`), pending login sekali pakai, session baru saat login, cookie HttpOnly SameSite=Lax, `next` hanya path lokal, role yang tidak dikenal jatuh ke yang paling rendah, logout hanya mengakhiri session app dan menyetel `space_signed_out` supaya app tidak langsung terlempar masuk lagi.

## Lisensi

MIT
