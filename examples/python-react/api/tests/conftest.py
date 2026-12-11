import os
import shutil
import socket
import subprocess
import time
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import space_oidc
from app.main import app

MOCK = Path(__file__).resolve().parents[4] / "mock-space" / "server.mjs"
SECRET = "x" * 40


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def mock_issuer():
    if not shutil.which("node"):
        pytest.skip("node is needed for the mock provider")
    port = _free_port()
    proc = subprocess.Popen(["node", str(MOCK)], env={**os.environ, "PORT": str(port)}, stdout=subprocess.DEVNULL)
    issuer = f"http://127.0.0.1:{port}/auth/oidc"
    for _ in range(100):
        try:
            if httpx.get(f"{issuer}/.well-known/openid-configuration", timeout=1).status_code == 200:
                break
        except httpx.HTTPError:
            time.sleep(0.1)
    else:
        proc.kill()
        pytest.fail("mock provider did not start")
    yield issuer
    proc.terminate()
    proc.wait(timeout=5)


@pytest.fixture(autouse=True)
def env(monkeypatch, mock_issuer):
    for k, v in {"APP_BASE_URL": "http://testserver", "SPACE_OIDC_ISSUER": mock_issuer, "SPACE_CLIENT_ID": "demo-client",
                 "SPACE_CLIENT_SECRET": "demo-secret", "SESSION_SECRET": SECRET}.items():
        monkeypatch.setenv(k, v)
    space_oidc._discovery.clear()
    space_oidc._jwks.clear()


@pytest.fixture
def client():
    return TestClient(app, follow_redirects=False)


def authorize(client: TestClient, who: str, next: str = "/") -> tuple[str, str]:
    """Run login, then act as the browser at the mock provider. Returns (authorize_url, callback path+query)."""
    r = client.get("/api/auth/login", params={"next": next})
    assert r.status_code == 302
    url = r.headers["location"]
    back = httpx.get(url + f"&as={who}").headers["location"]
    return url, back.removeprefix("http://testserver")


@pytest.fixture
def sign_in(client):
    def go(who: str, next: str = "/"):
        _, cb = authorize(client, who, next)
        return client.get(cb)
    return go
