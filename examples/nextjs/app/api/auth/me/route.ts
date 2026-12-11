import type { NextRequest } from "next/server";
import { getConfig } from "../../../../lib/config";
import { json } from "../../../../lib/http";
import { SIGNED_OUT_COOKIE, sessionFromRequest } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  if (!getConfig()) return json({ error: "not_configured" }, 503);
  const s = sessionFromRequest(req);
  if (!s) return json({ error: "unauthorized", signed_out: req.cookies.has(SIGNED_OUT_COOKIE) }, 401);
  return json({ user: { id: s.sub, name: s.name, email: s.email, ...(s.picture ? { picture: s.picture } : {}) }, role: s.role });
}
