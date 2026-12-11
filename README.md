# space-login-starters

**English** | [Bahasa Indonesia](README.id.md)

Working examples of "Sign in with Space": OpenID Connect (authorization code + PKCE) against a Space provider, in the stacks we actually build with. Each one runs end to end against a local mock provider, so you can try it without credentials.

| Example | Stack | Dev port |
| --- | --- | --- |
| [`examples/python-react`](examples/python-react) | FastAPI + React/Vite | API 8020, web 5173 |
| [`examples/node-react`](examples/node-react) | Hono (TypeScript) + React/Vite | API 8030, web 5173 |
| [`examples/nextjs`](examples/nextjs) | Next.js App Router | 8050 |
| [`examples/laravel`](examples/laravel) | Laravel, native session | 8040 |
| [`examples/php`](examples/php) | Plain PHP, no dependencies | 8010 |
| [`mock-space`](mock-space) | Fake provider (Node, no deps) | 8011 |

## Try one

```sh
node mock-space/server.mjs                  # terminal 1: mock provider on :8011
cd examples/python-react/api && cp .env.example .env   # terminal 2: see that folder's README
```

Each example's README has the exact commands and the env values for the mock (client `demo-client`, secret `demo-secret`).

## Add it to an existing app with one prompt

[`PROMPT.md`](PROMPT.md) holds a prompt, in English and Bahasa Indonesia, that you paste into an agent session inside the app's repo, on any machine. The same prompt is at the bottom of each example README. It tells the agent to clone this repo, read [`AGENTS.md`](AGENTS.md) and the [contract](docs/CONTRACT.md), port the closest example into the app's own structure, test against the mock, and hand you a checklist. You register the app and create the client secret by hand in Space God Mode: [`docs/REGISTER-APP.md`](docs/REGISTER-APP.md). Copy-paste only the prompt: [English](https://raw.githubusercontent.com/CMMhero/space-login-starters/main/prompts/prompt.en.txt), [Bahasa Indonesia](https://raw.githubusercontent.com/CMMhero/space-login-starters/main/prompts/prompt.id.txt).

## Docs

- [`docs/PROTOCOL.md`](docs/PROTOCOL.md): what the provider sends and the rules that follow (sub as key, role fallback, one-hour window, app-only logout).
- [`docs/CONTRACT.md`](docs/CONTRACT.md): the HTTP surface every example implements.
- [`docs/REGISTER-APP.md`](docs/REGISTER-APP.md): registering the app and creating the client secret in Space God Mode (English and Bahasa Indonesia).

## What every example does

PKCE S256, `state` and `iss` checked, ID token verified (RS256 pinned, `iss`, `aud`, `exp`, `nonce`), single-use pending login, new session at login, HttpOnly SameSite=Lax cookies, local-only `next`, unknown roles fall to the lowest, logout ends the app session only and sets `space_signed_out` so the app doesn't bounce straight back in.

## License

MIT
