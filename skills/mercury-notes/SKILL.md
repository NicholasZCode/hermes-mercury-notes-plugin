---
name: mercury-notes
description: Read, search, create, and rich-edit Mercury Notes synced to the user's Mercury server.
---

# Mercury Notes

Use the `mercury_notes_*` tools whenever the user asks to find, read, create, organize, or edit notes in their Mercury notebooks (including shared Family notebooks).

## Workflow

1. **Locate first:** Call `mercury_notes_tree` or `mercury_notes_search` to get exact IDs and folder paths — never guess page IDs.
2. **Read before editing:** Always call `mercury_notes_read(page_id=...)` before calling `mercury_notes_edit` so you have the current content and exact 0-based `blockIndex` values.
3. **Prefer surgical edits:** Use `replace_text`, `table_add_row`, `table_update_cell`, `insert_before`, `replace_block`, or `move_blocks` rather than `set_document` so existing formatting, highlights, images, and outline indentation are preserved.
4. **Rich formatting:** `mercury_notes_edit` supports Markdown (`#` headings, `- [ ]` checklists, pipe tables, `==highlights==`, `<details><summary>...</summary>...</details>` toggles) AND explicit `marks` (`bold`, `italic`, `underline`, `highlight`, `color`, `fontSize`, `link`) or full TipTap `blocks` JSON.
5. **Live sync:** Edits commit through Mercury's canonical Yjs sync and appear live in Hermes Desktop and Mercury Web within ~1 second.
