"""Mercury Notes backend abstraction and RemoteMercuryBackend HTTP client.

Uses only Python stdlib (urllib + http.cookiejar) so the plugin requires zero
extra Python packages. Keeps session cookie + CSRF token strictly in memory
on the local Hermes backend — never exposed to the Desktop renderer or LLM.
"""

from __future__ import annotations

import base64
import http.cookiejar
import importlib.util
import json
import os
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol


def _base_hermes_home() -> Path:
    """Resolve the base Hermes home directory (resolving profiles/<name> up to base)."""
    hermes_home = os.environ.get("HERMES_HOME")
    if not hermes_home:
        local_app = os.environ.get("LOCALAPPDATA")
        if local_app:
            hermes_home = str(Path(local_app) / "hermes")
        else:
            hermes_home = str(Path.home() / ".hermes")
    p = Path(hermes_home)
    if p.parent.name == "profiles":
        return p.parent.parent
    return p


def get_data_dir() -> Path:
    """Shared local data directory for settings.json, notes.db, and attachments."""
    override = os.environ.get("MERCURY_NOTES_DATA_DIR", "").strip()
    if override:
        return Path(override)
    return _base_hermes_home() / "data" / "mercury-notes"


def _settings_path() -> Path:
    return get_data_dir() / "settings.json"


def _read_settings_file() -> dict[str, Any]:
    path = _settings_path()
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _write_settings_file(data: dict[str, Any]) -> None:
    path = _settings_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


class MercuryNotesError(Exception):
    """Structured upstream error from the Mercury server."""

    def __init__(self, message: str, status: int = 502, payload: Any = None):
        super().__init__(message)
        self.status = status
        self.payload = payload


@dataclass(frozen=True)
class MercuryConfig:
    base_url: str
    username: str = ""
    password: str = ""
    api_key: str = ""
    auth_type: str = "auto"  # auto | session | bearer | basic | none
    timeout_s: float = 20.0

    @property
    def effective_auth_type(self) -> str:
        at = (self.auth_type or "auto").strip().lower()
        if at in ("session", "bearer", "basic", "none"):
            return at
        if self.api_key:
            return "bearer"
        return "session"

    @property
    def configured(self) -> bool:
        if not self.base_url:
            return False
        at = self.effective_auth_type
        if at == "none":
            return True
        if at == "bearer":
            return bool(self.api_key)
        return bool(self.username and self.password)


def _read_dotenv_fallback() -> dict[str, str]:
    """Read key=value pairs from $HERMES_HOME/.env (falling back to default profile .env)."""
    hermes_home = os.environ.get("HERMES_HOME")
    if not hermes_home:
        local_app = os.environ.get("LOCALAPPDATA")
        if local_app:
            hermes_home = str(Path(local_app) / "hermes")
        else:
            hermes_home = str(Path.home() / ".hermes")
    home_path = Path(hermes_home)
    candidates: list[Path] = []
    # If running under .../profiles/<name>, inherit base default .env first.
    if home_path.parent.name == "profiles":
        candidates.append(home_path.parent.parent / ".env")
    candidates.append(home_path / ".env")

    values: dict[str, str] = {}
    for env_path in candidates:
        if not env_path.is_file():
            continue
        try:
            for raw in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip()
                if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                    val = val[1:-1]
                values[key] = val
        except OSError:
            pass
    return values


def load_config() -> MercuryConfig:
    """Resolve Mercury connection config from settings.json / environment / $HERMES_HOME/.env."""
    dotenv = _read_dotenv_fallback()
    saved = _read_settings_file()

    def get(env_name: str, saved_key: str, default: str = "") -> str:
        val = str(saved.get(saved_key) or "").strip()
        if val:
            return val
        return (os.environ.get(env_name) or dotenv.get(env_name) or default).strip()

    base_url = get("MERCURY_NOTES_URL", "remoteUrl").rstrip("/")
    username = get("MERCURY_NOTES_USERNAME", "remoteUsername")
    password = get("MERCURY_NOTES_PASSWORD", "remotePassword")
    api_key = get("MERCURY_NOTES_API_KEY", "remoteApiKey")
    auth_type = get("MERCURY_NOTES_AUTH_TYPE", "remoteAuthType", "auto").lower()
    if auth_type not in ("auto", "session", "bearer", "basic", "none"):
        auth_type = "auto"
    timeout_raw = (os.environ.get("MERCURY_NOTES_TIMEOUT") or dotenv.get("MERCURY_NOTES_TIMEOUT") or "20").strip()
    try:
        timeout_s = max(3.0, min(120.0, float(timeout_raw)))
    except ValueError:
        timeout_s = 20.0
    return MercuryConfig(
        base_url=base_url,
        username=username,
        password=password,
        api_key=api_key,
        auth_type=auth_type,
        timeout_s=timeout_s,
    )


class NotesBackend(Protocol):
    """Storage backend interface (RemoteMercuryBackend today; LocalSqliteBackend drop-in later)."""

    def status(self) -> dict[str, Any]: ...
    def tree(self) -> dict[str, Any]: ...
    def mutate(self, payload: dict[str, Any]) -> dict[str, Any]: ...
    def read_page(self, page_id: str) -> dict[str, Any]: ...
    def sync_pull(self, page_id: str, vector: str) -> dict[str, Any]: ...
    def sync_push(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...
    def get_asset(self, asset_id: str) -> tuple[bytes, str, str]: ...
    def upload_asset(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...
    def share_status(self, page_id: str) -> dict[str, Any]: ...
    def share_change(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]: ...


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Never silently follow redirects on authenticated requests."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class RemoteMercuryBackend:
    """Authenticated HTTP client for Mercury's /api/notes/* routes."""

    MAX_RESPONSE_BYTES = 24 * 1024 * 1024  # 24 MiB ceiling (covers 16 MiB base64 attachments)

    def __init__(self, config: MercuryConfig | None = None):
        self._explicit_config = config
        self._lock = threading.RLock()
        self._cookies = http.cookiejar.CookieJar()
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self._cookies),
            _NoRedirectHandler(),
        )
        self._csrf_token: str = ""
        self._active_base_url: str = ""

    def _config(self) -> MercuryConfig:
        cfg = self._explicit_config or load_config()
        if not cfg.configured:
            raise MercuryNotesError(
                "External connection is not configured yet. Open ⚙ Storage Settings to configure an endpoint or switch to Local SQLite.",
                status=503,
            )
        if not cfg.base_url.startswith(("https://", "http://")):
            raise MercuryNotesError("Endpoint URL must start with https:// or http://", status=400)
        return cfg

    @staticmethod
    def _build_url(base_url: str, path: str) -> str:
        # Allow endpoints rooted at either https://host or https://host/custom/api/notes
        if base_url.endswith("/api/notes") and path.startswith("/api/notes/"):
            return f"{base_url}{path[len('/api/notes'):]}"
        return f"{base_url}{path}"

    def _reset_session(self) -> None:
        self._cookies.clear()
        self._csrf_token = ""

    @staticmethod
    def _origin(base_url: str) -> str:
        parsed = urllib.parse.urlsplit(base_url)
        return f"{parsed.scheme}://{parsed.netloc}"

    def _login(self, cfg: MercuryConfig) -> None:
        self._reset_session()
        body = json.dumps({"username": cfg.username, "password": cfg.password}).encode("utf-8")
        req = urllib.request.Request(
            f"{cfg.base_url}/api/auth/login",
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Origin": self._origin(cfg.base_url),
            },
        )
        try:
            with self._opener.open(req, timeout=cfg.timeout_s) as resp:
                raw = resp.read(65536)
                data = json.loads(raw.decode("utf-8")) if raw else {}
                token = str(data.get("csrfToken") or "")
                if not token:
                    raise MercuryNotesError("Mercury login succeeded without csrfToken.", status=502)
                self._csrf_token = token
                self._active_base_url = cfg.base_url
        except urllib.error.HTTPError as exc:
            detail = self._parse_error_body(exc)
            raise MercuryNotesError(
                f"Mercury login failed ({exc.code}): {detail}",
                status=401 if exc.code in (401, 403) else exc.code,
            ) from exc
        except urllib.error.URLError as exc:
            raise MercuryNotesError(
                f"Cannot reach Mercury server at {cfg.base_url}: {exc.reason}",
                status=502,
            ) from exc

    @staticmethod
    def _parse_error_body(exc: urllib.error.HTTPError) -> str:
        try:
            raw = exc.read(16384)
            text = raw.decode("utf-8", errors="replace").strip()
            if text.startswith("{"):
                parsed = json.loads(text)
                return str(parsed.get("error") or parsed.get("message") or text)
            return text or exc.reason
        except Exception:
            return str(exc.reason)

    def _request_raw(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        *,
        accept: str = "application/json",
    ) -> tuple[bytes, dict[str, str]]:
        with self._lock:
            cfg = self._config()
            auth_mode = cfg.effective_auth_type
            if auth_mode == "session" and (self._active_base_url != cfg.base_url or not self._csrf_token):
                self._login(cfg)

            last_exc: MercuryNotesError | None = None
            attempts = 2 if auth_mode == "session" else 1
            for attempt in range(attempts):
                headers = {"Accept": accept}
                if auth_mode == "bearer":
                    headers["Authorization"] = f"Bearer {cfg.api_key}"
                elif auth_mode == "basic":
                    token = base64.b64encode(f"{cfg.username}:{cfg.password}".encode("utf-8")).decode("ascii")
                    headers["Authorization"] = f"Basic {token}"

                data: bytes | None = None
                if method.upper() != "GET":
                    if auth_mode == "session":
                        headers["X-CSRF-Token"] = self._csrf_token
                    headers["Content-Type"] = "application/json"
                    headers["Origin"] = self._origin(cfg.base_url)
                    data = json.dumps(payload if payload is not None else {}).encode("utf-8")
                elif auth_mode == "session" and self._csrf_token:
                    headers["X-CSRF-Token"] = self._csrf_token

                req = urllib.request.Request(
                    self._build_url(cfg.base_url, path),
                    data=data,
                    method=method.upper(),
                    headers=headers,
                )
                try:
                    with self._opener.open(req, timeout=cfg.timeout_s) as resp:
                        raw = resp.read(self.MAX_RESPONSE_BYTES + 1)
                        if len(raw) > self.MAX_RESPONSE_BYTES:
                            raise MercuryNotesError("Server response exceeded size limit.", status=413)
                        resp_headers = {k.lower(): v for k, v in resp.headers.items()}
                        return raw, resp_headers
                except urllib.error.HTTPError as exc:
                    detail = self._parse_error_body(exc)
                    if auth_mode == "session" and exc.code in (401, 403) and attempt == 0 and (
                        exc.code == 401 or "forbidden" in detail.lower() or "session" in detail.lower()
                    ):
                        self._login(cfg)
                        last_exc = MercuryNotesError(detail, status=exc.code)
                        continue
                    raise MercuryNotesError(detail, status=exc.code) from exc
                except urllib.error.URLError as exc:
                    raise MercuryNotesError(
                        f"Cannot reach server at {cfg.base_url}: {exc.reason}",
                        status=502,
                    ) from exc
            raise last_exc or MercuryNotesError("Request failed after re-authentication.", status=502)

    def _request_json(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        raw, _ = self._request_raw(method, path, payload)
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    # --- NotesBackend implementation ---

    def status(self) -> dict[str, Any]:
        cfg = self._explicit_config or load_config()
        if not cfg.configured:
            return {
                "backend": "remote_mercury",
                "configured": False,
                "connected": False,
                "baseUrl": cfg.base_url,
                "username": cfg.username,
                "error": "Set MERCURY_NOTES_URL, MERCURY_NOTES_USERNAME, and MERCURY_NOTES_PASSWORD in $HERMES_HOME/.env.",
            }
        try:
            tree = self.tree()
            items = tree.get("items") or []
            return {
                "backend": "remote_mercury",
                "configured": True,
                "connected": True,
                "baseUrl": cfg.base_url,
                "username": cfg.username,
                "itemCount": len(items),
            }
        except MercuryNotesError as exc:
            return {
                "backend": "remote_mercury",
                "configured": True,
                "connected": False,
                "baseUrl": cfg.base_url,
                "username": cfg.username,
                "error": str(exc),
                "status": exc.status,
            }

    def tree(self) -> dict[str, Any]:
        return self._request_json("GET", "/api/notes/tree")

    def mutate(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request_json("POST", "/api/notes/operations", payload)

    def read_page(self, page_id: str) -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        return self._request_json("GET", f"/api/notes/pages/{safe_id}")

    def sync_pull(self, page_id: str, vector: str = "AA==") -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        qs = urllib.parse.urlencode({"vector": vector})
        return self._request_json("GET", f"/api/notes/pages/{safe_id}/sync?{qs}")

    def sync_push(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        return self._request_json("POST", f"/api/notes/pages/{safe_id}/sync", payload)

    def get_asset(self, asset_id: str) -> tuple[bytes, str, str]:
        safe_id = urllib.parse.quote(asset_id, safe="")
        raw, headers = self._request_raw("GET", f"/api/notes/assets/{safe_id}", accept="*/*")
        mime = headers.get("content-type", "application/octet-stream").split(";")[0].strip()
        disp = headers.get("content-disposition", "")
        return raw, mime, disp

    def upload_asset(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        return self._request_json("POST", f"/api/notes/pages/{safe_id}/assets", payload)

    def share_status(self, page_id: str) -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        return self._request_json("GET", f"/api/notes/pages/{safe_id}/share")

    def share_change(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        safe_id = urllib.parse.quote(page_id, safe="")
        return self._request_json("POST", f"/api/notes/pages/{safe_id}/share", payload)


def _load_local_sqlite_cls():
    mod_name = "mercury_notes_plugin_local_sqlite"
    if mod_name in sys.modules:
        return sys.modules[mod_name].LocalSqliteBackend
    path = Path(__file__).resolve().parent / "local_sqlite.py"
    spec = importlib.util.spec_from_file_location(mod_name, path)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load local_sqlite.py from {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = module
    spec.loader.exec_module(module)
    return module.LocalSqliteBackend


_REMOTE_BACKEND: RemoteMercuryBackend | None = None
_LOCAL_BACKEND: Any = None
_DEFAULT_LOCK = threading.Lock()


def _resolve_storage_mode() -> tuple[str, str]:
    """Return (configured_mode, active_backend_name)."""
    saved = _read_settings_file()
    mode = str(saved.get("storageMode") or "auto").strip().lower()
    if mode not in ("auto", "local", "remote"):
        mode = "auto"
    if mode == "local":
        return mode, "local_sqlite"
    if mode == "remote":
        return mode, "remote_mercury"
    cfg = load_config()
    return mode, "remote_mercury" if cfg.configured else "local_sqlite"


def get_backend() -> NotesBackend:
    global _REMOTE_BACKEND, _LOCAL_BACKEND
    with _DEFAULT_LOCK:
        _, active = _resolve_storage_mode()
        if active == "local_sqlite":
            if _LOCAL_BACKEND is None:
                cls = _load_local_sqlite_cls()
                _LOCAL_BACKEND = cls(get_data_dir(), MercuryNotesError)
            return _LOCAL_BACKEND
        if _REMOTE_BACKEND is None:
            _REMOTE_BACKEND = RemoteMercuryBackend()
        return _REMOTE_BACKEND


def reset_backends() -> None:
    global _REMOTE_BACKEND, _LOCAL_BACKEND
    with _DEFAULT_LOCK:
        _REMOTE_BACKEND = None
        _LOCAL_BACKEND = None


def get_settings() -> dict[str, Any]:
    saved = _read_settings_file()
    dotenv = _read_dotenv_fallback()
    mode, active = _resolve_storage_mode()
    cfg = load_config()
    env_configured = bool(os.environ.get("MERCURY_NOTES_URL") or dotenv.get("MERCURY_NOTES_URL"))
    return {
        "storageMode": mode,
        "activeBackend": active,
        "localDataDir": str(get_data_dir()),
        "remoteUrl": str(saved.get("remoteUrl") or cfg.base_url or ""),
        "remoteAuthType": str(saved.get("remoteAuthType") or cfg.auth_type or "auto"),
        "remoteUsername": str(saved.get("remoteUsername") or cfg.username or ""),
        "hasRemotePassword": bool(saved.get("remotePassword") or cfg.password),
        "hasRemoteApiKey": bool(saved.get("remoteApiKey") or cfg.api_key),
        "envConfigured": env_configured,
    }


def test_external_connection(payload: dict[str, Any]) -> dict[str, Any]:
    """Probe an external endpoint without overwriting saved settings."""
    current = load_config()
    url = str(payload.get("remoteUrl") or current.base_url or "").strip().rstrip("/")
    auth_type = str(payload.get("remoteAuthType") or current.auth_type or "auto").strip().lower()
    username = str(payload.get("remoteUsername") if "remoteUsername" in payload else current.username).strip()
    password = str(payload.get("remotePassword") or "") or current.password
    api_key = str(payload.get("remoteApiKey") or "") or current.api_key
    probe_cfg = MercuryConfig(
        base_url=url,
        username=username,
        password=password,
        api_key=api_key,
        auth_type=auth_type if auth_type in ("auto", "session", "bearer", "basic", "none") else "auto",
        timeout_s=10.0,
    )
    probe = RemoteMercuryBackend(config=probe_cfg)
    st = probe.status()
    if not st.get("connected"):
        raise MercuryNotesError(str(st.get("error") or "Connection test failed."), status=int(st.get("status") or 400))
    return st


def update_settings(payload: dict[str, Any]) -> dict[str, Any]:
    saved = _read_settings_file()
    mode = str(payload.get("storageMode") or saved.get("storageMode") or "auto").strip().lower()
    if mode not in ("auto", "local", "remote"):
        raise MercuryNotesError(f"Invalid storageMode: {mode}", status=400)
    saved["storageMode"] = mode
    if "remoteUrl" in payload:
        saved["remoteUrl"] = str(payload["remoteUrl"] or "").strip().rstrip("/")
    if "remoteAuthType" in payload:
        at = str(payload["remoteAuthType"] or "auto").strip().lower()
        if at in ("auto", "session", "bearer", "basic", "none"):
            saved["remoteAuthType"] = at
    if "remoteUsername" in payload:
        saved["remoteUsername"] = str(payload["remoteUsername"] or "").strip()
    if "remotePassword" in payload:
        pw = str(payload["remotePassword"] or "")
        if pw:
            saved["remotePassword"] = pw
    if "remoteApiKey" in payload:
        ak = str(payload["remoteApiKey"] or "").strip()
        if ak:
            saved["remoteApiKey"] = ak
    if payload.get("clearRemoteCredentials"):
        for k in ("remoteUrl", "remoteAuthType", "remoteUsername", "remotePassword", "remoteApiKey"):
            saved.pop(k, None)
    _write_settings_file(saved)
    reset_backends()
    return {"settings": get_settings(), "status": get_backend().status()}
