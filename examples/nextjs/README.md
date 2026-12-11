# Sign in with Space: Next.js

Next.js (App Router, TypeScript strict) example of the [auth contract](../../docs/CONTRACT.md). It uses the stateless signed-cookie session, so the route handlers, JSON shapes and `login_error` codes match the Python and Node examples. Background on the provider is in [PROTOCOL.md](../../docs/PROTOCOL.md).

Dev port: **8050**.

## Run it against the mock provider

From the repo root, start the mock (port 8011):

```sh
node mock-space/server.mjs
```

Then, in `examples/nextjs`:

```sh
pnpm install
cat > .env.local <<'ENV'
APP_BASE_URL=http://localhost:8050
SPACE_OIDC_ISSUER=http://127.0.0.1:8011/auth/oidc
SPACE_CLIENT_ID=demo-client
SPACE_CLIENT_SECRET=demo-secret
SESSION_SECRET=any-random-string-of-at-least-32-characters
ENV
pnpm dev
```

Open <http://localhost:8050>. You land on the mock's picker: Alice (admin), Bob (member) or Carol (unknown role, becomes member). Add `&as=alice` to the authorize URL to skip the picker.

## Against a real provider

1. Register the app in the provider's admin. Redirect URI: `<APP_BASE_URL>/api/auth/callback`, for example `https://app.example.com/api/auth/callback` (exact match, https in production).
2. Copy `.env.example` to `.env.local` and fill in `SPACE_OIDC_ISSUER` (like `https://space.example.com/auth/oidc`), `SPACE_CLIENT_ID`, `SPACE_CLIENT_SECRET`, `APP_BASE_URL` and a `SESSION_SECRET` of 32+ characters (`openssl rand -base64 48`).
3. `pnpm build && pnpm start` (port 8050; put your reverse proxy in front).

If any variable is missing, `/api/auth/login` answers `503` and `/api/auth/me` answers `503 {"error":"not_configured"}`. There are no defaults.

## Scripts

| Command | Does |
| --- | --- |
| `pnpm dev` | `next dev -p 8050` |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest. Starts the mock on a free port and calls the route handlers directly |

## Layout

```
app/api/auth/{login,callback,me,logout}/route.ts   the contract's routes
app/api/{health,hello}/route.ts, app/api/admin/stats/route.ts
app/page.tsx             server component: greeting, email, role badge, login_error banner
app/signed-out/page.tsx  "You're signed out" + button
components/              SignInPanel (banner + button), Dashboard (client: API buttons, sign out)
proxy.ts                 cookie-only gate for page requests (Next 16's name for middleware.ts)
lib/config.ts            env, read per call; undefined until complete
lib/session.ts           HMAC cookie, roles, safeNext, getSession()
lib/edge-session.ts      the same cookie check in Web Crypto, for proxy.ts
lib/oidc.ts              discovery cache, PKCE, token exchange, ID token check (jose)
lib/http.ts              redirect/json helpers, requireRole()
tests/                   vitest + mock provider
```

## Decisions where the contract is silent

- **`proxy.ts`, not `middleware.ts`.** Next 16 renamed the file. On Next 15 or older, rename it to `middleware.ts` and the export to `middleware`.
- **Two checks, two jobs.** `proxy.ts` only checks that the session cookie is present, correctly signed and unexpired (Web Crypto), then redirects page requests to `/api/auth/login?next=...`. It never asks the provider and never decides roles. Route handlers (`requireRole`) and server components (`getSession`) do the real authorization.
- **`space_signed_out` set:** anonymous page requests go to `/signed-out` instead of login. `/signed-out` and `/?login_error=...` render without a session, so the button page cannot loop.
- **Relative redirects.** Handlers answer `302` with a relative `Location` (`/?login_error=expired`). `NextResponse.redirect` needs an absolute URL and would use the internal origin behind a proxy.
- Cookie `exp` is epoch seconds; the MAC is hex, as in the contract.
- `/api/hello` and `/api/admin/stats` answer `503 {"error":"not_configured"}` when auth is not configured.
- No refresh: the session lasts one hour, then the browser goes through the provider again, which re-reads the role.
