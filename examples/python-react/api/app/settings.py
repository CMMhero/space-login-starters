"""Environment, read on every call so tests (and a restart-free .env tweak) see current values. No default issuer."""
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    base_url: str
    issuer: str
    client_id: str
    client_secret: str
    session_secret: str

    @property
    def redirect_uri(self) -> str:
        return f"{self.base_url}/api/auth/callback"

    @property
    def secure(self) -> bool:
        return self.base_url.startswith("https://")  # Secure cookies only over https

    @property
    def configured(self) -> bool:
        # A short SESSION_SECRET counts as "not configured": a guessable key would make the cookies forgeable.
        return bool(self.base_url and self.issuer and self.client_id and self.client_secret and len(self.session_secret) >= 32)


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def get_settings() -> Settings:
    return Settings(
        base_url=_env("APP_BASE_URL").rstrip("/"),
        issuer=_env("SPACE_OIDC_ISSUER").rstrip("/"),
        client_id=_env("SPACE_CLIENT_ID"),
        client_secret=_env("SPACE_CLIENT_SECRET"),
        session_secret=_env("SESSION_SECRET"),
    )
