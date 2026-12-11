import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.ts";
import { resetDiscovery } from "../src/lib/oidc.ts";
import { PENDING_COOKIE, SESSION_COOKIE, SIGNED_OUT_COOKIE, readPending, readSession, sealPending } from "../src/lib/session.ts";
import { Jar, startMock } from "./helpers.ts";
import type { Mock } from "./helpers.ts";

const BASE = "http://localhost:5173";
const SECRET = "x".repeat(40);
const app = buildApp();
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
  return () => void vi.unstubAllEnvs();
});

const call = async (jar: Jar, path: string, init: RequestInit = {}) => {
  const res = await app.request(path, { ...init, headers: { ...(init.headers as Record<string, string>), cookie: jar.header() } });
  jar.absorb(res);
  return res;
};

/** Run /login, follow the provider's redirect (as=<user> skips the picker), and return the callback URL it sends back. */
async function startLogin(jar: Jar, as: string, next?: string) {
  const login = await call(jar, `/api/auth/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  expect(login.status).toBe(302);
  const authorize = new URL(login.headers.get("location")!);
  authorize.searchParams.set("as", as);
  const provider = await fetch(authorize, { redirect: "manual" });
  expect(provider.status).toBe(302);
  const back = new URL(provider.headers.get("location")!);
  return { login, authorize, callback: `${back.pathname}${back.search}`, back };
}

async function signIn(jar: Jar, as: string, next?: string) {
  const { callback } = await startLogin(jar, as, next);
  return call(jar, callback);
}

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

    const me = await call(jar, "/api/auth/me");
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user: { id: "11111111-1111-4111-8111-111111111111", name: "Alice Admin", email: "alice@example.com" }, role: "admin" });
    expect((await call(jar, "/api/hello")).status).toBe(200);
    expect((await call(jar, "/api/admin/stats")).status).toBe(200);
    expect(readSession(SECRET, jar.get(SESSION_COOKIE))?.role).toBe("admin");
  });

  it("gives bob the member role and a 403 on the admin route", async () => {
    const jar = new Jar();
    expect((await signIn(jar, "bob")).headers.get("location")).toBe("/");
    expect(((await (await call(jar, "/api/auth/me")).json()) as { role: string }).role).toBe("member");
    expect((await call(jar, "/api/hello")).status).toBe(200);
    const admin = await call(jar, "/api/admin/stats");
    expect(admin.status).toBe(403);
    expect(await admin.json()).toEqual({ error: "forbidden" });
  });

  it("maps an unknown provider role (carol) to member", async () => {
    const jar = new Jar();
    await signIn(jar, "carol");
    expect(((await (await call(jar, "/api/auth/me")).json()) as { role: string }).role).toBe("member");
    expect((await call(jar, "/api/admin/stats")).status).toBe(403);
  });

  it("answers 401 on protected routes without a session", async () => {
    const jar = new Jar();
    for (const path of ["/api/hello", "/api/admin/stats"]) {
      const res = await call(jar, path);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    expect(await (await call(jar, "/api/auth/me")).json()).toEqual({ error: "unauthorized", signed_out: false });
    expect((await call(jar, "/api/health")).status).toBe(200);
  });

  it("drops an unsafe next", async () => {
    const jar = new Jar();
    expect((await signIn(jar, "bob", "//evil.com")).headers.get("location")).toBe("/");
  });
});

describe("callback failures", () => {
  it("redirects a replayed callback to expired (pending cookie is single use)", async () => {
    const jar = new Jar();
    const { callback } = await startLogin(jar, "alice");
    expect((await call(jar, callback)).headers.get("location")).toBe("/");
    const replay = await call(jar, callback);
    expect(replay.status).toBe(302);
    expect(replay.headers.get("location")).toBe("/?login_error=expired");
  });

  it("redirects a callback with no pending cookie to expired", async () => {
    const res = await call(new Jar(), "/api/auth/callback?code=x&state=y");
    expect(res.headers.get("location")).toBe("/?login_error=expired");
  });

  it("rejects a tampered state", async () => {
    const jar = new Jar();
    const { callback } = await startLogin(jar, "alice");
    const url = new URL(callback, BASE);
    url.searchParams.set("state", "tampered");
    const res = await call(jar, `${url.pathname}${url.search}`);
    expect(res.headers.get("location")).toBe("/?login_error=state");
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("rejects a foreign iss", async () => {
    const jar = new Jar();
    const { callback } = await startLogin(jar, "alice");
    const url = new URL(callback, BASE);
    url.searchParams.set("iss", "https://evil.example.com");
    expect((await call(jar, `${url.pathname}${url.search}`)).headers.get("location")).toBe("/?login_error=state");
  });

  it("reports a provider error as denied", async () => {
    const jar = new Jar();
    await startLogin(jar, "alice");
    expect((await call(jar, "/api/auth/callback?error=access_denied")).headers.get("location")).toBe("/?login_error=denied");
  });

  it("rejects an ID token whose nonce is not the pending one", async () => {
    const jar = new Jar();
    const { callback } = await startLogin(jar, "alice");
    // Swap in a pending cookie (correctly signed) holding a different nonce, as if the token had been minted for another browser.
    const real = readPending(SECRET, jar.get(PENDING_COOKIE))!;
    jar.set(PENDING_COOKIE, sealPending(SECRET, { state: real.state, nonce: "other-nonce", verifier: real.verifier, next: "/" }));
    const res = await call(jar, callback);
    expect(res.headers.get("location")).toBe("/?login_error=token");
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("answers upstream when the provider refuses the code (wrong PKCE verifier)", async () => {
    const jar = new Jar();
    const { callback, authorize } = await startLogin(jar, "alice");
    jar.set(PENDING_COOKIE, sealPending(SECRET, { state: authorize.searchParams.get("state")!, nonce: authorize.searchParams.get("nonce")!, verifier: "wrong", next: "/" }));
    expect((await call(jar, callback)).headers.get("location")).toBe("/?login_error=upstream");
  });

  it("rejects a pending cookie signed with another key", async () => {
    const jar = new Jar();
    const { callback } = await startLogin(jar, "alice");
    jar.set(PENDING_COOKIE, sealPending("z".repeat(40), { state: "a", nonce: "b", verifier: "c", next: "/" }));
    expect((await call(jar, callback)).headers.get("location")).toBe("/?login_error=expired");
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
    expect(marker).not.toMatch(/Max-Age|Expires/i);
    expect(jar.get(SESSION_COOKIE)).toBeUndefined();
    const me = await call(jar, "/api/auth/me");
    expect(me.status).toBe(401);
    expect(await me.json()).toEqual({ error: "unauthorized", signed_out: true });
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
  ])("answers 503 (%s)", async (_label, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const login = await call(new Jar(), "/api/auth/login");
    expect(login.status).toBe(503);
    expect(login.headers.get("content-type")).toMatch(/text\/html/);
    const me = await call(new Jar(), "/api/auth/me");
    expect(me.status).toBe(503);
    expect(await me.json()).toEqual({ error: "not_configured" });
  });
});
