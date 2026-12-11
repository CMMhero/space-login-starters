import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminStats from "../app/api/admin/stats/route";
import * as callback from "../app/api/auth/callback/route";
import * as login from "../app/api/auth/login/route";
import * as logout from "../app/api/auth/logout/route";
import * as me from "../app/api/auth/me/route";
import * as health from "../app/api/health/route";
import * as hello from "../app/api/hello/route";
import { resetDiscovery } from "../lib/oidc";
import { PENDING_COOKIE, SESSION_COOKIE, SIGNED_OUT_COOKIE, readPending, readSession, safeNext, sealPending, sealSession } from "../lib/session";
import { Jar, startMock } from "./helpers";
import type { Mock } from "./helpers";

const BASE = "http://localhost:8050";
const SECRET = "x".repeat(40);
let mock: Mock;

beforeAll(async () => {
  mock = await startMock();
});
afterAll(() => mock.stop());

beforeEach(() => {
  resetDiscovery();
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("SPACE_OIDC_ISSUER", mock.issuer);
  vi.stubEnv("SPACE_CLIENT_ID", "demo-client");
  vi.stubEnv("SPACE_CLIENT_SECRET", "demo-secret");
  vi.stubEnv("APP_BASE_URL", BASE);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

type Handler = (req: NextRequest) => Response | Promise<Response>;
const routes: Record<string, Partial<Record<"GET" | "POST", Handler>>> = {
  "/api/auth/login": login,
  "/api/auth/callback": callback,
  "/api/auth/me": me,
  "/api/auth/logout": logout as never,
  "/api/health": health,
  "/api/hello": hello,
  "/api/admin/stats": adminStats,
};

/** Calls the route handler for `path` directly, with the jar's cookies, and stores any Set-Cookie it gets back. */
const call = async (jar: Jar, path: string, init: { method?: "GET" | "POST" } = {}) => {
  const method = init.method ?? "GET";
  const url = new URL(path, BASE);
  const handler = routes[url.pathname]?.[method];
  if (!handler) throw new Error(`no handler for ${method} ${url.pathname}`);
  const res = await handler(new NextRequest(url, { method, headers: { cookie: jar.header() } }));
  jar.absorb(res);
  return res;
};

/** Run /login, follow the provider's redirect (as=<user> skips the picker), and return the callback path it sends back. */
async function startLogin(jar: Jar, as: string, next?: string) {
  const res = await call(jar, `/api/auth/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  expect(res.status).toBe(302);
  const authorize = new URL(res.headers.get("location")!);
  authorize.searchParams.set("as", as);
  const provider = await fetch(authorize, { redirect: "manual" });
  expect(provider.status).toBe(302);
  const back = new URL(provider.headers.get("location")!);
  return { authorize, callback: `${back.pathname}${back.search}` };
}

async function signIn(jar: Jar, as: string, next?: string) {
  const { callback: path } = await startLogin(jar, as, next);
  return call(jar, path);
}

const roleOfMe = async (jar: Jar) => ((await (await call(jar, "/api/auth/me")).json()) as { role: string }).role;

describe("login redirect", () => {
  it("goes to the provider with PKCE S256, state and nonce, and sets a scoped pending cookie", async () => {
    const jar = new Jar();
    const res = await call(jar, "/api/auth/login?next=/reports");
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get("location")!);
    expect(url.origin + url.pathname).toBe(`${new URL(mock.issuer).origin}/auth/oidc/authorize/`);
    const q = url.searchParams;
    expect(q.get("response_type")).toBe("code");
    expect(q.get("client_id")).toBe("demo-client");
    expect(q.get("redirect_uri")).toBe(`${BASE}/api/auth/callback`);
    expect(q.get("scope")).toBe("openid profile email");
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(q.get("state")!.length).toBeGreaterThanOrEqual(32);
    expect(q.get("nonce")!.length).toBeGreaterThanOrEqual(32);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${PENDING_COOKIE}=`))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/Max-Age=600/);
    expect(cookie).not.toMatch(/Secure/i);
    const pending = readPending(SECRET, jar.get(PENDING_COOKIE))!;
    expect(pending.state).toBe(q.get("state"));
    expect(pending.next).toBe("/reports");
  });

  it("marks cookies Secure when APP_BASE_URL is https", async () => {
    vi.stubEnv("APP_BASE_URL", "https://app.example.com");
    const res = await call(new Jar(), "/api/auth/login");
    expect(res.headers.getSetCookie().find((c) => c.startsWith(`${PENDING_COOKIE}=`))).toMatch(/Secure/i);
  });
});

describe("full flow", () => {
  it("signs alice in as admin, honours next, and serves the protected routes", async () => {
    const jar = new Jar();
    const cb = await signIn(jar, "alice", "/reports?tab=1");
    expect(cb.status).toBe(302);
    expect(cb.headers.get("location")).toBe("/reports?tab=1");
    expect(jar.get(PENDING_COOKIE)).toBeUndefined();
    const session = cb.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(session).toMatch(/Path=\//);

    const res = await call(jar, "/api/auth/me");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { id: "11111111-1111-4111-8111-111111111111", name: "Alice Admin", email: "alice@example.com" }, role: "admin" });
    expect((await call(jar, "/api/hello")).status).toBe(200);
    expect((await call(jar, "/api/admin/stats")).status).toBe(200);
    expect(readSession(SECRET, jar.get(SESSION_COOKIE))?.role).toBe("admin");
  });

  it("gives bob the member role and a 403 on the admin route", async () => {
    const jar = new Jar();
    expect((await signIn(jar, "bob")).headers.get("location")).toBe("/");
    expect(await roleOfMe(jar)).toBe("member");
    expect((await call(jar, "/api/hello")).status).toBe(200);
    const admin = await call(jar, "/api/admin/stats");
    expect(admin.status).toBe(403);
    expect(await admin.json()).toEqual({ error: "forbidden" });
  });

  it("maps an unknown provider role (carol) to member", async () => {
    const jar = new Jar();
    await signIn(jar, "carol");
    expect(await roleOfMe(jar)).toBe("member");
    expect((await call(jar, "/api/admin/stats")).status).toBe(403);
  });

  it("answers 401 on protected routes without a session, health stays public", async () => {
    const jar = new Jar();
    for (const path of ["/api/hello", "/api/admin/stats"]) {
      const res = await call(jar, path);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    expect(await (await call(jar, "/api/auth/me")).json()).toEqual({ error: "unauthorized", signed_out: false });
    const h = await call(jar, "/api/health");
    expect(h.status).toBe(200);
    expect(await h.json()).toEqual({ ok: true });
  });

  it("drops an unsafe next", async () => {
    const jar = new Jar();
    expect((await signIn(jar, "bob", "//evil.com")).headers.get("location")).toBe("/");
  });

  it("rejects an expired session cookie and a session signed with another key", async () => {
    const jar = new Jar();
    jar.set(SESSION_COOKIE, sealSession("z".repeat(40), { sub: "s", name: "N", email: "e", role: "admin" }));
    expect((await call(jar, "/api/auth/me")).status).toBe(401);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      jar.set(SESSION_COOKIE, sealSession(SECRET, { sub: "s", name: "N", email: "e", role: "admin" }));
      expect((await call(jar, "/api/auth/me")).status).toBe(200);
      vi.setSystemTime(Date.now() + 3601_000);
      expect((await call(jar, "/api/auth/me")).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("callback failures", () => {
  it("redirects a replayed callback to expired (pending cookie is single use)", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    expect((await call(jar, path)).headers.get("location")).toBe("/");
    const replay = await call(jar, path);
    expect(replay.status).toBe(302);
    expect(replay.headers.get("location")).toBe("/?login_error=expired");
  });

  it("redirects a callback with no pending cookie to expired", async () => {
    const res = await call(new Jar(), "/api/auth/callback?code=x&state=y");
    expect(res.headers.get("location")).toBe("/?login_error=expired");
  });

  it("rejects a tampered state and clears the pending cookie", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    const url = new URL(path, BASE);
    url.searchParams.set("state", "tampered");
    const res = await call(jar, `${url.pathname}${url.search}`);
    expect(res.headers.get("location")).toBe("/?login_error=state");
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    expect(jar.get(PENDING_COOKIE)).toBeUndefined();
  });

  it("rejects a foreign iss", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    const url = new URL(path, BASE);
    url.searchParams.set("iss", "https://evil.example.com");
    expect((await call(jar, `${url.pathname}${url.search}`)).headers.get("location")).toBe("/?login_error=state");
  });

  it("reports a provider error as denied", async () => {
    const jar = new Jar();
    await startLogin(jar, "alice");
    expect((await call(jar, "/api/auth/callback?error=access_denied")).headers.get("location")).toBe("/?login_error=denied");
  });

  it("rejects an ID token whose nonce is not the pending one (bad token)", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    // A correctly signed pending cookie holding a different nonce: the token was minted for another browser.
    const real = readPending(SECRET, jar.get(PENDING_COOKIE))!;
    jar.set(PENDING_COOKIE, sealPending(SECRET, { state: real.state, nonce: "other-nonce", verifier: real.verifier, next: "/" }));
    const res = await call(jar, path);
    expect(res.headers.get("location")).toBe("/?login_error=token");
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("answers upstream when the provider refuses the code (wrong PKCE verifier)", async () => {
    const jar = new Jar();
    const { callback: path, authorize } = await startLogin(jar, "alice");
    jar.set(PENDING_COOKIE, sealPending(SECRET, { state: authorize.searchParams.get("state")!, nonce: authorize.searchParams.get("nonce")!, verifier: "wrong", next: "/" }));
    expect((await call(jar, path)).headers.get("location")).toBe("/?login_error=upstream");
  });

  it("rejects a pending cookie signed with another key", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    jar.set(PENDING_COOKIE, sealPending("z".repeat(40), { state: "a", nonce: "b", verifier: "c", next: "/" }));
    expect((await call(jar, path)).headers.get("location")).toBe("/?login_error=expired");
  });

  it("does not accept a session cookie as a pending cookie", async () => {
    const jar = new Jar();
    const { callback: path } = await startLogin(jar, "alice");
    jar.set(PENDING_COOKIE, sealSession(SECRET, { sub: "s", name: "N", email: "e", role: "admin" }));
    expect((await call(jar, path)).headers.get("location")).toBe("/?login_error=expired");
  });
});

describe("logout", () => {
  it("clears the session, sets space_signed_out, and /me reports signed_out", async () => {
    const jar = new Jar();
    await signIn(jar, "alice");
    const out = await call(jar, "/api/auth/logout", { method: "POST" });
    expect(out.status).toBe(200);
    expect(await out.json()).toEqual({ ok: true });
    const marker = out.headers.getSetCookie().find((c) => c.startsWith(`${SIGNED_OUT_COOKIE}=1`))!;
    expect(marker).toMatch(/HttpOnly/i);
    expect(marker).toMatch(/SameSite=Lax/i);
    expect(marker).toMatch(/Path=\//);
    expect(marker).not.toMatch(/Max-Age|Expires/i);
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    const res = await call(jar, "/api/auth/me");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized", signed_out: true });
  });

  it("a later successful sign-in removes the signed-out marker", async () => {
    const jar = new Jar();
    await call(jar, "/api/auth/logout", { method: "POST" });
    expect(jar.get(SIGNED_OUT_COOKIE)).toBe("1");
    await signIn(jar, "bob");
    expect(jar.get(SIGNED_OUT_COOKIE)).toBeUndefined();
    expect((await call(jar, "/api/auth/me")).status).toBe(200);
  });
});

describe("not configured", () => {
  it.each([
    ["no secret", { SESSION_SECRET: "" }],
    ["short secret", { SESSION_SECRET: "too-short" }],
    ["no issuer", { SPACE_OIDC_ISSUER: "" }],
    ["no client id", { SPACE_CLIENT_ID: "" }],
    ["no base url", { APP_BASE_URL: "" }],
  ])("answers 503 (%s)", async (_label, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const res = await call(new Jar(), "/api/auth/login");
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    const status = await call(new Jar(), "/api/auth/me");
    expect(status.status).toBe(503);
    expect(await status.json()).toEqual({ error: "not_configured" });
  });
});

describe("safeNext", () => {
  it.each([
    ["/", "/"],
    ["/reports?tab=1", "/reports?tab=1"],
    ["/a/b#frag", "/a/b#frag"],
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    ["/\\/evil.com", "/"],
    ["/ok\nSet-Cookie: x=1", "/"],
    ["/ok\u0000", "/"],
    ["/ok\u007f", "/"],
    ["javascript:alert(1)", "/"],
    ["evil.com", "/"],
    ["", "/"],
    [undefined, "/"],
    [["/a"], "/"],
    [`/${"a".repeat(400)}`, "/"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
