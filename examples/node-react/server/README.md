# Node API (Hono)

TypeScript backend implementing the auth contract in [`docs/CONTRACT.md`](../../../docs/CONTRACT.md): Sign in with Space (OIDC code flow + PKCE), a signed stateless session cookie, and two example protected routes. Hono on `@hono/node-server`, `jose` for ID token verification. Needs Node 22+ and pnpm.

## Layout

| File | Role |
| --- | --- |
| `src/index.ts` | Starts the server; serves `../web/dist` with an SPA fallback when it exists |
| `src/app.ts` | Builds the Hono app (tests call `app.request`) |
| `src/routes/auth.ts` | `/api/auth/login`, `callback`, `me`, `logout` |
| `src/lib/oidc.ts` | Discovery cache, PKCE, token exchange, ID token verification |
| `src/lib/session.ts` | HMAC cookie seal/unseal, role mapping, `safeNext` |
| `src/lib/config.ts` | Environment; no default issuer |

## Run it against the mock provider

```sh
pnpm install

# terminal 1: local stand-in for Space on :8011
node ../../../mock-space/server.mjs

# terminal 2
cp .env.example .env
# edit .env: issuer http://127.0.0.1:8011/auth/oidc, client demo-client / demo-secret,
# APP_BASE_URL=http://localhost:8030, SESSION_SECRET=<32+ random chars>
pnpm dev        # http://localhost:8030
```

With the Vite front end, keep `APP_BASE_URL=http://localhost:5173` (Vite proxies `/api` here) and register `http://localhost:5173/api/auth/callback` as the redirect URI.

Without a complete configuration, `/api/auth/login` answers `503` and `/api/auth/me` answers `503 {"error":"not_configured"}`.

## curl walk-through

```sh
curl -s localhost:8030/api/health                      # {"ok":true}
curl -s -i localhost:8030/api/hello                    # 401

# sign in as alice (admin) using the mock's ?as= shortcut
JAR=$(mktemp)
AUTH=$(curl -s -c $JAR -o /dev/null -w '%{redirect_url}' 'localhost:8030/api/auth/login?next=/')
CB=$(curl -s -o /dev/null -w '%{redirect_url}' "$AUTH&as=alice")
curl -s -c $JAR -b $JAR -i "$CB"                       # 302, sets app_session

curl -s -b $JAR localhost:8030/api/auth/me             # {"user":{...},"role":"admin"}
curl -s -b $JAR localhost:8030/api/hello
curl -s -b $JAR localhost:8030/api/admin/stats         # 200 for admin, 403 for member
curl -s -c $JAR -b $JAR -X POST localhost:8030/api/auth/logout
curl -s -b $JAR localhost:8030/api/auth/me             # {"error":"unauthorized","signed_out":true}
```

Use `as=bob` for a member (admin route answers 403) and `as=carol` for a role the app does not know (maps to member).

## Tests

```sh
pnpm typecheck
pnpm test
```

The tests start the mock provider on a free port and drive the whole flow through `app.request` with a small cookie jar.

## Decisions worth knowing

- The session lives entirely in the `app_session` cookie (1 hour). Nothing is stored server-side, so changing `SESSION_SECRET` signs everyone out.
- Roles come from one table in `src/lib/session.ts`. Add your app's role keys there; unknown keys stay `member`.
- Cookies are `SameSite=Lax` because the callback is a cross-site navigation from the provider. Add CSRF protection (Origin check) before adding state-changing routes beyond logout.
