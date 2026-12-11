"""Unit tests for RemoteMercuryBackend (login, CSRF, 401 re-auth, tree, sync, assets)."""

from __future__ import annotations

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from mercury_client import MercuryConfig, MercuryNotesError, RemoteMercuryBackend  # noqa: E402


class _MockMercuryState:
    def __init__(self):
        self.login_count = 0
        self.valid_cookie = ""
        self.valid_csrf = ""
        self.force_expire_once = False
        self.tree_items = [
            {"id": "nb1", "parentId": None, "kind": "notebook", "title": "Family", "revision": 1, "tags": [], "deletedAt": None},
            {"id": "p1", "parentId": "nb1", "kind": "page", "title": "Home Plan", "revision": 2, "tags": ["home"], "deletedAt": None},
        ]


def _make_handler(state: _MockMercuryState):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def _send_json(self, code: int, obj: dict, extra_headers: dict | None = None):
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            for k, v in (extra_headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _check_auth(self, require_csrf: bool = False) -> bool:
            auth_hdr = self.headers.get("Authorization", "")
            if auth_hdr == "Bearer test-api-key-123":
                return True
            if auth_hdr == "Basic bmljazpzZWNyZXQ=":  # nick:secret
                return True
            if state.force_expire_once:
                state.force_expire_once = False
                self._send_json(401, {"error": "Session changed"})
                return False
            cookie = self.headers.get("Cookie", "")
            if f"mercury_session={state.valid_cookie}" not in cookie:
                self._send_json(401, {"error": "Unauthorized"})
                return False
            if require_csrf and self.headers.get("X-CSRF-Token") != state.valid_csrf:
                self._send_json(403, {"error": "Forbidden"})
                return False
            return True

        def do_POST(self):
            origin = self.headers.get("Origin")
            expected_origin = f"http://{self.headers.get('Host')}"
            if origin != expected_origin:
                self._send_json(403, {"error": "Forbidden"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length else b"{}"
            body = json.loads(raw.decode("utf-8"))

            if self.path == "/api/auth/login":
                if body.get("username") == "nick" and body.get("password") == "secret":
                    state.login_count += 1
                    state.valid_cookie = f"sess-{state.login_count}"
                    state.valid_csrf = f"csrf-{state.login_count}"
                    self._send_json(
                        200,
                        {"csrfToken": state.valid_csrf},
                        {"Set-Cookie": f"mercury_session={state.valid_cookie}; Path=/; HttpOnly"},
                    )
                else:
                    self._send_json(401, {"error": "Invalid credentials"})
                return

            if not self._check_auth(require_csrf=True):
                return

            if self.path == "/api/notes/operations":
                self._send_json(200, {"id": "p2", "title": body.get("title", "New"), "revision": 1})
                return

            if self.path == "/api/notes/pages/p1/sync":
                self._send_json(200, {"update": "", "vector": body.get("vector", "AA=="), "revision": 3, "editedAt": 12345})
                return

            self._send_json(404, {"error": "Not found"})

        def do_GET(self):
            if not self._check_auth(require_csrf=False):
                return
            if self.path == "/api/notes/tree":
                self._send_json(200, {"items": state.tree_items})
                return
            if self.path.startswith("/api/notes/pages/p1/sync"):
                self._send_json(200, {"update": "", "vector": "AA==", "revision": 2, "editedAt": 12340})
                return
            if self.path == "/api/notes/assets/a1":
                payload = b"\x89PNG\r\n\x1a\n"
                self.send_response(200)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Disposition", 'inline; filename="pic.png"')
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return
            self._send_json(404, {"error": "Not found"})

    return Handler


class MercuryClientTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.state = _MockMercuryState()
        cls.server = HTTPServer(("127.0.0.1", 0), _make_handler(cls.state))
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def _client(self, password: str = "secret") -> RemoteMercuryBackend:
        return RemoteMercuryBackend(
            MercuryConfig(base_url=f"http://127.0.0.1:{self.port}", username="nick", password=password)
        )

    def test_login_tree_mutate_sync_and_asset(self):
        client = self._client()
        tree = client.tree()
        self.assertEqual(len(tree["items"]), 2)

        created = client.mutate({"operationId": "op1", "action": "create", "kind": "page", "parentId": "nb1", "title": "New"})
        self.assertEqual(created["id"], "p2")

        pulled = client.sync_pull("p1", "AA==")
        self.assertEqual(pulled["revision"], 2)

        pushed = client.sync_push("p1", {"operationId": "op2", "update": "", "vector": "AA=="})
        self.assertEqual(pushed["revision"], 3)

        raw, mime, disp = client.get_asset("a1")
        self.assertEqual(mime, "image/png")
        self.assertIn("pic.png", disp)
        self.assertTrue(raw.startswith(b"\x89PNG"))

    def test_auto_reauth_on_session_expiry(self):
        client = self._client()
        client.tree()
        before = self.state.login_count
        self.state.force_expire_once = True
        tree = client.tree()
        self.assertEqual(len(tree["items"]), 2)
        self.assertEqual(self.state.login_count, before + 1)

    def test_bad_credentials_raises_401(self):
        client = self._client(password="wrong")
        with self.assertRaises(MercuryNotesError) as ctx:
            client.tree()
        self.assertEqual(ctx.exception.status, 401)

    def test_bearer_token_and_basic_auth_modes(self):
        before_logins = self.state.login_count
        bearer_client = RemoteMercuryBackend(
            MercuryConfig(base_url=f"http://127.0.0.1:{self.port}/api/notes", api_key="test-api-key-123", auth_type="bearer")
        )
        self.assertEqual(len(bearer_client.tree()["items"]), 2)
        self.assertEqual(self.state.login_count, before_logins)

        basic_client = RemoteMercuryBackend(
            MercuryConfig(base_url=f"http://127.0.0.1:{self.port}", username="nick", password="secret", auth_type="basic")
        )
        self.assertEqual(len(basic_client.tree()["items"]), 2)
        self.assertEqual(self.state.login_count, before_logins)


if __name__ == "__main__":
    unittest.main()
