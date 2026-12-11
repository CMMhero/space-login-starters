import { Hono } from "hono";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { getConfig } from "../lib/config.ts";
import type { Config } from "../lib/config.ts";
import { authorizeUrl, completeLogin, LoginError, newLoginRequest } from "../lib/oidc.ts";
import {
  PENDING_COOKIE, PENDING_SECONDS, readPending, readSession, roleOf, safeNext, sealPending, sealSession, SESSION_COOKIE, SESSION_SECONDS,
  SIGNED_OUT_COOKIE,
} from "../lib/session.ts";
import type { SessionData } from "../lib/session.ts";

export const auth = new Hono();

const fail = (c: Context, code: string) => c.redirect(`/?login_error=${code}`);
const NOT_CONFIGURED_PAGE = "<!doctype html><title>Not configured</title><h1>Sign-in is not configured</h1><p>Set the SPACE_* variables, APP_BASE_URL and SESSION_SECRET (32+ chars). See .env.example.</p>";

// Lax, not Strict: the callback is a cross-site top-level navigation from the provider and Strict would drop the cookie.
const cookieOpts = (cfg: Config, maxAge?: number) => ({ httpOnly: true, sameSite: "Lax" as const, path: "/", secure: cfg.secure, ...(maxAge ? { maxAge } : {}) });
// Pending cookie is scoped to the auth routes only.
const pendingOpts = (cfg: Config) => ({ ...cookieOpts(cfg, PENDING_SECONDS), path: "/api/auth" });

/** The signed-in session of this request, or undefined (also when not configured). */
export function sessionOf(c: Context): SessionData | undefined {
  const cfg = getConfig();
  return cfg ? readSession(cfg.sessionSecret, getCookie(c, SESSION_COOKIE)) : undefined;
}

auth.get("/login", async (c) => {
  const cfg = getConfig();
  if (!cfg) return c.html(NOT_CONFIGURED_PAGE, 503);
  const req = newLoginRequest();
  let url: string;
  try {
    url = await authorizeUrl(cfg, req);
  } catch (err) {
    console.warn(`login: ${err instanceof Error ? err.message : err}`);
    return fail(c, "upstream");
  }
  // state, nonce and the PKCE verifier live in a signed cookie, so the server stays stateless.
  setCookie(c, PENDING_COOKIE, sealPending(cfg.sessionSecret, { ...req, next: safeNext(c.req.query("next")) }), pendingOpts(cfg));
  return c.redirect(url);
});

auth.get("/callback", async (c) => {
  const cfg = getConfig();
  if (!cfg) return fail(c, "config");
  const pending = readPending(cfg.sessionSecret, getCookie(c, PENDING_COOKIE));
  // Single use: the pending cookie is deleted on every outcome, so a replayed callback finds nothing.
  deleteCookie(c, PENDING_COOKIE, pendingOpts(cfg));
  if (!pending) return fail(c, "expired");
  const { code, state, iss, error } = c.req.query();
  if (error) return fail(c, "denied");
  // CSRF check: the state we sent must come back unchanged. RFC 9207: if `iss` is present it must be our issuer.
  if (!state || state !== pending.state || (iss !== undefined && iss !== cfg.issuer)) return fail(c, "state");
  if (!code) return fail(c, "state");
  try {
    const claims = await completeLogin(cfg, { code, verifier: pending.verifier, nonce: pending.nonce });
    const token = sealSession(cfg.sessionSecret, {
      sub: claims.sub, name: claims.name, email: claims.email, role: roleOf(claims.role), ...(claims.picture ? { picture: claims.picture } : {}),
    });
    setCookie(c, SESSION_COOKIE, token, cookieOpts(cfg, SESSION_SECONDS));
    deleteCookie(c, SIGNED_OUT_COOKIE, { path: "/" });
    return c.redirect(safeNext(pending.next)); // re-validated even though we validated at login
  } catch (err) {
    console.warn(`login: ${err instanceof Error ? err.message : err}`);
    return fail(c, err instanceof LoginError ? err.code : "token");
  }
});

auth.get("/me", (c) => {
  const cfg = getConfig();
  if (!cfg) return c.json({ error: "not_configured" }, 503);
  const s = readSession(cfg.sessionSecret, getCookie(c, SESSION_COOKIE));
  if (!s) return c.json({ error: "unauthorized", signed_out: getCookie(c, SIGNED_OUT_COOKIE) !== undefined }, 401);
  return c.json({ user: { id: s.sub, name: s.name, email: s.email, ...(s.picture ? { picture: s.picture } : {}) }, role: s.role });
});

auth.post("/logout", (c) => {
  const cfg = getConfig();
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  // Browser-session cookie (no Max-Age); the front end learns "signed out" only through /me because it is HttpOnly.
  setCookie(c, SIGNED_OUT_COOKIE, "1", { httpOnly: true, sameSite: "Lax", path: "/", secure: cfg?.secure ?? false });
  return c.json({ ok: true });
});
