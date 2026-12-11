"""Zero-config local SQLite storage backend for Mercury Notes.

Stores notebooks, sections, pages, Yjs document state, comments, and attachments
in $HERMES_HOME/data/mercury-notes/ using Python's built-in sqlite3 + Node's
bundled runtime/yjs-codec.mjs for authentic Yjs CRDT state merging.
"""

from __future__ import annotations

import base64
import contextlib
import json
import os
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any


def _now_ms() -> int:
    return int(time.time() * 1000)


def _codec_path() -> Path:
    return Path(__file__).resolve().parent / "runtime" / "yjs-codec.mjs"


def _run_yjs_codec(payload: dict[str, Any]) -> dict[str, Any]:
    codec = _codec_path()
    if not codec.is_file():
        raise RuntimeError(f"yjs-codec.mjs not found at {codec}")
    node = shutil.which("node") or "node"
    proc = subprocess.run(
        [node, str(codec)],
        input=json.dumps(payload).encode("utf-8"),
        capture_output=True,
        timeout=20,
        check=False,
    )
    raw = proc.stdout.decode("utf-8", errors="replace").strip()
    if proc.returncode != 0 or not raw:
        err = proc.stderr.decode("utf-8", errors="replace").strip() or raw or f"exit {proc.returncode}"
        raise RuntimeError(f"yjs-codec failed: {err}")
    data = json.loads(raw)
    if not data.get("ok"):
        raise RuntimeError(str(data.get("error") or "yjs-codec returned error"))
    return data


class LocalSqliteBackend:
    """Self-contained SQLite + filesystem attachment backend implementing NotesBackend."""

    def __init__(self, data_dir: Path, error_cls: type[Exception]) -> None:
        self.data_dir = Path(data_dir)
        self.db_path = self.data_dir / "notes.db"
        self.assets_dir = self.data_dir / "attachments"
        self._error_cls = error_cls
        self._lock = threading.RLock()
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.assets_dir.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _err(self, message: str, status: int = 400) -> Exception:
        return self._error_cls(message, status=status)

    @contextlib.contextmanager
    def _connect(self):
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS items (
                    id TEXT PRIMARY KEY,
                    parent_id TEXT,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    color TEXT NOT NULL DEFAULT 'gray',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    revision INTEGER NOT NULL DEFAULT 1,
                    created_at INTEGER NOT NULL,
                    edited_at INTEGER NOT NULL,
                    deleted_at INTEGER
                );
                CREATE TABLE IF NOT EXISTS docs (
                    page_id TEXT PRIMARY KEY,
                    yjs_state TEXT NOT NULL DEFAULT '',
                    yjs_vector TEXT NOT NULL DEFAULT 'AA==',
                    FOREIGN KEY (page_id) REFERENCES items(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS comments (
                    id TEXT PRIMARY KEY,
                    page_id TEXT NOT NULL,
                    author TEXT NOT NULL,
                    body TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    FOREIGN KEY (page_id) REFERENCES items(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS assets (
                    id TEXT PRIMARY KEY,
                    page_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    mime TEXT NOT NULL,
                    rel_path TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );
                """
            )
            count = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
            if count == 0:
                self._seed_welcome(conn)

    def _seed_welcome(self, conn: sqlite3.Connection) -> None:
        now = _now_ms()
        nb_id = str(uuid.uuid4())
        sec_id = str(uuid.uuid4())
        page_id = str(uuid.uuid4())
        conn.execute(
            "INSERT INTO items (id, parent_id, kind, title, color, pinned, tags_json, revision, created_at, edited_at, deleted_at) "
            "VALUES (?, NULL, 'notebook', 'Personal', 'blue', 0, '[]', 1, ?, ?, NULL)",
            (nb_id, now, now),
        )
        conn.execute(
            "INSERT INTO items (id, parent_id, kind, title, color, pinned, tags_json, revision, created_at, edited_at, deleted_at) "
            "VALUES (?, ?, 'section', 'Getting Started', 'blue', 0, '[]', 1, ?, ?, NULL)",
            (sec_id, nb_id, now, now),
        )
        conn.execute(
            "INSERT INTO items (id, parent_id, kind, title, color, pinned, tags_json, revision, created_at, edited_at, deleted_at) "
            "VALUES (?, ?, 'page', 'Welcome to Mercury Notes', 'gray', 1, '[\"welcome\"]', 1, ?, ?, NULL)",
            (page_id, sec_id, now, now),
        )
        welcome_md = (
            "## Your local OneNote-style workspace inside Hermes\n\n"
            "Everything you write here is stored locally on your machine in SQLite — "
            "no server or account required.\n\n"
            "- **Organize:** Create notebooks, nested folders, and pages. Drag and drop to reorder or move.\n"
            "- **Right-click** any row (or click `···`) to rename, pin, color, duplicate, export (Markdown or ZIP), or move to Trash.\n"
            "- **Ask Hermes:** Your agent can read, search, create, and rich-edit these notes directly.\n"
            "- **Storage Settings:** Click `⚙` in the sidebar anytime to switch between Local SQLite and an External Cloud endpoint.\n"
        )
        yjs_state = ""
        yjs_vector = "AA=="
        try:
            encoded = _run_yjs_codec(
                {"cmd": "edit", "update": "", "operation": {"action": "set_document", "markdown": welcome_md}}
            )
            merged = _run_yjs_codec({"cmd": "merge", "update": "", "incoming": encoded["update"], "vector": "AA=="})
            yjs_state = merged["state"]
            yjs_vector = merged["vector"]
        except Exception:
            pass
        conn.execute(
            "INSERT INTO docs (page_id, yjs_state, yjs_vector) VALUES (?, ?, ?)",
            (page_id, yjs_state, yjs_vector),
        )

    @staticmethod
    def _row_to_item(row: sqlite3.Row) -> dict[str, Any]:
        try:
            tags = json.loads(row["tags_json"] or "[]")
        except Exception:
            tags = []
        return {
            "id": row["id"],
            "parentId": row["parent_id"],
            "kind": row["kind"],
            "title": row["title"],
            "color": row["color"] or "gray",
            "pinned": bool(row["pinned"]),
            "tags": tags if isinstance(tags, list) else [],
            "revision": int(row["revision"]),
            "createdAt": int(row["created_at"]),
            "editedAt": int(row["edited_at"]),
            "deletedAt": int(row["deleted_at"]) if row["deleted_at"] is not None else None,
            "shared": False,
            "canManage": True,
        }

    def status(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            total = conn.execute("SELECT COUNT(*) FROM items WHERE deleted_at IS NULL").fetchone()[0]
        return {
            "backend": "local_sqlite",
            "configured": True,
            "connected": True,
            "dataDir": str(self.data_dir),
            "itemCount": int(total),
        }

    def tree(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM items ORDER BY created_at ASC, title COLLATE NOCASE ASC"
            ).fetchall()
        return {"items": [self._row_to_item(r) for r in rows]}

    def _get_item(self, conn: sqlite3.Connection, item_id: str) -> sqlite3.Row:
        row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
        if row is None:
            raise self._err(f"Item not found: {item_id}", status=404)
        return row

    def mutate(self, payload: dict[str, Any]) -> dict[str, Any]:
        action = str(payload.get("action") or "").strip()
        now = _now_ms()
        with self._lock, self._connect() as conn:
            if action == "create":
                kind = str(payload.get("kind") or "page")
                if kind not in ("notebook", "section", "page"):
                    raise self._err(f"Invalid kind: {kind}", status=400)
                parent_id = payload.get("parentId")
                title = str(payload.get("title") or "").strip() or f"Untitled {kind}"
                color = str(payload.get("color") or "gray")
                item_id = str(uuid.uuid4())
                conn.execute(
                    "INSERT INTO items (id, parent_id, kind, title, color, pinned, tags_json, revision, created_at, edited_at, deleted_at) "
                    "VALUES (?, ?, ?, ?, ?, 0, '[]', 1, ?, ?, NULL)",
                    (item_id, parent_id, kind, title, color, now, now),
                )
                if kind == "page":
                    conn.execute(
                        "INSERT INTO docs (page_id, yjs_state, yjs_vector) VALUES (?, '', 'AA==')",
                        (item_id,),
                    )
                item = self._row_to_item(self._get_item(conn, item_id))
                return {"id": item_id, "item": item}

            if action == "update":
                item_id = str(payload.get("id") or "")
                row = self._get_item(conn, item_id)
                title = str(payload["title"]).strip() if "title" in payload else row["title"]
                parent_id = payload["parentId"] if "parentId" in payload else row["parent_id"]
                color = str(payload["color"]) if "color" in payload else row["color"]
                pinned = int(bool(payload["pinned"])) if "pinned" in payload else int(row["pinned"])
                tags_json = (
                    json.dumps([str(t).strip() for t in payload["tags"] if str(t).strip()])
                    if "tags" in payload and isinstance(payload["tags"], list)
                    else row["tags_json"]
                )
                rev = int(row["revision"]) + 1
                conn.execute(
                    "UPDATE items SET title=?, parent_id=?, color=?, pinned=?, tags_json=?, revision=?, edited_at=? WHERE id=?",
                    (title, parent_id, color, pinned, tags_json, rev, now, item_id),
                )
                item = self._row_to_item(self._get_item(conn, item_id))
                return {"id": item_id, "item": item}

            if action == "delete":
                item_id = str(payload.get("id") or "")
                row = self._get_item(conn, item_id)
                rev = int(row["revision"]) + 1
                conn.execute(
                    "UPDATE items SET deleted_at=?, revision=?, edited_at=? WHERE id=?",
                    (now, rev, now, item_id),
                )
                item = self._row_to_item(self._get_item(conn, item_id))
                return {"id": item_id, "item": item}

            if action == "restore":
                item_id = str(payload.get("id") or "")
                row = self._get_item(conn, item_id)
                rev = int(row["revision"]) + 1
                conn.execute(
                    "UPDATE items SET deleted_at=NULL, revision=?, edited_at=? WHERE id=?",
                    (rev, now, item_id),
                )
                item = self._row_to_item(self._get_item(conn, item_id))
                return {"id": item_id, "item": item}

            if action == "duplicate":
                item_id = str(payload.get("id") or "")
                row = self._get_item(conn, item_id)
                new_id = str(uuid.uuid4())
                conn.execute(
                    "INSERT INTO items (id, parent_id, kind, title, color, pinned, tags_json, revision, created_at, edited_at, deleted_at) "
                    "VALUES (?, ?, ?, ?, ?, 0, ?, 1, ?, ?, NULL)",
                    (new_id, row["parent_id"], row["kind"], f"{row['title']} (Copy)", row["color"], row["tags_json"], now, now),
                )
                if row["kind"] == "page":
                    doc = conn.execute("SELECT yjs_state, yjs_vector FROM docs WHERE page_id = ?", (item_id,)).fetchone()
                    conn.execute(
                        "INSERT INTO docs (page_id, yjs_state, yjs_vector) VALUES (?, ?, ?)",
                        (new_id, doc["yjs_state"] if doc else "", doc["yjs_vector"] if doc else "AA=="),
                    )
                item = self._row_to_item(self._get_item(conn, new_id))
                return {"id": new_id, "item": item}

            if action == "comment":
                page_id = str(payload.get("id") or "")
                self._get_item(conn, page_id)
                body = str(payload.get("body") or "").strip()
                if not body:
                    raise self._err("Comment body cannot be empty.", status=400)
                cid = str(uuid.uuid4())
                author = os.environ.get("USERNAME") or os.environ.get("USER") or "Local"
                conn.execute(
                    "INSERT INTO comments (id, page_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)",
                    (cid, page_id, author, body, now),
                )
                return {
                    "id": cid,
                    "comment": {"id": cid, "body": body, "author": author, "createdAt": now},
                }

        raise self._err(f"Unsupported action: {action}", status=400)

    def read_page(self, page_id: str) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = self._get_item(conn, page_id)
            comments = conn.execute(
                "SELECT id, author, body, created_at FROM comments WHERE page_id = ? ORDER BY created_at ASC",
                (page_id,),
            ).fetchall()
        return {
            "page": self._row_to_item(row),
            "comments": [
                {"id": c["id"], "author": c["author"], "body": c["body"], "createdAt": int(c["created_at"])}
                for c in comments
            ],
        }

    def sync_pull(self, page_id: str, vector: str = "AA==") -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = self._get_item(conn, page_id)
            if row["deleted_at"] is not None:
                raise self._err("Page is in Trash.", status=410)
            doc = conn.execute("SELECT yjs_state, yjs_vector FROM docs WHERE page_id = ?", (page_id,)).fetchone()
            existing = doc["yjs_state"] if doc else ""
            if not existing:
                return {
                    "update": "",
                    "vector": "AA==",
                    "revision": int(row["revision"]),
                    "editedAt": int(row["edited_at"]),
                }
            merged = _run_yjs_codec({"cmd": "merge", "update": existing, "incoming": "", "vector": vector or "AA=="})
            return {
                "update": merged["update"],
                "vector": merged["vector"],
                "revision": int(row["revision"]),
                "editedAt": int(row["edited_at"]),
            }

    def sync_push(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        incoming = str(payload.get("update") or "")
        client_vec = str(payload.get("vector") or "AA==")
        now = _now_ms()
        with self._lock, self._connect() as conn:
            row = self._get_item(conn, page_id)
            if row["deleted_at"] is not None:
                raise self._err("Page is in Trash.", status=410)
            doc = conn.execute("SELECT yjs_state FROM docs WHERE page_id = ?", (page_id,)).fetchone()
            existing = doc["yjs_state"] if doc else ""
            merged = _run_yjs_codec(
                {"cmd": "merge", "update": existing, "incoming": incoming, "vector": client_vec}
            )
            rev = int(row["revision"]) + (1 if incoming else 0)
            conn.execute(
                "INSERT INTO docs (page_id, yjs_state, yjs_vector) VALUES (?, ?, ?) "
                "ON CONFLICT(page_id) DO UPDATE SET yjs_state=excluded.yjs_state, yjs_vector=excluded.yjs_vector",
                (page_id, merged["state"], merged["vector"]),
            )
            conn.execute("UPDATE items SET revision=?, edited_at=? WHERE id=?", (rev, now, page_id))
            return {
                "update": merged["update"],
                "vector": merged["vector"],
                "revision": rev,
                "editedAt": now,
            }

    def upload_asset(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        name = str(payload.get("name") or "attachment").strip() or "attachment"
        mime = str(payload.get("mime") or "application/octet-stream").strip()
        raw_b64 = str(payload.get("data") or "")
        raw = base64.b64decode(raw_b64)
        if len(raw) > 16 * 1024 * 1024:
            raise self._err("Attachments must be 16 MiB or smaller.", status=413)
        asset_id = str(uuid.uuid4())
        safe_ext = "".join(ch for ch in Path(name).suffix[:12] if ch.isalnum() or ch == ".")
        rel_path = f"{asset_id}{safe_ext}"
        (self.assets_dir / rel_path).write_bytes(raw)
        with self._lock, self._connect() as conn:
            self._get_item(conn, page_id)
            conn.execute(
                "INSERT INTO assets (id, page_id, name, mime, rel_path, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (asset_id, page_id, name, mime, rel_path, _now_ms()),
            )
        return {"id": asset_id, "src": f"/api/notes/assets/{asset_id}", "name": name, "mime": mime}

    def get_asset(self, asset_id: str) -> tuple[bytes, str, str]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT name, mime, rel_path FROM assets WHERE id = ?", (asset_id,)).fetchone()
        if row is None:
            raise self._err("Attachment not found.", status=404)
        file_path = self.assets_dir / row["rel_path"]
        if not file_path.is_file():
            raise self._err("Attachment file missing on disk.", status=404)
        disp = f'inline; filename="{row["name"].replace(chr(34), "")}"'
        return file_path.read_bytes(), str(row["mime"]), disp

    def share_status(self, page_id: str) -> dict[str, Any]:
        return {"enabled": False, "token": None, "url": None, "localOnly": True}

    def share_change(self, page_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        raise self._err("Read-only share links require an External Cloud endpoint (configured in Storage Settings).", status=400)
