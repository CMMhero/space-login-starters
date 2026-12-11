import { existsSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { buildApp } from "./app.ts";
import { getConfig, port } from "./lib/config.ts";

const app = buildApp();

// Serve the built front end when it exists, with an SPA fallback to index.html.
const dist = resolve(fileURLToPath(new URL("../../web/dist", import.meta.url)));
if (existsSync(dist)) {
  const root = relative(process.cwd(), dist) || ".";
  app.use("*", serveStatic({ root }));
  app.get("*", serveStatic({ root, path: "index.html" }));
}

if (!getConfig()) console.warn("auth is not configured: set SPACE_OIDC_ISSUER, SPACE_CLIENT_ID, SPACE_CLIENT_SECRET, APP_BASE_URL and SESSION_SECRET (32+ chars)");
serve({ fetch: app.fetch, port: port() }, (info) => console.log(`API listening on http://localhost:${info.port}`));
