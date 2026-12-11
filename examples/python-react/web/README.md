# Web (React + TypeScript)

Front end for the Space login starter. It only talks to the HTTP contract in [`docs/CONTRACT.md`](../../../docs/CONTRACT.md), so it works with any backend that implements it. Plain CSS, no UI library, light and dark through `prefers-color-scheme`.

## Run in dev

Start a backend first (the Python API listens on `8020`, the Node one on `8030`), with `APP_BASE_URL=http://localhost:5173`.

```sh
pnpm install
pnpm dev                     # http://localhost:5173, proxies /api to http://127.0.0.1:8020
VITE_API_TARGET=http://127.0.0.1:8030 pnpm dev   # point at a different backend
```

Open `http://localhost:5173`. With no session you are sent to Space, then back to the app.

## Build

```sh
pnpm typecheck
pnpm test
pnpm build                   # output in dist/
```

`dist/` is static. Serve it from the same origin as `/api` (the session cookie is same-origin), either from the backend or behind a reverse proxy.

## How the gate works

`src/features/auth/AuthGate.tsx` calls `GET /api/auth/me`:

- 200: renders the app with `{ user, role, logout }`.
- 401 with `signed_out: true`: "You're signed out" screen with a button.
- other 401: jumps to `/api/auth/login?next=<current path>`, at most once per 15 s per tab (`bounce-guard.ts`); a second attempt shows the button page.
- `?login_error=<code>` or a 503: message plus the button.
- Any later 401 from `/api/*` (outside `/api/auth/`) re-runs the check.
