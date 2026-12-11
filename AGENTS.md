# Instructions for agents using this repo

You were pointed here to add "Sign in with Space" to another app. This repo is the reference, not the destination: do not copy it wholesale into the target repo.

1. `docs/CONTRACT.md` is the spec. Implement that HTTP surface, that cookie shape, that error-code vocabulary and that front-end behaviour.
2. `docs/PROTOCOL.md` explains what the provider sends and why the rules exist (sub as key, role fallback, one-hour window, app-only logout).
3. Pick the closest example under `examples/` and port its logic into the target app's own structure and conventions. Look at how the target app does sessions, config, errors and tests first.
4. Security rules that must survive the port: PKCE S256, `state` and `iss` check, nonce check, RS256 pinned, `aud` and `iss` verified, single-use short-lived pending cookie, session id or cookie renewed at login, HttpOnly + SameSite=Lax (+ Secure on https) cookies, constant-time comparisons, `next` restricted to local paths, no secrets in the repo, no default issuer or secret.
5. Test against `mock-space/server.mjs` (Node 20+, zero deps; `?as=alice|bob|carol` picks a user; carol has an unknown role). Run the checklist in `PROMPT.md` step 8 and show the output.
6. Never ask the human to paste the client secret into chat, never invent one, never commit one. They create it by hand in God Mode (`docs/REGISTER-APP.md`) and put it in the app's environment. Leave the value empty in env examples.
7. Do not publish anything private from the target app into this repo.
