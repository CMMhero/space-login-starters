# One prompt: add Sign in with Space to an existing app

Open an agent session (Claude Code, Codex, anything with shell access) in the app's repo, replace the two placeholders, and paste this.

```
Add "Sign in with Space" (OIDC) to this app. Replace or front the current login.

1. Get the references. Clone https://github.com/<OWNER>/space-login-starters into a scratch directory outside this repo
   (gh repo clone, or git clone). Read, in this order: AGENTS.md, docs/CONTRACT.md, docs/PROTOCOL.md, then the example
   that matches this app's stack:
     - examples/python-react   FastAPI backend + React/Vite front end
     - examples/node-react     Hono (Node/TypeScript) backend + the same React front end
     - examples/nextjs         Next.js App Router (route handlers + middleware)
     - examples/laravel        Laravel (service, controller, middleware, native session)
     - examples/php            standalone PHP, no framework
   Read this repo's own auth, session and routing code before you design anything, and follow its conventions.
2. Provider: <ISSUER URL, e.g. https://space.example.com/auth/oidc>. Read its discovery document; do not hardcode endpoints.
   <OPTIONAL: provider source is at PATH or REPO, read its OIDC docs for anything the protocol notes don't cover.>
3. Implement the contract from docs/CONTRACT.md in this app's backend and its front end. Adapt, don't paste blindly: keep this
   app's framework, folder layout, error style, logging and tests. Port the mock provider (mock-space/server.mjs) into this
   repo's test setup rather than calling the network.
4. Config comes from env vars only: APP_BASE_URL, SPACE_OIDC_ISSUER, SPACE_CLIENT_ID, SPACE_CLIENT_SECRET, SESSION_SECRET.
   Add them to the env example; never commit values.
5. Existing users: map them to provider accounts by email once, store `sub`, and tell me how you migrated. If the app has an
   emergency login, keep it behind an explicit env flag.
6. Protect every route that needs a session and role-gate admin routes. Stamp audit/history entries with {id: sub, name, email}.
7. Prove it: run the whole flow against the mock (login redirect, callback, /me, admin vs member, unknown role falls to the
   lowest, replayed callback refused, tampered state refused, logout then signed_out). Paste the output.
8. Update README and PRD. Work on a branch; do not touch main.

Before you finish, list anything in the contract you changed and why, and the redirect URI I need to register in the provider.
```
