import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hasValidSession } from "./lib/edge-session";

/**
 * Next 16 calls this file `proxy.ts` (it was `middleware.ts` before). It runs before every matched page request.
 *
 * What it does: a cookie-only gate. Signed-in (valid, unexpired session cookie): pass. Not signed in: go to
 * `/api/auth/login?next=<this page>`, unless `space_signed_out` is set, in which case show `/signed-out` and let the
 * person press the button. It never calls the provider.
 *
 * What it does not do: authorize. A cookie that passes here is only "probably signed in". Roles and anything
 * sensitive are checked again in route handlers (`requireRole`) and server components (`getSession`).
 */
export async function proxy(req: NextRequest) {
  const { pathname, search, searchParams } = req.nextUrl;
  const secret = process.env.SESSION_SECRET?.trim() ?? "";
  if (secret.length >= 32 && (await hasValidSession(secret, req.cookies.get("app_session")?.value))) return NextResponse.next();

  // The sign-in button page and failed-login messages must render without a session, or they would loop.
  if (pathname === "/signed-out" || (pathname === "/" && searchParams.has("login_error"))) return NextResponse.next();

  const target = req.nextUrl.clone();
  if (req.cookies.has("space_signed_out")) {
    target.pathname = "/signed-out";
    target.search = "";
  } else {
    target.pathname = "/api/auth/login";
    target.search = `?next=${encodeURIComponent(pathname + search)}`;
  }
  return NextResponse.redirect(target);
}

export const config = {
  // Pages only: API routes answer for themselves (401 JSON), and Next internals and static files skip the gate.
  matcher: ["/((?!api/|_next/|favicon\\.svg|favicon\\.ico).*)"],
};
