"""App entry: health, two example protected routes, the auth router, and the built React app (if present)."""
import os
import time
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse

from .session import current_user
from .space_oidc import router as auth_router

DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
STARTED = time.time()

app = FastAPI(title="Space login example", docs_url=None, redoc_url=None)
app.include_router(auth_router)


class ApiError(Exception):
    def __init__(self, status: int, error: str):
        self.status, self.error = status, error


@app.exception_handler(ApiError)
def _api_error(_: Request, e: ApiError) -> JSONResponse:
    return JSONResponse({"error": e.error}, e.status)


def require_user(request: Request) -> dict:
    u = current_user(request)
    if not u:
        raise ApiError(401, "unauthorized")
    return u


def require_admin(u: dict = Depends(require_user)) -> dict:
    if u["role"] != "admin":
        raise ApiError(403, "forbidden")
    return u


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


@app.get("/api/hello")
def hello(u: dict = Depends(require_user)) -> dict:
    return {"message": f"Hello, {u.get('name') or 'there'}", "role": u["role"]}


@app.get("/api/admin/stats")
def admin_stats(_: dict = Depends(require_admin)) -> dict:
    return {"uptime_seconds": int(time.time() - STARTED), "pid": os.getpid()}


if DIST.is_dir():
    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"error": "not_found"}, 404)
        f = (DIST / path).resolve()
        if path and f.is_file() and DIST in f.parents:  # no escaping the dist folder
            return FileResponse(f)
        return FileResponse(DIST / "index.html")  # SPA fallback: client-side routes


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8020")))
