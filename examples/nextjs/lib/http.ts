import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getConfig } from "./config";
import type { Config } from "./config";
import { sessionFromRequest } from "./session";
import type { SessionData } from "./session";

/**
 * 302 with a relative Location. NextResponse.redirect() wants an absolute URL, and behind a proxy the request's own
 * origin is often the internal one, so a relative path is the safer answer (browsers resolve it against the public URL).
 */
export const redirect = (location: string) => new NextResponse(null, { status: 302, headers: { location } });

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

// Lax, not Strict: the callback is a cross-site top-level navigation from the provider and Strict would drop the cookie.
export const cookieOpts = (cfg: Pick<Config, "secure"> | undefined, path = "/") => ({
  httpOnly: true,
  sameSite: "lax" as const,
  path,
  secure: cfg?.secure ?? false,
});

export const NOT_CONFIGURED_PAGE =
  "<!doctype html><title>Not configured</title><h1>Sign-in is not configured</h1><p>Set the SPACE_* variables, APP_BASE_URL and SESSION_SECRET (32+ chars). See .env.example.</p>";

type Guard = { session: SessionData; error?: undefined } | { error: NextResponse; session?: undefined };

/** The signed-in session for a protected API route, or the error response to return (503, 401 or 403). */
export function requireRole(req: NextRequest, role?: "admin"): Guard {
  if (!getConfig()) return { error: json({ error: "not_configured" }, 503) };
  const session = sessionFromRequest(req);
  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  if (role && session.role !== role) return { error: json({ error: "forbidden" }, 403) };
  return { session };
}
