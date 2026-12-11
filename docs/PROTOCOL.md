# Space OIDC: what the provider gives you

**English** | [Bahasa Indonesia](PROTOCOL.id.md)

Space is an OpenID Connect provider (a Plane fork with an OIDC module). Replace the host with your own.

- Issuer: `https://space.example.com/auth/oidc`. Discovery: `<issuer>/.well-known/openid-configuration`. Read endpoints from it.
- Flow: authorization code with PKCE `S256`, required. Implicit and password grants are off.
- Client: confidential. Secret via HTTP Basic (`client_secret_basic`) or in the form body.
- Scopes: `openid profile email`. ID tokens are RS256; the `kid` matches the JWKS. Authorization responses carry `iss`.
- Tokens last 1 hour. Refresh tokens rotate and die 7 days after the last access token.

## Claims

| Claim | Meaning |
| --- | --- |
| `sub` | User id (UUID). Stable. Key your users on it. |
| `email`, `email_verified` | |
| `name`, `preferred_username` | Full name, display name |
| `picture` | Only when the person has one |
| `role` | One of the app's own role keys. Unknown value: treat as the lowest role. |

## Roles and revocation

Access is decided in Space: deactivated account or app turned off means no access (no code is issued); otherwise a per-app override, else the app's default role. Role changes delete live tokens, so refresh and `/userinfo` fail at once. An app whose session outlasts an hour should refresh or call `/userinfo` hourly and drop the session on failure. The examples skip refresh: the session expires after one hour and the browser goes back through Space.

## Logout

Apps sign out of themselves only: delete the session cookie, set a browser-session cookie `space_signed_out=1`. With no session and no such cookie, an app sends the browser straight to login, and Space answers without a prompt while the person is signed in there. With the cookie, show a "signed out" page and a button.

An end-session endpoint exists for apps that must also end the Space session: `<issuer>/logout/?id_token_hint=<id_token>&post_logout_redirect_uri=<registered uri>`.

## Registering an app

In the provider's admin: name, slug, base URL, redirect URIs (exact match, https only in production), default role, active. The client secret shows once. Serve the app logo as SVG at `<base_url>/favicon.svg` with no sign-in so the provider can show it on its sign-in page.
