import urllib.parse as up

import pytest

from app import session, space_oidc
from app.session import safe_next, seal, unseal
from .conftest import SECRET, authorize


def test_login_redirect_has_pkce_state_nonce(client):
    r = client.get("/api/auth/login?next=/dash")
    assert r.status_code == 302
    q = dict(up.parse_qsl(up.urlsplit(r.headers["location"]).query))
    assert q["response_type"] == "code" and q["scope"] == "openid profile email"
    assert q["code_challenge_method"] == "S256" and len(q["code_challenge"]) >= 43
    assert q["state"] and q["nonce"] and q["redirect_uri"] == "http://testserver/api/auth/callback"
    cookie = r.headers["set-cookie"].lower()
    assert "oidc_pending=" in cookie and "httponly" in cookie and "path=/api/auth" in cookie and "max-age=600" in cookie
    pending = unseal("oidc", client.cookies.get("oidc_pending"), SECRET)
    assert pending["state"] == q["state"] and pending["nonce"] == q["nonce"] and pending["next"] == "/dash"


def test_callback_success_and_me(client, sign_in):
    r = sign_in("alice", "/dash")
    assert r.status_code == 302 and r.headers["location"] == "/dash"
    assert "app_session" in client.cookies and "oidc_pending" not in client.cookies
    body = client.get("/api/auth/me").json()
    assert body["role"] == "admin"
    assert body["user"] == {"id": "11111111-1111-4111-8111-111111111111", "name": "Alice Admin", "email": "alice@example.com"}


def test_roles_and_protected_routes(client, sign_in):
    assert client.get("/api/hello").status_code == 401
    assert client.get("/api/hello").json() == {"error": "unauthorized"}
    sign_in("alice")
    assert client.get("/api/hello").status_code == 200
    assert client.get("/api/admin/stats").status_code == 200
    client.cookies.clear()
    sign_in("bob")
    assert client.get("/api/hello").status_code == 200
    r = client.get("/api/admin/stats")
    assert r.status_code == 403 and r.json() == {"error": "forbidden"}


def test_unknown_role_is_member(client, sign_in):
    sign_in("carol")
    assert client.get("/api/auth/me").json()["role"] == "member"
    assert client.get("/api/admin/stats").status_code == 403


def test_replayed_callback_is_expired(client):
    _, cb = authorize(client, "alice")
    assert client.get(cb).headers["location"] == "/"
    r = client.get(cb)  # the pending cookie was deleted by the first response
    assert r.headers["location"] == "/?login_error=expired"


def test_tampered_state(client):
    _, cb = authorize(client, "alice")
    parts = up.urlsplit(cb)
    q = dict(up.parse_qsl(parts.query))
    q["state"] += "x"
    r = client.get(f"{parts.path}?{up.urlencode(q)}")
    assert r.headers["location"] == "/?login_error=state"
    assert "app_session" not in client.cookies


def test_wrong_iss_is_state_error(client):
    _, cb = authorize(client, "alice")
    parts = up.urlsplit(cb)
    q = dict(up.parse_qsl(parts.query))
    q["iss"] = "https://evil.example.com"
    r = client.get(f"{parts.path}?{up.urlencode(q)}")
    assert r.headers["location"] == "/?login_error=state"


def test_provider_error_is_denied(client):
    client.get("/api/auth/login")
    state = unseal("oidc", client.cookies.get("oidc_pending"), SECRET)["state"]
    r = client.get("/api/auth/callback", params={"error": "access_denied", "state": state})
    assert r.headers["location"] == "/?login_error=denied"


def test_bad_signature_is_token_error(client, monkeypatch):
    real = space_oidc.exchange_code

    def tampered(*a, **kw):
        head, body, sig = real(*a, **kw).split(".")
        return f"{head}.{body}.{'A' if sig[0] != 'A' else 'B'}{sig[1:]}"
    monkeypatch.setattr(space_oidc, "exchange_code", tampered)
    _, cb = authorize(client, "alice")
    assert client.get(cb).headers["location"] == "/?login_error=token"
    assert "app_session" not in client.cookies


def test_wrong_nonce_is_token_error(client):
    _, cb = authorize(client, "alice")
    pending = unseal("oidc", client.cookies.get("oidc_pending"), SECRET)
    pending.pop("exp")
    pending["nonce"] = "not-the-nonce"
    client.cookies.set("oidc_pending", seal("oidc", pending, 600, SECRET), path="/api/auth")
    assert client.get(cb).headers["location"] == "/?login_error=token"


def test_wrong_verifier_is_upstream_error(client):
    _, cb = authorize(client, "alice")
    pending = unseal("oidc", client.cookies.get("oidc_pending"), SECRET)
    pending.pop("exp")
    pending["verifier"] = "wrong"
    client.cookies.set("oidc_pending", seal("oidc", pending, 600, SECRET), path="/api/auth")
    assert client.get(cb).headers["location"] == "/?login_error=upstream"


def test_pending_cookie_cannot_be_a_session(client):
    token = seal("oidc", {"sub": "x", "role": "admin"}, 600, SECRET)
    client.cookies.set("app_session", token)
    assert client.get("/api/hello").status_code == 401


def test_logout(client, sign_in):
    sign_in("alice")
    r = client.post("/api/auth/logout")
    assert r.json() == {"ok": True}
    assert "space_signed_out=1" in r.headers.get_list("set-cookie")[-1]
    assert "app_session" not in client.cookies
    r = client.get("/api/auth/me")
    assert r.status_code == 401 and r.json() == {"error": "unauthorized", "signed_out": True}
    sign_in("alice")  # a new sign-in clears the marker
    assert "space_signed_out" not in client.cookies


def test_me_signed_out_false_by_default(client):
    assert client.get("/api/auth/me").json() == {"error": "unauthorized", "signed_out": False}


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True}


@pytest.mark.parametrize("missing", ["SPACE_OIDC_ISSUER", "SPACE_CLIENT_ID", "SPACE_CLIENT_SECRET", "APP_BASE_URL", "SESSION_SECRET"])
def test_unconfigured(client, monkeypatch, missing):
    monkeypatch.delenv(missing)
    r = client.get("/api/auth/login")
    assert r.status_code == 503 and r.headers["content-type"].startswith("text/html")
    r = client.get("/api/auth/me")
    assert r.status_code == 503 and r.json() == {"error": "not_configured"}


def test_short_session_secret_is_unconfigured(client, monkeypatch):
    monkeypatch.setenv("SESSION_SECRET", "short")
    assert client.get("/api/auth/me").status_code == 503


@pytest.mark.parametrize("bad", ["//evil.com", "https://evil.com", "/\\evil", "/\\\\evil.com", "/a\nb", "/a\x00b", "/a\x7fb", "evil", "", None, "http:evil", "/x\\y"])
def test_safe_next_rejects(bad):
    assert safe_next(bad) == "/"


@pytest.mark.parametrize("ok", ["/", "/dash", "/a/b?x=1#y", "/run/ab12"])
def test_safe_next_accepts(ok):
    assert safe_next(ok) == ok


def test_unknown_role_mapping():
    assert session.role_for("superuser") == "member" and session.role_for(None) == "member" and session.role_for("admin") == "admin"
