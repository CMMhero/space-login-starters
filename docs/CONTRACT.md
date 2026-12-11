# The auth contract

**English** | [Bahasa Indonesia](CONTRACT.id.md)

Every backend example (`python-react`, `node-react`, `nextjs`, `laravel`) implements this HTTP surface (routes, JSON shapes, `login_error` codes, cookie names where stated), so one React front end works with all of them. The cookie format under "Session" is mandatory for the stateless examples (`python-react`, `node-react`); `nextjs` and `laravel` may use their framework's native session as long as the routes and JSON are the same. The plain `php` example is standalone and uses its own routes.

## Environment

| Var | Notes |
| --- | --- |
| `APP_BASE_URL` | Public origin of the app, no trailing slash. Redirect URI is `<APP_BASE_URL>/api/auth/callback`. `Secure` cookies when it starts with `https://`. |
| `SPACE_OIDC_ISSUER` | Required, no default. e.g. `https://space.example.com/auth/oidc` |
| `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET` | From the provider's app registration (shown once). |
| `SESSION_SECRET` | At least 32 chars. Signs the session and pending-login cookies. No default; if missing or short, auth answers "not configured". |
| `PORT` | Listen port. |

If any of the above is missing, `/api/auth/login` answers `503` with a plain HTML page and `/api/auth/me` answers `503 {"error":"not_configured"}`.

## Endpoints

| Route | Behaviour |
| --- | --- |
| `GET /api/auth/login?next=/path` | `302` to the provider authorize URL (response_type=code, scope `openid profile email`, state, nonce, PKCE S256). Stores `{state, nonce, verifier, next}` in a signed HttpOnly cookie `oidc_pending` (Path `/api/auth`, 10 min). `next` must be a local path (see below). |
| `GET /api/auth/callback` | Checks the pending cookie, `state`, `iss` (RFC 9207, when present), exchanges the code (client_secret_basic, form-encoded body, code_verifier), verifies the ID token. Success: sets the session cookie, deletes `space_signed_out`, deletes the pending cookie, `302` to `next`. Failure: deletes the pending cookie and `302` to `/?login_error=<code>`. |
| `GET /api/auth/me` | `200 {"user":{"id","name","email","picture"?},"role":"admin"\|"member"}` or `401 {"error":"unauthorized","signed_out":bool}`. `signed_out` is true when the `space_signed_out` cookie is present (it is HttpOnly, so the front end can only learn this from the server). |
| `POST /api/auth/logout` | `200 {"ok":true}`. Deletes the session cookie, sets `space_signed_out=1` (HttpOnly, SameSite=Lax, Path `/`, no expiry = browser session). Does not end the provider session. |
| `GET /api/health` | `200 {"ok":true}`, public. |
| `GET /api/hello` | Example protected route, any signed-in role. `401 {"error":"unauthorized"}` without a session. |
| `GET /api/admin/stats` | Example admin-only route. `403 {"error":"forbidden"}` for other roles. |

`login_error` codes: `expired` (no/old pending cookie), `denied` (provider returned `error`), `state` (state or iss mismatch), `upstream` (provider unreachable or refused the code), `token` (ID token failed verification), `config` (not configured).

## Session

- Stateless: an HMAC-SHA256 signed cookie `app_session` carrying `{sub, name, email, picture?, role, exp}`. `exp` is 1 hour. HttpOnly, SameSite=Lax, Path `/`, `Secure` on https.
- The cookie value is `base64url(json).hex(hmac)`; the HMAC input is `<kind>.<body>` where kind is `session` or `oidc`, so one cookie can never be replayed as the other. Compare with a constant-time function.
- Key users on `sub`, never on email.

## Roles

One mapping table in the code: provider role key to app role. Unknown keys map to the lowest role (`member`), never higher.

## `next` safety

Accept only a string that starts with `/`, not `//`, with no `\`, no control characters, and no scheme or host once parsed. Otherwise use `/`.

## ID token verification

RS256 only (reject any other `alg`), key picked by `kid` from the JWKS (cache for an hour; refetch once on an unknown `kid`), check `iss`, `aud` contains the client id, `exp` (30 s leeway), `iat`, `sub` present, and `nonce` equals the pending one.

## Front end

`AuthGate` calls `/api/auth/me`. 200: render the app. 401 with `signed_out: true`: show the "You're signed out" screen with a button. 401 otherwise: go to `/api/auth/login?next=<current path>` once (guard against loops with a `sessionStorage` timestamp; two jumps within 15 s show the button page instead). `?login_error=` shows a message and the button. Any later 401 from the API re-runs the check.

## Dev ports

Mock provider `8011`, Python API `8020`, Node API `8030`, Vite `5173` (proxies `/api` to the API). In dev, `APP_BASE_URL=http://localhost:5173`.
