"""Dashboard / Desktop plugin API proxy for mercury-notes.

Mounted by Hermes at /api/plugins/mercury-notes/*.
Proxies the 9 Mercury Notes HTTP endpoints cleanly so the Desktop renderer
never handles Mercury credentials or fights cross-origin cookie/CSRF rules.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response


def _load_mercury_client():
    """Load mercury_client.py from plugin root (core imports plugin_api.py standalone)."""
    mod_name = "mercury_notes_plugin_client"
    if mod_name in sys.modules:
        return sys.modules[mod_name]
    path = Path(__file__).resolve().parent.parent / "mercury_client.py"
    spec = importlib.util.spec_from_file_location(mod_name, path)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load mercury_client.py from {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = module
    try:
        spec.loader.exec_module(module)
    except Exception:
        sys.modules.pop(mod_name, None)
        raise
    return module


_client_mod = _load_mercury_client()
MercuryNotesError = _client_mod.MercuryNotesError
get_backend = _client_mod.get_backend
get_settings = _client_mod.get_settings
update_settings = _client_mod.update_settings
test_external_connection = _client_mod.test_external_connection

router = APIRouter()


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except MercuryNotesError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get("/status")
def notes_status() -> dict[str, Any]:
    return get_backend().status()


@router.get("/settings")
def notes_get_settings() -> dict[str, Any]:
    return get_settings()


@router.post("/settings")
async def notes_update_settings(request: Request) -> dict[str, Any]:
    body = await request.json()
    return _run(update_settings, body)


@router.post("/settings/test")
async def notes_test_settings(request: Request) -> dict[str, Any]:
    body = await request.json()
    return _run(test_external_connection, body)


@router.get("/tree")
def notes_tree() -> dict[str, Any]:
    return _run(get_backend().tree)


@router.post("/operations")
async def notes_operations(request: Request) -> dict[str, Any]:
    body = await request.json()
    return _run(get_backend().mutate, body)


@router.get("/pages/{page_id}")
def notes_read_page(page_id: str) -> dict[str, Any]:
    return _run(get_backend().read_page, page_id)


@router.get("/pages/{page_id}/sync")
def notes_sync_pull(page_id: str, vector: str = Query("AA==")) -> dict[str, Any]:
    return _run(get_backend().sync_pull, page_id, vector)


@router.post("/pages/{page_id}/sync")
async def notes_sync_push(page_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    return _run(get_backend().sync_push, page_id, body)


@router.get("/assets/{asset_id}")
def notes_get_asset(asset_id: str) -> Response:
    raw, mime, disp = _run(get_backend().get_asset, asset_id)
    headers = {"X-Content-Type-Options": "nosniff"}
    if disp:
        headers["Content-Disposition"] = disp
    return Response(content=raw, media_type=mime, headers=headers)


@router.post("/pages/{page_id}/assets")
async def notes_upload_asset(page_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    result = _run(get_backend().upload_asset, page_id, body)
    # Rewrite asset src so the Desktop renderer fetches through this local proxy.
    src = result.get("src")
    if isinstance(src, str) and src.startswith("/api/notes/assets/"):
        asset_id = src.removeprefix("/api/notes/assets/")
        result = {**result, "src": f"/api/plugins/mercury-notes/assets/{asset_id}"}
    return result


@router.get("/pages/{page_id}/share")
def notes_share_status(page_id: str) -> dict[str, Any]:
    return _run(get_backend().share_status, page_id)


@router.post("/pages/{page_id}/share")
async def notes_share_change(page_id: str, request: Request) -> dict[str, Any]:
    body = await request.json()
    return _run(get_backend().share_change, page_id, body)
