// Local stand-in for a Space (OIDC provider). Zero dependencies, Node 20+.
//   node mock-space/server.mjs            -> http://127.0.0.1:8011/auth/oidc
// Same rules as the real one: code flow, PKCE S256 required, client_secret_basic, RS256 ID token, `iss` on the redirect.
// NOT for production: anyone can pick a user. Any redirect_uri is accepted.
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.PORT ?? 8011);
const CLIENT_ID = process.env.MOCK_CLIENT_ID ?? "demo-client";
const CLIENT_SECRET = process.env.MOCK_CLIENT_SECRET ?? "demo-secret";
const ISS = `http://127.0.0.1:${PORT}/auth/oidc`;
const USERS = {
  alice: { sub: "11111111-1111-4111-8111-111111111111", name: "Alice Admin", email: "alice@example.com", role: "admin" },
  bob: { sub: "22222222-2222-4222-8222-222222222222", name: "Bob Member", email: "bob@example.com", role: "member" },
  carol: { sub: "33333333-3333-4333-8333-333333333333", name: "Carol Mystery", email: "carol@example.com", role: "superuser" }, // a role the app doesn't know
};
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), use: "sig", alg: "RS256", kid: "mock-1" };
const codes = new Map(); // code -> grant
const b64 = (b) => Buffer.from(b).toString("base64url");
const send = (res, status, body, type = "application/json") => {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, ISS);
  const p = url.pathname;
  if (p === "/auth/oidc/.well-known/openid-configuration")
    return send(res, 200, {
      issuer: ISS, authorization_endpoint: `${ISS}/authorize/`, token_endpoint: `${ISS}/token/`, userinfo_endpoint: `${ISS}/userinfo/`,
      jwks_uri: `${ISS}/.well-known/jwks.json`, code_challenge_methods_supported: ["S256"], id_token_signing_alg_values_supported: ["RS256"],
    });
  if (p === "/auth/oidc/.well-known/jwks.json") return send(res, 200, { keys: [jwk] });

  if (p === "/auth/oidc/authorize/") {
    const q = url.searchParams;
    if (q.get("client_id") !== CLIENT_ID || q.get("response_type") !== "code") return send(res, 400, { error: "invalid_request" });
    if (q.get("code_challenge_method") !== "S256" || !q.get("code_challenge"))
      return send(res, 400, { error: "invalid_request", error_description: "PKCE S256 required" });
    const as = q.get("as");
    if (!USERS[as]) {
      const links = Object.entries(USERS).map(([k, u]) => {
        const n = new URLSearchParams(q); n.set("as", k);
        return `<li><a href="?${n}">Sign in as ${u.name} (${u.role})</a></li>`;
      }).join("");
      return send(res, 200, `<!doctype html><meta charset=utf-8><body style="font:16px system-ui;max-width:30rem;margin:12vh auto"><h1>Mock Space</h1><ul>${links}</ul>`, "text/html");
    }
    const code = crypto.randomBytes(16).toString("hex");
    codes.set(code, { user: as, challenge: q.get("code_challenge"), nonce: q.get("nonce") ?? "", redirect: q.get("redirect_uri"), at: Date.now() });
    const back = new URL(q.get("redirect_uri"));
    back.search = new URLSearchParams({ code, state: q.get("state") ?? "", iss: ISS }).toString();
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }

  if (p === "/auth/oidc/token/" && req.method === "POST") {
    let raw = ""; for await (const c of req) raw += c;
    const form = new URLSearchParams(raw);
    const [id, secret] = Buffer.from((req.headers.authorization ?? "").replace(/^Basic /, ""), "base64").toString().split(":").map(decodeURIComponent);
    if (id !== CLIENT_ID || secret !== CLIENT_SECRET) return send(res, 401, { error: "invalid_client" });
    const g = codes.get(form.get("code")); codes.delete(form.get("code")); // one use
    const challenge = b64(crypto.createHash("sha256").update(form.get("code_verifier") ?? "").digest());
    if (!g || Date.now() - g.at > 60_000 || g.redirect !== form.get("redirect_uri") || g.challenge !== challenge)
      return send(res, 400, { error: "invalid_grant" });
    const u = USERS[g.user], now = Math.floor(Date.now() / 1000);
    const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "mock-1" }));
    const body = b64(JSON.stringify({ iss: ISS, aud: CLIENT_ID, iat: now, exp: now + 3600, nonce: g.nonce, sub: u.sub, name: u.name,
      preferred_username: g.user, email: u.email, email_verified: true, role: u.role }));
    const sig = b64(crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey));
    return send(res, 200, { token_type: "Bearer", expires_in: 3600, access_token: crypto.randomBytes(16).toString("hex"), id_token: `${head}.${body}.${sig}` });
  }
  send(res, 404, { error: "not_found" });
}).listen(PORT, "127.0.0.1", () => console.log(`mock Space on ${ISS} (client ${CLIENT_ID} / ${CLIENT_SECRET}; ?as=alice|bob|carol skips the picker)`));
