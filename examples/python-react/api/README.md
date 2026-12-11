# python-react: API

FastAPI backend for the "Sign in with Space" example. It implements the HTTP contract in [`docs/CONTRACT.md`](../../../docs/CONTRACT.md), so the React app in `../web` works against it unchanged.

## Layout

```
app/main.py        app, /api/health, /api/hello, /api/admin/stats, serves ../web/dist with SPA fallback
app/space_oidc.py  /api/auth/*: discovery, JWKS, PKCE, token exchange, ID token checks
app/session.py     signed cookies, role mapping, safe_next
app/settings.py    environment
tests/             pytest, drives the full flow against mock-space
```

Dependencies: `fastapi`, `uvicorn`, `pyjwt[crypto]`, `httpx`.

## Run it against the mock provider

You need [uv](https://docs.astral.sh/uv/) and Node 20+.

```sh
# terminal 1: mock provider on :8011
node ../../../mock-space/server.mjs

# terminal 2: this API on :8020
cp .env.example .env
```

Edit `.env` for the mock:

```
APP_BASE_URL=http://localhost:5173
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
SESSION_SECRET=<32+ random characters>
```

```sh
uv run --env-file .env python -m app.main
```

`PORT` (default 8020) and `HOST` (default 127.0.0.1) are read from the environment. With a real Space, use its issuer URL and the client id and secret from the app registration. There is no default issuer. If anything is missing, or `SESSION_SECRET` is shorter than 32 characters, `/api/auth/login` answers 503 and `/api/auth/me` answers `{"error":"not_configured"}`.

## Try it with curl

The redirect URI is `<APP_BASE_URL>/api/auth/callback`. To test without the Vite proxy, set `APP_BASE_URL=http://localhost:8020`.

```sh
curl -s localhost:8020/api/health                       # {"ok":true}
curl -s localhost:8020/api/auth/me                      # 401 {"error":"unauthorized","signed_out":false}

# sign in as alice (the mock skips its picker with ?as=)
L=$(curl -s -c jar -o /dev/null -w '%{redirect_url}' 'localhost:8020/api/auth/login?next=/')
CB=$(curl -s -o /dev/null -w '%{redirect_url}' "$L&as=alice")
curl -s -b jar -c jar -o /dev/null "$CB"

curl -s -b jar localhost:8020/api/auth/me               # {"user":{...},"role":"admin"}
curl -s -b jar localhost:8020/api/hello
curl -s -b jar localhost:8020/api/admin/stats           # 200 for alice, 403 for bob
curl -s -b jar -c jar -X POST localhost:8020/api/auth/logout
curl -s -b jar localhost:8020/api/auth/me               # 401 with "signed_out":true
```

Mock users: `alice` (admin), `bob` (member), `carol` (a role the app does not know, so she becomes `member`).

## Tests

```sh
uv run pytest
```

The suite starts the mock provider as a subprocess on a free port and drives the flow through FastAPI's `TestClient`. It needs `node` on the PATH.

## Notes

- Sessions are stateless: an HMAC-signed `app_session` cookie, one hour. The pending-login cookie is deleted on every callback outcome, and the provider's code is single use, so a replayed callback cannot sign anyone in.
- Roles come from one table in `app/session.py`. Unknown provider roles map to `member`.
- Logout ends this app's session only and sets `space_signed_out=1`.
