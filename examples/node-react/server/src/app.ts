import { Hono } from "hono";
import { auth, sessionOf } from "./routes/auth.ts";

export function buildApp(): Hono {
  const app = new Hono();

  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/auth", auth);

  app.get("/api/hello", (c) => {
    const s = sessionOf(c);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    return c.json({ message: `Hello, ${s.name}`, role: s.role });
  });

  app.get("/api/admin/stats", (c) => {
    const s = sessionOf(c);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    if (s.role !== "admin") return c.json({ error: "forbidden" }, 403);
    return c.json({ uptime_seconds: Math.round(process.uptime()), node: process.version });
  });

  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));
  return app;
}
