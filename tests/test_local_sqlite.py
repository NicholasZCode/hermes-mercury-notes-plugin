"""Unit tests for LocalSqliteBackend and storage mode switching."""

from __future__ import annotations

import base64
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import mercury_client
from local_sqlite import LocalSqliteBackend, _run_yjs_codec


class LocalSqliteBackendTests(unittest.TestCase):
    def test_seed_crud_sync_comments_assets_and_trash(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            backend = LocalSqliteBackend(Path(tmp), mercury_client.MercuryNotesError)
            st = backend.status()
            self.assertEqual(st["backend"], "local_sqlite")
            self.assertTrue(st["connected"])
            self.assertEqual(st["itemCount"], 3)  # Personal -> Getting Started -> Welcome

            tree = backend.tree()["items"]
            welcome = next(i for i in tree if i["kind"] == "page")
            pulled = backend.sync_pull(welcome["id"], "AA==")
            self.assertTrue(pulled["update"])

            # Create a new page, push Yjs markdown edit, and read it back
            section = next(i for i in tree if i["kind"] == "section")
            created = backend.mutate({"action": "create", "kind": "page", "parentId": section["id"], "title": "Draft"})
            page_id = created["id"]

            encoded = _run_yjs_codec(
                {"cmd": "edit", "update": "", "operation": {"action": "set_document", "markdown": "# Hello\n\nLocal SQLite works!"}}
            )
            pushed = backend.sync_push(page_id, {"update": encoded["update"], "vector": "AA=="})
            self.assertEqual(pushed["revision"], 2)

            decoded = _run_yjs_codec({"cmd": "decode", "update": backend.sync_pull(page_id, "AA==")["update"]})
            self.assertIn("Local SQLite works!", decoded["markdown"])

            # Comments
            backend.mutate({"action": "comment", "id": page_id, "body": "Looks great"})
            detail = backend.read_page(page_id)
            self.assertEqual(len(detail["comments"]), 1)
            self.assertEqual(detail["comments"][0]["body"], "Looks great")

            # Duplicate + Trash + Restore
            dup = backend.mutate({"action": "duplicate", "id": page_id})
            self.assertIn("(Copy)", dup["item"]["title"])

            backend.mutate({"action": "delete", "id": dup["id"]})
            deleted_item = next(i for i in backend.tree()["items"] if i["id"] == dup["id"])
            self.assertIsNotNone(deleted_item["deletedAt"])

            backend.mutate({"action": "restore", "id": dup["id"]})
            restored_item = next(i for i in backend.tree()["items"] if i["id"] == dup["id"])
            self.assertIsNone(restored_item["deletedAt"])

            # Attachments
            up = backend.upload_asset(
                page_id,
                {"name": "hello.txt", "mime": "text/plain", "data": base64.b64encode(b"hi brant").decode("ascii")},
            )
            raw, mime, _disp = backend.get_asset(up["id"])
            self.assertEqual(raw, b"hi brant")
            self.assertEqual(mime, "text/plain")

    def test_settings_switch_between_local_and_auto(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            old_dir = os.environ.get("MERCURY_NOTES_DATA_DIR")
            os.environ["MERCURY_NOTES_DATA_DIR"] = tmp
            try:
                mercury_client.reset_backends()
                res = mercury_client.update_settings({"storageMode": "local"})
                self.assertEqual(res["settings"]["storageMode"], "local")
                self.assertEqual(res["settings"]["activeBackend"], "local_sqlite")
                self.assertEqual(res["status"]["backend"], "local_sqlite")
                self.assertTrue(res["status"]["connected"])
            finally:
                if old_dir is None:
                    os.environ.pop("MERCURY_NOTES_DATA_DIR", None)
                else:
                    os.environ["MERCURY_NOTES_DATA_DIR"] = old_dir
                mercury_client.reset_backends()


if __name__ == "__main__":
    unittest.main()
