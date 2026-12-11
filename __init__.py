"""Mercury Notes plugin for Hermes Agent.

Registers native Hermes tools so any chat can read, search, create, organize,
and perform full rich TipTap/Yjs edits on notes stored on your Mercury server.
"""

from __future__ import annotations

import asyncio
import json
import logging
import subprocess
import uuid
from pathlib import Path
from typing import Any

from .mercury_client import MercuryNotesError, get_backend

logger = logging.getLogger(__name__)

_PLUGIN_ROOT = Path(__file__).resolve().parent
_CODEC_PATH = _PLUGIN_ROOT / "runtime" / "yjs-codec.mjs"


def _dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False)


def _run_codec(payload: dict[str, Any]) -> dict[str, Any]:
    if not _CODEC_PATH.is_file():
        raise MercuryNotesError(
            f"Yjs codec bundle not found at {_CODEC_PATH}. Run `npm run build` in the mercury-notes plugin directory.",
            status=500,
        )
    proc = subprocess.run(
        ["node", str(_CODEC_PATH)],
        input=json.dumps(payload).encode("utf-8"),
        capture_output=True,
        timeout=30,
        check=False,
    )
    stdout = proc.stdout.decode("utf-8", errors="replace").strip()
    if not stdout:
        stderr = proc.stderr.decode("utf-8", errors="replace").strip()
        raise MercuryNotesError(f"Yjs codec returned no output: {stderr}", status=500)
    data = json.loads(stdout)
    if not data.get("ok"):
        raise MercuryNotesError(str(data.get("error") or "Yjs codec error"), status=400)
    return data


def _live_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_id = {item["id"]: item for item in items}

    def alive(item: dict[str, Any] | None, depth: int = 0) -> bool:
        if not item or item.get("deletedAt") is not None or depth > 500:
            return False
        pid = item.get("parentId")
        return pid is None or alive(by_id.get(pid), depth + 1)

    return [item for item in items if alive(item)]


def _item_path(items: list[dict[str, Any]], item_id: str) -> str:
    by_id = {item["id"]: item for item in items}
    parts: list[str] = []
    seen: set[str] = set()
    cur = by_id.get(item_id)
    while cur and cur["id"] not in seen:
        seen.add(cur["id"])
        parts.append(str(cur.get("title") or ""))
        pid = cur.get("parentId")
        cur = by_id.get(pid) if pid else None
    parts.reverse()
    return " / ".join(parts)


def _read_page_decoded(page_id: str) -> dict[str, Any]:
    backend = get_backend()
    meta = backend.read_page(page_id)
    sync_data = backend.sync_pull(page_id, "AA==")
    decoded = _run_codec({"cmd": "decode", "update": sync_data.get("update") or ""})
    return {
        "page": meta.get("page") or meta,
        "comments": meta.get("comments") or [],
        "revision": sync_data.get("revision"),
        "editedAt": sync_data.get("editedAt"),
        "markdown": decoded["markdown"],
        "text": decoded["text"],
        "blockCount": decoded["blockCount"],
        "blocks": decoded["blocks"],
    }


def _edit_page_rich(page_id: str, operation: dict[str, Any]) -> dict[str, Any]:
    backend = get_backend()
    pulled = backend.sync_pull(page_id, "AA==")
    encoded = _run_codec(
        {
            "cmd": "edit",
            "update": pulled.get("update") or "",
            "operation": operation,
        }
    )
    ack = backend.sync_push(
        page_id,
        {
            "operationId": str(uuid.uuid4()),
            "update": encoded["update"],
            "vector": encoded["vector"],
        },
    )
    return {
        "ok": True,
        "pageId": page_id,
        "revision": ack.get("revision"),
        "editedAt": ack.get("editedAt"),
        "blockCount": encoded["blockCount"],
        "blocks": encoded["blocks"],
        "markdown": encoded["markdown"],
    }


def register(ctx) -> None:
    def add(name: str, description: str, properties: dict[str, Any], required: list[str], handler):
        async def wrapped(args: dict[str, Any], **kwargs):
            try:
                result = await asyncio.to_thread(handler, args or {})
                return _dumps(result)
            except MercuryNotesError as exc:
                return _dumps({"ok": False, "error": str(exc), "status": exc.status})
            except Exception as exc:
                logger.exception("mercury-notes tool %s failed", name)
                return _dumps({"ok": False, "error": str(exc)})

        ctx.register_tool(
            name=name,
            toolset="mercury_notes",
            is_async=True,
            schema={
                "name": name,
                "description": description,
                "parameters": {
                    "type": "object",
                    "properties": properties,
                    "required": required,
                    "additionalProperties": False,
                },
            },
            handler=wrapped,
        )

    def handle_tree(args: dict[str, Any]):
        include_trash = bool(args.get("include_trash", False))
        tree = get_backend().tree()
        raw_items = tree.get("items") or []
        items = raw_items if include_trash else _live_items(raw_items)
        enriched = [
            {
                "id": it["id"],
                "kind": it["kind"],
                "title": it["title"],
                "parentId": it.get("parentId"),
                "path": _item_path(raw_items, it["id"]),
                "tags": it.get("tags") or [],
                "pinned": bool(it.get("pinned")),
                "revision": it.get("revision"),
                "editedAt": it.get("editedAt"),
                "shared": bool(it.get("shared")),
            }
            for it in items
        ]
        return {"ok": True, "count": len(enriched), "items": enriched}

    def handle_search(args: dict[str, Any]):
        query = str(args.get("query") or "").strip().lower()
        search_content = bool(args.get("search_content", False))
        limit = max(1, min(50, int(args.get("limit", 15))))
        tree = get_backend().tree()
        raw_items = tree.get("items") or []
        items = _live_items(raw_items)
        matches = []
        for it in items:
            haystack = " ".join(
                [
                    str(it.get("title") or ""),
                    _item_path(raw_items, it["id"]),
                    " ".join(it.get("tags") or []),
                ]
            ).lower()
            if query in haystack:
                matches.append(
                    {
                        "id": it["id"],
                        "kind": it["kind"],
                        "title": it["title"],
                        "path": _item_path(raw_items, it["id"]),
                        "tags": it.get("tags") or [],
                        "revision": it.get("revision"),
                        "matchedIn": "metadata",
                    }
                )
        if search_content and len(matches) < limit:
            seen_ids = {m["id"] for m in matches}
            pages = [it for it in items if it.get("kind") == "page" and it["id"] not in seen_ids]
            for it in pages[:25]:
                try:
                    decoded = _read_page_decoded(it["id"])
                except Exception:
                    continue
                body = decoded["text"]
                idx = body.lower().find(query)
                if idx != -1:
                    start = max(0, idx - 80)
                    snippet = body[start : idx + len(query) + 120].replace("\n", " ")
                    matches.append(
                        {
                            "id": it["id"],
                            "kind": "page",
                            "title": it["title"],
                            "path": _item_path(raw_items, it["id"]),
                            "tags": it.get("tags") or [],
                            "revision": it.get("revision"),
                            "matchedIn": "content",
                            "snippet": snippet,
                        }
                    )
                    if len(matches) >= limit:
                        break
        return {"ok": True, "query": query, "count": len(matches[:limit]), "matches": matches[:limit]}

    def handle_read(args: dict[str, Any]):
        page_id = str(args["page_id"])
        include_json = bool(args.get("include_json", False))
        data = _read_page_decoded(page_id)
        if not include_json:
            return {"ok": True, **data}
        # Include full TipTap JSON when caller needs exact node inspection
        sync_data = get_backend().sync_pull(page_id, "AA==")
        decoded = _run_codec({"cmd": "decode", "update": sync_data.get("update") or ""})
        return {"ok": True, **data, "json": decoded["json"]}

    def handle_create(args: dict[str, Any]):
        kind = str(args["kind"])
        title = str(args["title"]).strip()
        parent_id = args.get("parent_id")
        initial_md = args.get("markdown")
        created = get_backend().mutate(
            {
                "operationId": str(uuid.uuid4()),
                "action": "create",
                "kind": kind,
                "parentId": parent_id,
                "title": title,
            }
        )
        item = created.get("item") or created
        if kind == "page" and initial_md and item.get("id"):
            edit_res = _edit_page_rich(item["id"], {"action": "set_document", "markdown": str(initial_md)})
            return {"ok": True, "item": item, "content": edit_res}
        return {"ok": True, "item": item}

    def handle_edit(args: dict[str, Any]):
        page_id = str(args["page_id"])
        op = {k: v for k, v in args.items() if k != "page_id"}
        return _edit_page_rich(page_id, op)

    def handle_update_meta(args: dict[str, Any]):
        action = str(args["action"])
        item_id = str(args["id"])
        payload: dict[str, Any] = {"operationId": str(uuid.uuid4()), "action": action, "id": item_id}
        if action == "comment":
            payload["body"] = str(args.get("body") or "")
        else:
            if "expected_revision" in args:
                payload["expectedRevision"] = int(args["expected_revision"])
            else:
                tree = get_backend().tree().get("items") or []
                match = next((it for it in tree if it["id"] == item_id), None)
                if not match:
                    raise MercuryNotesError(f"Item {item_id} not found.", status=404)
                payload["expectedRevision"] = int(match["revision"])
            for py_key, api_key in (
                ("title", "title"),
                ("parent_id", "parentId"),
                ("pinned", "pinned"),
                ("tags", "tags"),
                ("color", "color"),
            ):
                if py_key in args and args[py_key] is not None:
                    payload[api_key] = args[py_key]
        res = get_backend().mutate(payload)
        return {"ok": True, "result": res}

    def handle_share(args: dict[str, Any]):
        page_id = str(args["page_id"])
        mode = str(args.get("action") or "status")
        backend = get_backend()
        if mode == "status":
            return {"ok": True, "share": backend.share_status(page_id)}
        enabled = mode == "enable"
        expected_rev = args.get("expected_revision")
        if expected_rev is None:
            tree = backend.tree().get("items") or []
            match = next((it for it in tree if it["id"] == page_id), None)
            if not match:
                raise MercuryNotesError(f"Page {page_id} not found.", status=404)
            expected_rev = int(match["revision"])
        res = backend.share_change(
            page_id,
            {
                "operationId": str(uuid.uuid4()),
                "expectedRevision": int(expected_rev),
                "enabled": enabled,
            },
        )
        return {"ok": True, "share": res}

    add(
        "mercury_notes_tree",
        "List all notebooks, sections/folders, and pages from your Mercury Notes server with their full paths, tags, and revisions.",
        {"include_trash": {"type": "boolean", "description": "Include soft-deleted Trash items (default false)."}},
        [],
        handle_tree,
    )
    add(
        "mercury_notes_search",
        "Search Mercury Notes by title, folder path, tags, and optionally full page content.",
        {
            "query": {"type": "string", "description": "Search text (case-insensitive)."},
            "search_content": {"type": "boolean", "description": "Also scan page bodies (slower; default false)."},
            "limit": {"type": "integer", "description": "Max results (default 15, max 50)."},
        },
        ["query"],
        handle_search,
    )
    add(
        "mercury_notes_read",
        "Read a Mercury Notes page: returns Markdown, plain text, comments, and indexed top-level blocks (for targeted rich edits).",
        {
            "page_id": {"type": "string", "description": "Page ID from mercury_notes_tree or mercury_notes_search."},
            "include_json": {"type": "boolean", "description": "Include raw TipTap JSON document (default false)."},
        },
        ["page_id"],
        handle_read,
    )
    add(
        "mercury_notes_create",
        "Create a new notebook, section/folder, or page in Mercury Notes (optionally with initial Markdown content for a page).",
        {
            "kind": {"type": "string", "enum": ["notebook", "section", "page"]},
            "title": {"type": "string", "description": "Title of the new notebook, section, or page."},
            "parent_id": {"type": ["string", "null"], "description": "Parent notebook/section ID (null for a top-level notebook)."},
            "markdown": {"type": "string", "description": "Optional initial rich Markdown content when kind='page'."},
        },
        ["kind", "title"],
        handle_create,
    )
    add(
        "mercury_notes_edit",
        "Perform full rich TipTap/Yjs edits on a Mercury Notes page (live-synced to Mercury Web and Hermes Desktop). "
        "Supports append, insert_before, replace_block, delete_blocks, move_blocks, replace_text (with optional marks like bold/italic/highlight/color/link), "
        "table_add_row, table_update_cell, and set_document. Read the page first to see block indices.",
        {
            "page_id": {"type": "string", "description": "Page ID to edit."},
            "action": {
                "type": "string",
                "enum": [
                    "append",
                    "insert_before",
                    "replace_block",
                    "delete_blocks",
                    "move_blocks",
                    "replace_text",
                    "table_add_row",
                    "table_update_cell",
                    "set_document",
                ],
            },
            "markdown": {"type": "string", "description": "Rich Markdown (headings, checklists, tables, ==highlights==, <details> toggles, etc.) for append/insert_before/replace_block/set_document."},
            "blocks": {"type": "array", "items": {"type": "object"}, "description": "Optional exact TipTap JSON blocks instead of markdown."},
            "blockIndex": {"type": "integer", "description": "0-based top-level block index for insert_before/replace_block/table_add_row/table_update_cell."},
            "startIndex": {"type": "integer", "description": "0-based start block index for delete_blocks/move_blocks."},
            "endIndex": {"type": "integer", "description": "0-based inclusive end block index for delete_blocks/move_blocks."},
            "targetIndex": {"type": "integer", "description": "Destination block index before which moved blocks are placed."},
            "find": {"type": "string", "description": "Exact substring to match for replace_text."},
            "replace": {"type": "string", "description": "Replacement text for replace_text."},
            "replaceAll": {"type": "boolean", "description": "Replace all occurrences in replace_text (default false)."},
            "cells": {"type": "array", "items": {"type": "string"}, "description": "Cell strings for table_add_row."},
            "rowIndex": {"type": "integer", "description": "0-based row index for table_update_cell."},
            "colIndex": {"type": "integer", "description": "0-based column index for table_update_cell."},
            "text": {"type": "string", "description": "New cell text for table_update_cell."},
            "marks": {
                "type": "object",
                "description": "Optional rich formatting marks: {bold, italic, underline, strike, code, highlight (true or hex), color (hex), fontSize (e.g. '18px'), link (url)}.",
            },
        },
        ["page_id", "action"],
        handle_edit,
    )
    add(
        "mercury_notes_update_meta",
        "Rename, move, tag, pin, color, duplicate, delete, restore, or add a comment to a Mercury Notes item.",
        {
            "action": {"type": "string", "enum": ["update", "delete", "restore", "duplicate", "comment"]},
            "id": {"type": "string", "description": "Notebook, section, or page ID."},
            "expected_revision": {"type": "integer", "description": "Optional revision check (auto-fetched if omitted)."},
            "title": {"type": "string"},
            "parent_id": {"type": "string"},
            "pinned": {"type": "boolean"},
            "tags": {"type": "array", "items": {"type": "string"}},
            "color": {"type": "string"},
            "body": {"type": "string", "description": "Comment text when action='comment'."},
        },
        ["action", "id"],
        handle_update_meta,
    )
    add(
        "mercury_notes_share",
        "Check, enable, or revoke a read-only share link for a Mercury Notes page.",
        {
            "page_id": {"type": "string"},
            "action": {"type": "string", "enum": ["status", "enable", "revoke"]},
            "expected_revision": {"type": "integer"},
        },
        ["page_id", "action"],
        handle_share,
    )


__all__ = ["register"]
