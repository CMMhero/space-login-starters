import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { getConfig } from "./config";

export type Role = "admin" | "member";

export const SESSION_COOKIE = "app_session";
export const PENDING_COOKIE = "oidc_pending";
/** Set at logout (browser-session cookie). While present the app shows "signed out" instead of auto-login. */
export const SIGNED_OUT_COOKIE = "space_signed_out";
export const SESSION_SECONDS = 60 * 60;
export const PENDING_SECONDS = 10 * 60;

/** The one mapping table: provider role key -> app role. Anything not listed is the lowest role, never higher. */
const ROLE_MAP: Record<string, Role> = { admin: "admin", member: "member" };
export const roleOf = (key: unknown): Role => (typeof key === "string" && Object.hasOwn(ROLE_MAP, key) ? ROLE_MAP[key]! : "member");

export interface SessionData {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  role: Role;
  /** Epoch seconds. */
  exp: number;
}

export interface PendingData {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  exp: number;
}

type Kind = "session" | "oidc";

const mac = (secret: string, kind: Kind, body: string) => createHmac("sha256", secret).update(`${kind}.${body}`).digest("hex");

/** `base64url(json).hex(hmac)`. The kind is part of the MAC input, so a pending cookie can never pass as a session. */
export function seal(secret: string, kind: Kind, payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(secret, kind, body)}`;
}

export function unseal(secret: string, kind: Kind, token: string | undefined): Record<string, unknown> | undefined {
  if (!token) return undefined;
  const parts = token.split(".");
  if (parts.length !== 2) return undefined;
  const [body, sig] = parts as [string, string];
  const want = Buffer.from(mac(secret, kind, body));
  const got = Buffer.from(sig);
  // Constant-time compare (lengths checked first because timingSafeEqual throws on a mismatch).
  if (got.length !== want.length || !timingSafeEqual(got, want)) return undefined;
  try {
    const data: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return data && typeof data === "object" ? (data as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const nowSec = () => Math.floor(Date.now() / 1000);

export const sealSession = (secret: string, s: Omit<SessionData, "exp">) =>
  seal(secret, "session", { ...s, exp: nowSec() + SESSION_SECONDS } satisfies SessionData);

export function readSession(secret: string, token: string | undefined): SessionData | undefined {
  const d = unseal(secret, "session", token);
  if (!d || !str(d.sub) || !str(d.name) || typeof d.email !== "string" || typeof d.exp !== "number" || d.exp <= nowSec()) return undefined;
  const role = d.role === "admin" ? "admin" : d.role === "member" ? "member" : undefined;
  if (!role) return undefined;
  return { sub: d.sub, name: d.name, email: d.email, role, exp: d.exp, ...(str(d.picture) ? { picture: d.picture } : {}) };
}

export const sealPending = (secret: string, p: Omit<PendingData, "exp">) =>
  seal(secret, "oidc", { ...p, exp: nowSec() + PENDING_SECONDS } satisfies PendingData);

export function readPending(secret: string, token: string | undefined): PendingData | undefined {
  const d = unseal(secret, "oidc", token);
  if (!d || !str(d.state) || !str(d.nonce) || !str(d.verifier) || !str(d.next) || typeof d.exp !== "number" || d.exp <= nowSec()) return undefined;
  return { state: d.state, nonce: d.nonce, verifier: d.verifier, next: d.next, exp: d.exp };
}

/** Post-login landing path. Only a plain local path survives; anything else becomes "/". */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || next.length > 300) return "/";
  if (!next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(next)) return "/";
  try {
    const u = new URL(next, "http://app.invalid");
    return u.origin === "http://app.invalid" ? `${u.pathname}${u.search}${u.hash}` : "/";
  } catch {
    return "/";
  }
}

/** Session of a route handler's request, or undefined (also when auth is not configured). */
export function sessionFromRequest(req: NextRequest): SessionData | undefined {
  const cfg = getConfig();
  return cfg ? readSession(cfg.sessionSecret, req.cookies.get(SESSION_COOKIE)?.value) : undefined;
}

/**
 * Session for server components and server actions. Use this (not the proxy) to decide what a person may see:
 * it verifies the HMAC with node:crypto and checks expiry.
 */
export async function getSession(): Promise<SessionData | undefined> {
  const cfg = getConfig();
  if (!cfg) return undefined;
  return readSession(cfg.sessionSecret, (await cookies()).get(SESSION_COOKIE)?.value);
}
