# space-login-php

A small PHP app that signs people in with their Space account (the OpenID Connect provider). No framework, no Composer packages. It needs PHP 8.1+ with `curl` and `openssl`.

## How it works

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

- Flow: authorization code with PKCE (S256), confidential client, secret sent with HTTP Basic.
- The user key is the `sub` claim (a UUID), never the email.
- `role` is this app's role from Space. Unknown values fall to `member`, never higher.
- The session lasts one hour, the same as the token. After that the browser goes through Space again, which re-reads the role.
- Logout ends this app's session only and sets `space_signed_out=1`, so `/` shows a "Sign in with Space" button instead of bouncing straight back in. This is how the other internal apps behave.

## Try it now (no credentials needed)

`mock/index.php` is a stand-in for Space with the same endpoints and rules. `demo.sh` starts it plus the app and walks the whole flow with curl:

```sh
./demo.sh
```

Or click through it in a browser:

```sh
cp .env.demo .env
php -S 127.0.0.1:8011 mock/index.php &                 # mock Space
php -S 127.0.0.1:8010 -t public public/index.php       # the app
# open http://127.0.0.1:8010 and pick Alice (admin) or Bob (member)
```

## Use the real Space

1. In Space God Mode, Sign-in & access, Apps, **Register app**. Use the redirect URI `<APP_BASE_URL>/callback`, for example `https://myapp.example.com/callback`. Copy the client secret, it shows once.
2. `cp .env.example .env` and fill in `APP_BASE_URL`, `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`.
3. Run behind HTTPS in production. The session cookie is `Secure` when `APP_BASE_URL` starts with `https://`.

## Layout

| Path | What |
| --- | --- |
| `public/index.php` | Router: `/`, `/login`, `/callback`, `/logout` (POST), `/me`, `/admin` |
| `src/Auth.php` | The OIDC flow, session, role mapping, safe `next` redirect |
| `src/Jwt.php` | RS256 ID token check against the JWKS (JWK to PEM by hand) |
| `src/Http.php`, `src/Env.php` | curl JSON client, `.env` reader |
| `mock/index.php` | Fake Space for local runs. Never deploy it |
| `demo.sh` | End-to-end walkthrough |

## Protecting a page

```php
$u = Auth::user() ?? (header('Location: /login?next=/reports') ?: exit);
if ($u['role'] !== 'admin') { http_response_code(403); exit('Admins only'); }
```
