import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { JWTVerifyGetKey } from "jose";
import type { Config } from "./config";

const TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/** Why a sign-in failed. `code` is the `login_error` value sent to the browser; `message` only goes to the server log. */
export class LoginError extends Error {
  constructor(
    readonly code: "upstream" | "token",
    message: string,
  ) {
    super(message);
  }
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}
interface Entry {
  at: number;
  doc: Discovery;
  keys: JWTVerifyGetKey;
}

const cache = new Map<string, Entry>();
export const resetDiscovery = () => cache.clear();

/** Discovery document + JWKS, cached for an hour per issuer. jose refetches the JWKS once on an unknown `kid`. */
async function discover(issuer: string): Promise<Entry> {
  const hit = cache.get(issuer);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  let doc: Partial<Discovery>;
  try {
    const res = await fetch(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    doc = (await res.json()) as Partial<Discovery>;
  } catch (err) {
    throw new LoginError("upstream", `discovery failed: ${err instanceof Error ? err.message : err}`);
  }
  if (doc.issuer?.replace(/\/+$/, "") !== issuer) throw new LoginError("upstream", `discovery issuer ${doc.issuer} is not ${issuer}`);
  if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) throw new LoginError("upstream", "discovery is missing an endpoint");
  const entry: Entry = {
    at: Date.now(),
    doc: doc as Discovery,
    keys: createRemoteJWKSet(new URL(doc.jwks_uri), { cacheMaxAge: TTL_MS, timeoutDuration: TIMEOUT_MS }),
  };
  cache.set(issuer, entry);
  return entry;
}

const random = (bytes: number) => randomBytes(bytes).toString("base64url");

export interface LoginRequest {
  state: string;
  nonce: string;
  verifier: string;
}
export const newLoginRequest = (): LoginRequest => ({ state: random(32), nonce: random(32), verifier: random(48) });

export async function authorizeUrl(cfg: Config, req: LoginRequest): Promise<string> {
  const { doc } = await discover(cfg.issuer);
  const url = new URL(doc.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: "openid profile email",
    state: req.state,
    nonce: req.nonce,
    code_challenge: createHash("sha256").update(req.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export interface Claims {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  /** The provider's raw role key; map it with `roleOf`. */
  role: unknown;
}

const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);

/** Keep `picture` only when it is an absolute https URL of sane length. */
function avatar(v: unknown): string | undefined {
  const raw = text(v);
  if (!raw || raw.length > 500) return undefined;
  try {
    return new URL(raw).protocol === "https:" ? raw : undefined;
  } catch {
    return undefined;
  }
}

/** Trade the code for tokens server-side (the secret never reaches the browser), then verify the ID token. */
export async function completeLogin(cfg: Config, input: { code: string; verifier: string; nonce: string }): Promise<Claims> {
  const { doc, keys } = await discover(cfg.issuer);
  let idToken: unknown;
  try {
    const res = await fetch(doc.token_endpoint, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`).toString("base64")}`,
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: cfg.redirectUri, code_verifier: input.verifier }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
    if (!res.ok) throw new Error(`token endpoint answered ${res.status} ${text(body.error) ?? ""}`.trim());
    idToken = body.id_token;
  } catch (err) {
    throw new LoginError("upstream", err instanceof Error ? err.message : String(err));
  }
  if (typeof idToken !== "string") throw new LoginError("token", "no id_token in the token response");

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, keys, {
      algorithms: ["RS256"], // pin the algorithm: never let the token pick (blocks alg=none and HS256 confusion)
      issuer: cfg.issuer,
      audience: cfg.clientId,
      clockTolerance: 30,
      requiredClaims: ["sub", "iat", "exp"],
    }));
  } catch (err) {
    throw new LoginError("token", `ID token rejected: ${err instanceof Error ? err.message : err}`);
  }
  // The nonce ties this ID token to the browser that started the login (replay protection).
  if (payload.nonce !== input.nonce) throw new LoginError("token", "ID token nonce does not match");
  const sub = text(payload.sub);
  if (!sub) throw new LoginError("token", "ID token has no sub");
  const email = text(payload.email) ?? "";
  return { sub, name: text(payload.name) ?? text(payload.preferred_username) ?? (email || sub), email, picture: avatar(payload.picture), role: payload.role };
}
