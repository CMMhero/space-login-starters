/**
 * Cookie check for proxy.ts, in Web Crypto only (no node:crypto, so it also runs on the edge runtime).
 *
 * The split: the proxy is a cheap first gate. It checks that the session cookie is present, correctly signed and not
 * expired, which is enough to decide "send this page request to login or not". It cannot ask the provider anything,
 * and it must not decide what a person may do. Real authorization (role checks, per-resource rules) stays in route
 * handlers (`requireRole`) and server components (`getSession`).
 */
const enc = new TextEncoder();

function fromHex(hex: string): Uint8Array<ArrayBuffer> | undefined {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) return undefined;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function fromBase64Url(b64: string): string | undefined {
  try {
    const bin = atob(b64.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

/** True when the cookie is a validly signed, unexpired session. Same format as lib/session.ts. */
export async function hasValidSession(secret: string, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [body, sig] = parts as [string, string];
  const sigBytes = fromHex(sig);
  if (!sigBytes) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  // subtle.verify compares in constant time.
  if (!(await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(`session.${body}`)))) return false;
  const json = fromBase64Url(body);
  if (!json) return false;
  try {
    const data = JSON.parse(json) as { exp?: unknown };
    return typeof data.exp === "number" && data.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}
