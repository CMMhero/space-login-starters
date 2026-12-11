"""Stateless signed cookies, roles and the `next` check."""
import base64
import hashlib
import hmac
import json
import time
import urllib.parse
from typing import Any

from fastapi import Request

from .settings import get_settings

SESSION_COOKIE = "app_session"
SESSION_TTL = 3600
# Provider role key -> app role. Anything not listed becomes the lowest role, never a higher one.
ROLES = {"admin": "admin", "member": "member"}
DEFAULT_ROLE = "member"


def role_for(space_role: object) -> str:
    return ROLES.get(space_role, DEFAULT_ROLE) if isinstance(space_role, str) else DEFAULT_ROLE


def _sign(secret: str, kind: str, body: str) -> str:
    # The kind is part of the MAC input, so a pending-login cookie can never be replayed as a session.
    return hmac.new(secret.encode(), f"{kind}.{body}".encode(), hashlib.sha256).hexdigest()


def seal(kind: str, data: dict[str, Any], ttl: int, secret: str) -> str:
    payload = {**data, "exp": int(time.time()) + ttl}
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
    return f"{body}.{_sign(secret, kind, body)}"


def unseal(kind: str, cookie: str | None, secret: str) -> dict[str, Any] | None:
    try:
        body, sig = (cookie or "").split(".")
        if not hmac.compare_digest(sig, _sign(secret, kind, body)):  # constant-time compare
            return None
        data = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return data if isinstance(data, dict) and int(data["exp"]) > time.time() else None
    except (ValueError, KeyError, TypeError):
        return None


def session_cookie(user: dict[str, Any]) -> str:
    return seal("session", user, SESSION_TTL, get_settings().session_secret)


def current_user(request: Request) -> dict[str, Any] | None:
    s = get_settings()
    if not s.configured:
        return None
    data = unseal("session", request.cookies.get(SESSION_COOKIE), s.session_secret)
    # Key on `sub`, never on email.
    return data if data and data.get("sub") and data.get("role") in ("admin", "member") else None


def safe_next(path: str | None) -> str:
    """Where to land after sign-in: only a path inside this app, never another site (open-redirect guard)."""
    p = path or ""
    if not p.startswith("/") or p.startswith("//") or "\\" in p or any(ord(c) < 32 or ord(c) == 127 for c in p):
        return "/"
    u = urllib.parse.urlsplit(p)
    return p if not u.scheme and not u.netloc else "/"
