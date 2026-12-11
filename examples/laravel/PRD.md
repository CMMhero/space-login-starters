# PRD: space-login-laravel

## Concept
A Laravel reference app for "Sign in with Space". It shows how an internal Laravel app authenticates people through the Space OIDC provider and keeps them signed in with Laravel's native session.

## Features
- Sign in via Space: authorization code, PKCE S256, confidential client (client_secret_basic).
- ID token verified with `firebase/php-jwt`: RS256 only, key by `kid` from the cached JWKS (one refetch on an unknown `kid`), `iss`, `aud`, `exp`, `iat`, `sub`, `nonce`.
- State and `iss` (RFC 9207) checked on the callback; the pending login is single use and expires in 10 minutes.
- The HTTP surface from `docs/CONTRACT.md`: `/api/auth/{login,callback,me,logout}`, `/api/health`, `/api/hello`, `/api/admin/stats`, with the contract's `login_error` codes.
- Session: Laravel file session, id regenerated at login, one hour, HttpOnly, SameSite=Lax, Secure on https.
- Roles `admin` and `member` from one config map; unknown role claims become `member`. `space.role:<role>` route middleware.
- Logout of this app only, plus the `space_signed_out` cookie.
- `next` limited to local paths.
- Blade pages: home, signed-out, `login_error` banner. Plain CSS, no build step.

## Architecture
`SpaceAuthController` is thin; `App\Services\SpaceOidc` holds the protocol (discovery and JWKS in Laravel's cache, `Http` client for the token call). `EnsureSpaceRole` guards routes. No database; settings come from env through `config/space.php`.

## Implementation notes
- All routes are in `routes/web.php` so they get session, cookies and CSRF. No CSRF exemptions; logout is protected by the token.
- Tests (PHPUnit) start `mock-space/server.mjs` on a free port and call the real provider endpoints. Only the browser hop is simulated, by passing the redirect's path and query to the test client.
- Not done: refresh tokens or `/userinfo` re-checks. The session expires after an hour and the browser goes through Space again.
