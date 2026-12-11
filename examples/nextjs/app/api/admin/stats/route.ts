import type { NextRequest } from "next/server";
import { json, requireRole } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const auth = requireRole(req, "admin");
  if (auth.error) return auth.error;
  return json({ users: 42, signups_today: 3, generated_at: new Date().toISOString() });
}
