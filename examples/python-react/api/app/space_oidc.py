"""Sign in with Space: OIDC authorization code + PKCE, confidential client. Routes live under /api/auth."""
import base64
import hashlib
import hmac
import logging
import secrets
import time
import urllib.parse
from typing import Any

import httpx
import jwt
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from .session import SESSION_COOKIE, SESSION_TTL, current_user, role_for, safe_next, seal, session_cookie, unseal
from .settings import Settings, get_settings

log = logging.getLogger("space_login.auth")
router = APIRouter(prefix="/api/auth")

PENDING_COOKIE, PENDING_TTL = "oidc_pending", 600
SIGNED_OUT_COOKIE = "space_signed_out"  # browser-session marker: the person chose to sign out here
HTTP_TIMEOUT, CACHE_SECONDS = 10.0, 3600
_discovery: dict[str, tuple[float, dict]] = {}
_jwks: dict[str, tuple[float, dict[str, Any]]] = {}  # jwks_uri -> (fetched_at, {kid: jwk})


class LoginError(Exception):
    """Carries a login_error code from the contract."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _get_json(url: str) -> dict:
    try:
        r = httpx.get(url, timeout=HTTP_TIMEOUT, headers={"Accept": "application/json"})
        r.raise_for_status()
        data = r.json()
        return data if isinstance(data, dict) else {}
    except (httpx.HTTPError, ValueError) as e:
        log.warning("GET %s failed: %s", url, e)
        raise LoginError("upstream") from e


def discovery(s: Settings) -> dict:
    hit = _discovery.get(s.issuer)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    doc = _get_json(f"{s.issuer}/.well-known/openid-configuration")
    if str(doc.get("issuer", "")).rstrip("/") != s.issuer:  # the document must name the issuer we asked for
        raise LoginError("upstream")
    _discovery[s.issuer] = (time.time(), doc)
    return doc


def _jwk(jwks_uri: str, kid: str | None) -> Any:
    hit = _jwks.get(jwks_uri)
    # Refetch when the cache is stale or the kid is unknown (key rotation): at most one fetch per verification.
    if not hit or time.time() - hit[0] >= CACHE_SECONDS or kid not in hit[1]:
        keys = {k["kid"]: k for k in _get_json(jwks_uri).get("keys", []) if isinstance(k, dict) and "kid" in k}
        hit = _jwks[jwks_uri] = (time.time(), keys)
    jwk = hit[1].get(kid) if kid else None
    if not jwk:
        raise LoginError("token")
    return jwt.PyJWK(jwk).key


def pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def exchange_code(conf: dict, s: Settings, code: str, verifier: str) -> str:
    """Swap the code for tokens (client_secret_basic, form body, PKCE verifier). Returns the ID token."""
    try:
        r = httpx.post(
            conf["token_endpoint"],
            auth=(urllib.parse.quote_plus(s.client_id), urllib.parse.quote_plus(s.client_secret)),
            data={"grant_type": "authorization_code", "code": code, "redirect_uri": s.redirect_uri, "code_verifier": verifier},
            headers={"Accept": "application/json"},
            timeout=HTTP_TIMEOUT,
        )
        r.raise_for_status()
        id_token = r.json().get("id_token")
    except (httpx.HTTPError, ValueError, AttributeError) as e:
        log.warning("token exchange failed: %s", e)
        raise LoginError("upstream") from e
    if not isinstance(id_token, str):
        raise LoginError("upstream")
    return id_token


def verify_id_token(id_token: str, conf: dict, s: Settings, nonce: str) -> dict:
    try:
        header = jwt.get_unverified_header(id_token)
        if header.get("alg") != "RS256":  # pin the algorithm: no "none", no HS256 with the public key as secret
            raise LoginError("token")
        claims = jwt.decode(
            id_token,
            _jwk(conf["jwks_uri"], header.get("kid")),
            algorithms=["RS256"],
            audience=s.client_id,
            issuer=s.issuer,
            leeway=30,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except (jwt.PyJWTError, KeyError, ValueError) as e:
        log.warning("ID token rejected: %s", e)
        raise LoginError("token") from e
    # The nonce ties this token to the browser that started the login (replay / token injection).
    if not hmac.compare_digest(str(claims.get("nonce", "")), nonce):
        raise LoginError("token")
    return claims


def _cookie(res: Response, s: Settings, name: str, value: str, max_age: int | None, path: str = "/") -> None:
    res.set_cookie(name, value, max_age=max_age, httponly=True, samesite="lax", path=path, secure=s.secure)


def _fail(code: str) -> RedirectResponse:
    res = RedirectResponse(f"/?login_error={code}", 302)
    res.delete_cookie(PENDING_COOKIE, path="/api/auth")  # the pending cookie is single use, success or not
    return res


def _picture(claims: dict) -> str | None:
    p = claims.get("picture")
    return p if isinstance(p, str) and len(p) <= 500 and p.startswith(("https://", "http://")) else None


@router.get("/login")
def login(next: str = "/"):
    s = get_settings()
    if not s.configured:
        page = "<!doctype html><meta charset=utf-8><title>Not configured</title><h1>Sign in is not configured</h1><p>Set the variables listed in .env.example.</p>"
        return HTMLResponse(page, 503)
    try:
        conf = discovery(s)
    except LoginError:
        return HTMLResponse("<!doctype html><meta charset=utf-8><title>Unavailable</title><h1>Could not reach the sign-in provider</h1>", 502)
    state, nonce = secrets.token_urlsafe(24), secrets.token_urlsafe(24)  # state: CSRF on the callback; nonce: binds the ID token
    verifier, challenge = pkce()
    endpoint = conf["authorization_endpoint"]
    url = endpoint + ("&" if "?" in endpoint else "?") + urllib.parse.urlencode({
        "response_type": "code", "client_id": s.client_id, "redirect_uri": s.redirect_uri, "scope": "openid profile email",
        "state": state, "nonce": nonce, "code_challenge": challenge, "code_challenge_method": "S256"})
    res = RedirectResponse(url, 302)
    pending = seal("oidc", {"state": state, "nonce": nonce, "verifier": verifier, "next": safe_next(next)}, PENDING_TTL, s.session_secret)
    _cookie(res, s, PENDING_COOKIE, pending, PENDING_TTL, "/api/auth")
    return res


@router.get("/callback")
def callback(request: Request, code: str = "", state: str = "", error: str = "", iss: str = ""):
    s = get_settings()
    if not s.configured:
        return _fail("config")
    pending = unseal("oidc", request.cookies.get(PENDING_COOKIE), s.session_secret)
    try:
        if not pending:
            raise LoginError("expired")
        if error:
            raise LoginError("denied")
        if not state or not hmac.compare_digest(state, str(pending.get("state"))):
            raise LoginError("state")
        if iss and iss.rstrip("/") != s.issuer:  # RFC 9207 mix-up defence
            raise LoginError("state")
        if not code:
            raise LoginError("upstream")
        conf = discovery(s)
        claims = verify_id_token(exchange_code(conf, s, code, str(pending["verifier"])), conf, s, str(pending["nonce"]))
    except LoginError as e:
        log.info("login failed: %s", e.code)
        return _fail(e.code)
    user = {
        "sub": claims["sub"],
        "name": claims.get("name") or claims.get("preferred_username") or claims.get("email") or "",
        "email": claims.get("email"),
        "picture": _picture(claims),
        "role": role_for(claims.get("role")),
    }
    res = RedirectResponse(safe_next(pending.get("next")), 302)  # re-checked even though it was checked at login
    _cookie(res, s, SESSION_COOKIE, session_cookie(user), SESSION_TTL)
    res.delete_cookie(PENDING_COOKIE, path="/api/auth")
    res.delete_cookie(SIGNED_OUT_COOKIE, path="/")
    return res


@router.get("/me")
def me(request: Request):
    s = get_settings()
    if not s.configured:
        return JSONResponse({"error": "not_configured"}, 503)
    u = current_user(request)
    if not u:
        return JSONResponse({"error": "unauthorized", "signed_out": request.cookies.get(SIGNED_OUT_COOKIE) == "1"}, 401)
    user = {"id": u["sub"], "name": u.get("name") or "", "email": u.get("email")}
    if u.get("picture"):
        user["picture"] = u["picture"]
    return {"user": user, "role": u["role"]}


@router.post("/logout")
def logout():
    """Ends this app's session only; the provider session stays so other apps keep working."""
    s = get_settings()
    res = JSONResponse({"ok": True})
    res.delete_cookie(SESSION_COOKIE, path="/")
    _cookie(res, s, SIGNED_OUT_COOKIE, "1", None)  # no max_age: dies with the browser session
    return res
