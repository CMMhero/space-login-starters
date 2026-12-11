# python-react

FastAPI backend (`api/`) and a React + TypeScript front end (`web/`). Implements [`docs/CONTRACT.md`](../../docs/CONTRACT.md).

## Run against the mock provider

```sh
# 1. mock provider on :8011
node ../../mock-space/server.mjs

# 2. API on :8020
cd api
cp .env.example .env     # then set: SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
                         #           SPACE_CLIENT_ID=demo-client  SPACE_CLIENT_SECRET=demo-secret
                         #           APP_BASE_URL=http://localhost:5173
                         #           SESSION_SECRET=<32+ random chars, e.g. openssl rand -hex 32>
uv run --env-file .env python -m app.main

# 3. web on :5173 (proxies /api to :8020)
cd ../web && pnpm install && pnpm dev
```

Open http://localhost:5173, pick Alice (admin) or Bob (member).

## Production shape

`cd web && pnpm build`, then run the API: it serves `web/dist` with a single-page-app fallback, so one process and one origin. Set `APP_BASE_URL` to the public https origin and register `<APP_BASE_URL>/api/auth/callback` in the provider.

Tests: `cd api && uv run pytest` (needs Node for the mock), `cd web && pnpm test`.
