import { getConfig } from "../../../../lib/config";
import { cookieOpts, json } from "../../../../lib/http";
import { SESSION_COOKIE, SIGNED_OUT_COOKIE } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export function POST() {
  const secure = cookieOpts(getConfig());
  const res = json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { ...secure, maxAge: 0 });
  // Browser-session cookie (no maxAge); the front end learns "signed out" only through /me because it is HttpOnly.
  res.cookies.set(SIGNED_OUT_COOKIE, "1", secure);
  return res;
}
