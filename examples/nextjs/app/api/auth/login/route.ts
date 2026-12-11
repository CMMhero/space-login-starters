import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getConfig } from "../../../../lib/config";
import { cookieOpts, NOT_CONFIGURED_PAGE, redirect } from "../../../../lib/http";
import { authorizeUrl, newLoginRequest } from "../../../../lib/oidc";
import { PENDING_COOKIE, PENDING_SECONDS, safeNext, sealPending } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cfg = getConfig();
  if (!cfg) return new NextResponse(NOT_CONFIGURED_PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  const login = newLoginRequest();
  let url: string;
  try {
    url = await authorizeUrl(cfg, login);
  } catch (err) {
    console.warn(`login: ${err instanceof Error ? err.message : err}`);
    return redirect("/?login_error=upstream");
  }
  // state, nonce and the PKCE verifier live in a signed cookie, so the server stays stateless.
  const res = redirect(url);
  res.cookies.set(PENDING_COOKIE, sealPending(cfg.sessionSecret, { ...login, next: safeNext(req.nextUrl.searchParams.get("next")) }), {
    ...cookieOpts(cfg, "/api/auth"),
    maxAge: PENDING_SECONDS,
  });
  return res;
}
