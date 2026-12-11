# PRD: space-login-php

## Concept
A minimal PHP reference app for "Sign in with Space". Shows how an internal app authenticates people through the Space OIDC provider and keeps a login session.

## Features
- Sign in via Space: code flow, PKCE S256, confidential client (client_secret_basic).
- ID token verified locally: RS256 signature from JWKS, `iss`, `aud`, `exp`, `nonce`.
- State and `iss` (RFC 9207) checked on the callback; pending login state is single use and expires in 10 minutes.
- Session: native PHP session, 1 hour, id regenerated at login, HttpOnly, SameSite=Lax, Secure on https.
- Roles: `admin` and `member`; unknown role claims map to `member`.
- Logout of this app only, plus `space_signed_out` cookie to stop the auto sign-in bounce.
- `next` redirect restricted to local paths.
- Mock Space server and `demo.sh` for runs without credentials.

## Architecture
Front controller `public/index.php` calls `App\Auth`. `Auth` uses `Http` (discovery, token, JWKS) and `Jwt` (verification). Discovery is cached for an hour in the system temp dir. No database: the session holds `{id, name, email, role}`.

## Implementation notes
- Protocol notes live in `docs/PROTOCOL.md` at the repo root.
- Not yet done: refresh tokens. The session simply expires after an hour and re-authenticates silently. Add refresh or a `/userinfo` check if sessions must outlive the token.
- Not yet done: login rate limiting and CSRF token on logout (SameSite=Lax already blocks cross-site POST).
