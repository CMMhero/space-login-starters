# Register your app in Space / Daftarkan aplikasi di Space

The client secret is created by a person in Space God Mode. An agent cannot and must not do this. / Client secret dibuat manual oleh orang di God Mode Space. Agent tidak bisa dan tidak boleh melakukannya.

## English

1. Sign in to Space as an admin and open **God Mode > Sign-in & access > Apps** (`/god-mode/access/apps/`).
2. Click **Register app** and fill in:
   - **Name** and **slug** (lowercase letters, digits, hyphens).
   - **Base URL**: the public origin of your app, e.g. `https://myapp.example.com`.
   - **Redirect URIs** (exact match, https only):
     - `python-react`, `node-react`, `nextjs`, `laravel`: `<base URL>/api/auth/callback`
     - `php`: `<base URL>/callback`
   - **Post-logout URIs**: `<base URL>/`
   - **Default role**: the role everyone gets unless overridden (`member` is a safe default).
   - Leave it inactive until step 5.
3. The **client ID** and **client secret** are shown **once**. Copy them now into the app's server environment (`SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`). Never paste the secret into chat, an issue, a commit or a screenshot. Space only keeps a hash. If you lose it, use **Regenerate secret**; the old one stops working at once, so update the app at the same time.
4. **Roles** tab: add the roles your app uses (the examples use `admin` and `member`). Role keys can't be renamed later. **Access** tab: set the default role, and add per-person overrides or import a CSV if some people need a different role or no access.
5. Turn the app on in **Edit** (needs at least one redirect URI).
6. Serve your logo as SVG at `<base URL>/favicon.svg`, without sign-in. Space shows it on its sign-in page.
7. Also set `SESSION_SECRET` (at least 32 random characters, e.g. `openssl rand -hex 32`) and `SPACE_OIDC_ISSUER` (ask your Space admin; it ends in `/auth/oidc`).

Local development uses the mock provider in this repo, so you don't need a registered app or a real secret until you deploy.

## Bahasa Indonesia

1. Masuk ke Space sebagai admin, buka **God Mode > Sign-in & access > Apps** (`/god-mode/access/apps/`).
2. Klik **Register app** dan isi:
   - **Name** dan **slug** (huruf kecil, angka, tanda hubung).
   - **Base URL**: alamat publik aplikasi, mis. `https://myapp.example.com`.
   - **Redirect URIs** (harus persis sama, hanya https):
     - `python-react`, `node-react`, `nextjs`, `laravel`: `<base URL>/api/auth/callback`
     - `php`: `<base URL>/callback`
   - **Post-logout URIs**: `<base URL>/`
   - **Default role**: role yang didapat semua orang kecuali ada override (`member` aman sebagai bawaan).
   - Biarkan nonaktif sampai langkah 5.
3. **Client ID** dan **client secret** hanya tampil **sekali**. Salin sekarang ke environment server aplikasi (`SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`). Jangan tempel secret ke chat, issue, commit, atau screenshot. Space hanya menyimpan hash-nya. Kalau hilang, pakai **Regenerate secret**; secret lama langsung mati, jadi perbarui aplikasi bersamaan.
4. Tab **Roles**: tambahkan role yang dipakai aplikasi (contoh memakai `admin` dan `member`). Key role tidak bisa diganti nama. Tab **Access**: atur default role, lalu override per orang atau impor CSV bila ada yang butuh role lain atau tanpa akses.
5. Aktifkan aplikasi lewat **Edit** (butuh minimal satu redirect URI).
6. Sajikan logo SVG di `<base URL>/favicon.svg` tanpa login. Space menampilkannya di halaman sign-in.
7. Isi juga `SESSION_SECRET` (minimal 32 karakter acak, mis. `openssl rand -hex 32`) dan `SPACE_OIDC_ISSUER` (tanya admin Space; berakhiran `/auth/oidc`).

Saat development, pakai provider tiruan di repo ini, jadi tidak perlu aplikasi terdaftar atau secret asli sampai deploy.
