# node-react

Hono (TypeScript) backend (`server/`) and a React + TypeScript front end (`web/`). Implements [`docs/CONTRACT.md`](../../docs/CONTRACT.md). The front end is the same as in `python-react`.

## Run against the mock provider

```sh
# 1. mock provider on :8011
node ../../mock-space/server.mjs

# 2. API on :8030
cd server
cp .env.example .env     # then set: SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
                         #           SPACE_CLIENT_ID=demo-client  SPACE_CLIENT_SECRET=demo-secret
                         #           APP_BASE_URL=http://localhost:5173
                         #           SESSION_SECRET=<32+ random chars, e.g. openssl rand -hex 32>
pnpm install && pnpm dev

# 3. web on :5173 (proxies /api to :8030)
cd ../web && pnpm install && pnpm dev
```

Open http://localhost:5173, pick Alice (admin) or Bob (member).

## Production shape

`cd web && pnpm build`, then `pnpm start` in `server/`: it serves `web/dist` with a single-page-app fallback, one process and one origin. Set `APP_BASE_URL` to the public https origin and register `<APP_BASE_URL>/api/auth/callback` in the provider.

Tests: `cd server && pnpm test` (needs Node for the mock), `cd web && pnpm test`.
