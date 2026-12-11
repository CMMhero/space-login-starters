import type { NextRequest } from "next/server";
import { getConfig } from "../../../../lib/config";
import { cookieOpts, redirect } from "../../../../lib/http";
import { completeLogin, LoginError } from "../../../../lib/oidc";
import {
  PENDING_COOKIE, readPending, roleOf, safeNext, sealSession, SESSION_COOKIE, SESSION_SECONDS, SIGNED_OUT_COOKIE,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cfg = getConfig();
  const fail = (code: string) => {
    const res = redirect(`/?login_error=${code}`);
    // Single use: the pending cookie is deleted on every outcome, so a replayed callback finds nothing.
    res.cookies.set(PENDING_COOKIE, "", { ...cookieOpts(cfg, "/api/auth"), maxAge: 0 });
    return res;
  };
  if (!cfg) return fail("config");
  const pending = readPending(cfg.sessionSecret, req.cookies.get(PENDING_COOKIE)?.value);
  if (!pending) return fail("expired");
  const q = req.nextUrl.searchParams;
  const code = q.get("code");
  const state = q.get("state");
  const iss = q.get("iss");
  if (q.has("error")) return fail("denied");
  // CSRF check: the state we sent must come back unchanged. RFC 9207: if `iss` is present it must be our issuer.
  if (!state || state !== pending.state || (iss !== null && iss !== cfg.issuer)) return fail("state");
  if (!code) return fail("state");
  try {
    const claims = await completeLogin(cfg, { code, verifier: pending.verifier, nonce: pending.nonce });
    const token = sealSession(cfg.sessionSecret, {
      sub: claims.sub, name: claims.name, email: claims.email, role: roleOf(claims.role), ...(claims.picture ? { picture: claims.picture } : {}),
    });
    const res = redirect(safeNext(pending.next)); // re-validated even though it was validated at login
    res.cookies.set(SESSION_COOKIE, token, { ...cookieOpts(cfg), maxAge: SESSION_SECONDS });
    res.cookies.set(SIGNED_OUT_COOKIE, "", { ...cookieOpts(cfg), maxAge: 0 });
    res.cookies.set(PENDING_COOKIE, "", { ...cookieOpts(cfg, "/api/auth"), maxAge: 0 });
    return res;
  } catch (err) {
    console.warn(`login: ${err instanceof Error ? err.message : err}`);
    return fail(err instanceof LoginError ? err.code : "token");
  }
}
