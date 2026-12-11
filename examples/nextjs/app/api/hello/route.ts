import type { NextRequest } from "next/server";
import { json, requireRole } from "../../../lib/http";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const auth = requireRole(req);
  if (auth.error) return auth.error;
  return json({ message: `Hello, ${auth.session.name}`, role: auth.session.role });
}
