# Laravel example: Sign in with Space

Laravel 13 app that signs people in through a Space (OIDC) provider: authorization code + PKCE, confidential client. It implements the HTTP surface in [`docs/CONTRACT.md`](../../docs/CONTRACT.md), so the shared React front end works against it too. The one difference: the session is Laravel's own (file driver), not the stateless signed cookie.

No database, no Node (except for the mock provider and the tests), no build step. Requires PHP 8.3+ with the usual Laravel extensions (`curl`, `openssl`, `mbstring`, `dom`, `xml`, `tokenizer`) and Composer.

## Run it against the mock provider

```sh
# terminal 1, from the repo root
node mock-space/server.mjs                       # http://127.0.0.1:8011/auth/oidc

# terminal 2
cd examples/laravel
composer install
cp .env.example .env
php artisan key:generate
```

Edit `.env` for the mock:

```ini
APP_BASE_URL=http://localhost:8040
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
```

```sh
php artisan serve --port=8040
```

Open <http://localhost:8040>. You land on the mock's picker; `alice` is an admin, `bob` a member, `carol` has a role the app does not know and becomes `member`.

Tests start the mock themselves on a free port (needs `node` on the PATH):

```sh
php artisan test
```

## Use a real provider

1. In the provider's admin, register the app. Redirect URI, exact match: `<APP_BASE_URL>/api/auth/callback`. Set the default role.
2. Copy the client id and secret (the secret is shown once) into `.env`:

   ```ini
   APP_ENV=production
   APP_DEBUG=false
   APP_URL=https://app.example.com
   APP_BASE_URL=https://app.example.com
   SPACE_OIDC_ISSUER=https://space.example.com/auth/oidc
   SPACE_CLIENT_ID=...
   SPACE_CLIENT_SECRET=...
   ```

   `https://` in `APP_BASE_URL` turns on `Secure` cookies. Behind a proxy, keep `APP_BASE_URL` the public origin.
3. Serve `public/` with PHP-FPM or similar. Keep `SESSION_DRIVER=file` (or any server-side driver) and make `storage/` writable. The file cache holds the discovery document and the JWKS for an hour.
4. Serve the app logo as SVG at `<APP_BASE_URL>/favicon.svg` so the provider can show it on its sign-in page.

If any of `APP_BASE_URL`, `SPACE_OIDC_ISSUER`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET` is empty, `/api/auth/login` answers `503` with a short HTML page and `/api/auth/me` answers `503 {"error":"not_configured"}`. There is no default issuer. `APP_KEY` (from `key:generate`) stands in for the contract's `SESSION_SECRET`: Laravel encrypts the session cookie with it.

## Redirect URI to register

```
<APP_BASE_URL>/api/auth/callback
```

Locally, with the mock: `http://localhost:8040/api/auth/callback` (the mock accepts any).

## What is where

| File | Job |
| --- | --- |
| `config/space.php` | Env-only settings, the provider-role to app-role map, role order |
| `app/Services/SpaceOidc.php` | Discovery (cached), PKCE, state and nonce, token exchange (Basic auth, Laravel `Http`), ID token check with `firebase/php-jwt` |
| `app/Http/Controllers/SpaceAuthController.php` | `login`, `callback`, `me`, `logout`, plus the example `/api/hello` and `/api/admin/stats` |
| `app/Http/Middleware/EnsureSpaceRole.php` | `->middleware('space.role:admin')` (or `space.role` / `space.auth` for any signed-in user) |
| `routes/web.php` | All routes, in the `web` group |
| `resources/views/` | `home`, `signed-out` (also shows the `login_error` banner), layout. Plain CSS in `public/css/app.css` |
| `tests/Feature/SpaceLoginTest.php` | The whole flow against the real mock process |

Protect your own routes:

```php
Route::middleware('space.role')->get('/reports', ...);          // any signed-in role
Route::middleware('space.role:admin')->post('/api/users', ...); // admin only
```

`/api/*` and JSON callers get `401 {"error":"unauthorized"}` or `403 {"error":"forbidden"}`; browser pages are redirected to `/api/auth/login?next=<page>`. In a controller, `SpaceOidc::user(request()->session())` returns `{id, name, email, role, picture?}`. Key your own data on `id` (the `sub`), never on email.

## Decisions worth knowing

- **Routes live in `web.php`, with no CSRF exemptions.** The contract wants `/api/auth/*` URLs, but Laravel's `api` group has no session, so they sit in the `web` group under a `/api` prefix. The only state-changing route, `POST /api/auth/logout`, keeps Laravel's CSRF check. The page puts the token in a `<meta name="csrf-token">` tag and sends it as `X-CSRF-TOKEN` from `fetch`; the Sign out button is a normal form with `@csrf`. The GET routes are not CSRF-checked by Laravel, and the callback is protected by the OIDC `state`.
- **Logout answers JSON** (`{"ok":true}`) as the contract says. Only a browser form post (an `Accept` header naming `text/html`) gets a `303` to `/signed-out`.
- **Session.** Laravel's session, id regenerated at login. The user and a one-hour expiry live in it; after an hour the browser goes through Space again. `SESSION_LIFETIME=60` (idle timeout) matches.
- **Pending login** (`state`, `nonce`, PKCE verifier, `next`) is stored in the session, used once, valid for 10 minutes. A failed attempt burns it too.
- **`space_signed_out`** is the only cookie left unencrypted (HttpOnly, SameSite=Lax, Path `/`, no expiry).
- **Roles.** `config/space.php` maps provider role keys to app roles; unknown keys become `member`. `space.role:x` accepts anyone at or above `x` in `role_order`.
- A callback with neither `code` nor `error` is reported as `upstream`; a provider that cannot be reached at login is `upstream` too.
