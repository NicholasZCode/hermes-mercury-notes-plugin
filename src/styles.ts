export const MERCURY_NOTES_CSS = `
.mn-root {
  display: flex;
  height: 100%;
  width: 100%;
  min-height: 0;
  color: var(--ui-text-primary, inherit);
  font-size: 14px;
  position: relative;
}
.mn-pane-mode { flex-direction: column; }

/* ── Resizable Mercury-styled Sidebar ── */
.mn-sidebar {
  position: relative;
  flex-shrink: 0;
  border-right: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.16));
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 12px 10px 10px;
  gap: 8px;
}
.mn-root[data-surface="space"] .mn-sidebar {
  background: color-mix(in srgb, var(--card, var(--ui-bg-secondary, #080c1e)) 72%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
}
.mn-sidebar-resizer {
  position: absolute;
  top: 0;
  right: -3px;
  bottom: 0;
  width: 7px;
  cursor: col-resize;
  z-index: 6;
}
.mn-sidebar-resizer::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 2px;
  border-radius: 2px;
  background: transparent;
  transition: background 140ms ease, box-shadow 140ms ease;
}
.mn-sidebar-resizer:hover::after {
  background: var(--ui-accent, currentColor);
  box-shadow: 0 0 10px color-mix(in srgb, var(--ui-accent, currentColor) 55%, transparent);
}
.mn-sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 4px;
}
.mn-sidebar-kicker {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--ui-text-secondary, inherit);
  opacity: 0.85;
}
.mn-sidebar-head-actions { display: flex; gap: 2px; }
.mn-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--ui-text-secondary, inherit);
  font-size: 14px;
  cursor: pointer;
}
.mn-icon-btn:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.14));
  color: var(--ui-text-primary, inherit);
}
.mn-tree-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  padding-right: 2px;
}
.mn-tree-group {
  margin-bottom: 8px;
  border-radius: 7px;
  transition: box-shadow 120ms ease;
}
.mn-tree-group.mn-section-drop {
  box-shadow: 0 -2px 0 0 var(--primary, var(--ui-accent, currentColor));
}
.mn-tree-kicker {
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--ui-text-quaternary, var(--ui-text-secondary, inherit));
  opacity: 0.78;
  padding: 5px 6px 4px;
}
.mn-section-head {
  display: flex;
  align-items: center;
  gap: 5px;
  border-radius: 6px;
  cursor: pointer;
  user-select: none;
}
.mn-section-head:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.1));
  opacity: 1;
}
.mn-section-label { flex: 1; font-weight: 600; }
.mn-section-grip {
  font-size: 11px;
  letter-spacing: -2px;
  opacity: 0;
  cursor: grab;
  padding: 0 2px;
}
.mn-section-head:hover .mn-section-grip { opacity: 0.65; }
.mn-tree-children {
  margin-left: 11px;
  padding-left: 6px;
  border-left: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.14));
}
.mn-tree-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 4px 6px;
  border-radius: 7px;
  cursor: pointer;
  user-select: none;
  color: var(--ui-text-secondary, inherit);
  transition: background 110ms ease, color 110ms ease;
}
.mn-tree-row.mn-dragging { opacity: 0.42; }
.mn-tree-row:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.12));
  color: var(--ui-text-primary, inherit);
}
.mn-tree-row.mn-active {
  background: color-mix(in srgb, var(--ui-accent, currentColor) 18%, transparent);
  color: var(--ui-text-primary, inherit);
  font-weight: 500;
}
.mn-tree-row[data-drop-pos="inside"] {
  background: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 24%, transparent);
  outline: 1px solid var(--primary, var(--ui-accent, currentColor));
  outline-offset: -1px;
}
.mn-tree-row[data-drop-pos="before"]::before,
.mn-tree-row[data-drop-pos="after"]::after {
  content: "";
  position: absolute;
  left: 6px;
  right: 6px;
  height: 2px;
  border-radius: 2px;
  background: var(--primary, var(--ui-accent, currentColor));
  box-shadow: 0 0 8px color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 65%, transparent);
  pointer-events: none;
}
.mn-tree-row[data-drop-pos="before"]::before { top: -1px; }
.mn-tree-row[data-drop-pos="after"]::after { bottom: -1px; }
.mn-notebook-row .mn-tree-title { font-weight: 600; }
.mn-tree-caret {
  width: 11px;
  font-size: 10px;
  opacity: 0.65;
  text-align: center;
  flex-shrink: 0;
}
.mn-svg-icon, .mn-folder-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: 0.85;
}
.mn-folder-icon[data-color="blue"] { color: var(--ui-accent, #5c8dff); }
.mn-folder-icon[data-color="green"] { color: #47d18c; }
.mn-folder-icon[data-color="purple"] { color: #b08ae8; }
.mn-folder-icon[data-color="orange"] { color: #f0a44b; }
.mn-folder-icon[data-color="pink"] { color: #e891b2; }
.mn-folder-icon[data-color="gray"] { color: var(--ui-text-secondary, inherit); }
.mn-tree-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
}
.mn-tree-count {
  font-size: 10.5px;
  opacity: 0.55;
  padding: 0 3px;
  flex-shrink: 0;
}
.mn-tree-add {
  opacity: 0;
  border: none;
  background: transparent;
  color: inherit;
  border-radius: 5px;
  width: 20px;
  height: 20px;
  line-height: 18px;
  font-size: 15px;
  cursor: pointer;
  flex-shrink: 0;
}
.mn-tree-row:hover .mn-tree-add { opacity: 0.85; }
.mn-tree-add:hover {
  background: color-mix(in srgb, var(--ui-accent, currentColor) 22%, transparent);
  opacity: 1;
}
.mn-pin-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-accent, currentColor);
  flex-shrink: 0;
}
.mn-create-form { display: flex; gap: 4px; }

/* ── Right-hand Explorer Custom Searchable Page Picker ── */
.mn-pane-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.16));
}
.mn-picker-trigger {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--border, var(--ui-stroke-secondary, rgba(140,160,210,0.24)));
  background: color-mix(in srgb, var(--card, var(--ui-bg-secondary, #080c1e)) 82%, transparent);
  color: var(--foreground, var(--ui-text-primary, inherit));
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}
.mn-picker-trigger:hover {
  border-color: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 60%, transparent);
}
.mn-picker-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mn-picker-caret { opacity: 0.7; font-size: 11px; flex-shrink: 0; }
.mn-picker-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 8px;
  right: 8px;
  max-height: calc(100vh - 108px);
  z-index: 60;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 34%, var(--border, rgba(140,160,210,0.28)));
  background: color-mix(in srgb, var(--popover, var(--card, #060916)) 95%, transparent);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.62);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.mn-picker-search-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.16));
}
.mn-picker-search { flex: 1; min-width: 0; }
.mn-picker-count {
  font-size: 11px;
  color: var(--ui-text-secondary, inherit);
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}
.mn-picker-list {
  flex: 1;
  min-height: 0;
  max-height: calc(100vh - 160px);
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mn-picker-item {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 7px 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--ui-text-primary, inherit);
  text-align: left;
  cursor: pointer;
}
.mn-picker-item.mn-hi, .mn-picker-item:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.14));
}
.mn-picker-item.mn-selected {
  background: color-mix(in srgb, var(--ui-accent, currentColor) 20%, transparent);
}
.mn-picker-item-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ui-text-primary, inherit);
}
.mn-picker-item-path {
  font-size: 11px;
  color: var(--ui-text-secondary, inherit);
  opacity: 0.72;
}
.mn-picker-empty {
  padding: 18px;
  text-align: center;
  font-size: 12px;
  color: var(--ui-text-secondary, inherit);
  opacity: 0.75;
}

/* ── Main Editor Area & Mercury-style Quiet Action Header ── */
.mn-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.mn-editor-shell {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.mn-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.15));
}
/* Leave clear room for Hermes Desktop's top-right window controls (− □ ×) in full-page mode. */
.mn-full-mode .mn-action-bar {
  padding-right: 164px;
}
.mn-root[data-surface="space"] .mn-action-bar,
.mn-root[data-surface="space"] .mn-toolbar-wrap {
  background: color-mix(in srgb, var(--card, var(--ui-bg-secondary, #080c1e)) 64%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}
.mn-action-left, .mn-action-right {
  display: flex;
  align-items: center;
  gap: 4px;
}
.mn-action-btn {
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ui-text-secondary, inherit);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease, border-color 110ms ease;
}
.mn-action-btn:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.13));
  color: var(--ui-text-primary, inherit);
}
.mn-action-btn.mn-active {
  color: var(--ui-text-primary, inherit);
  background: color-mix(in srgb, var(--ui-accent, currentColor) 18%, transparent);
  border-color: color-mix(in srgb, var(--ui-accent, currentColor) 45%, transparent);
}
.mn-tb-accent {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--ui-accent, currentColor) 65%, transparent);
  background: color-mix(in srgb, var(--ui-accent, currentColor) 18%, transparent);
  color: var(--ui-text-primary, inherit);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.mn-tb-accent:hover {
  background: color-mix(in srgb, var(--ui-accent, currentColor) 28%, transparent);
}

/* ── Mercury-style Collapsible SVG Format Bar ── */
.mn-toolbar-wrap {
  position: relative;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.15));
  padding: 6px 14px;
  z-index: 10;
}
.mn-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
}
.mn-fmt-btn, .mn-fmt-text-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  min-width: 28px;
  padding: 0 6px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--ui-text-secondary, inherit);
  font-size: 12px;
  cursor: pointer;
}
.mn-fmt-btn:hover, .mn-fmt-text-btn:hover {
  background: var(--ui-bg-hover, rgba(140,160,210,0.14));
  color: var(--ui-text-primary, inherit);
}
.mn-fmt-btn.mn-active, .mn-fmt-text-btn.mn-active {
  background: color-mix(in srgb, var(--ui-accent, currentColor) 22%, transparent);
  color: var(--ui-text-primary, inherit);
}
.mn-color-btn { position: relative; }
.mn-color-letter {
  font-weight: 600;
  font-size: 13px;
  line-height: 1;
  border-bottom: 2px solid currentColor;
  padding-bottom: 1px;
}
.mn-color-btn input[type="color"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
  height: 100%;
}
.mn-hl-chip {
  background: #ffe066;
  color: #181818;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
}
.mn-tb-sep {
  width: 1px;
  height: 16px;
  background: var(--ui-stroke-secondary, rgba(140,160,210,0.22));
  margin: 0 4px;
}
.mn-toolbar-menu {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 8px 0 2px;
  margin-top: 6px;
  border-top: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.14));
}
.mn-menu-pill {
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.22));
  background: transparent;
  color: var(--ui-text-primary, inherit);
  font-size: 11.5px;
  cursor: pointer;
}
.mn-menu-pill:hover, .mn-menu-pill.mn-active {
  border-color: var(--ui-accent, currentColor);
  background: color-mix(in srgb, var(--ui-accent, currentColor) 18%, transparent);
}

.mn-find-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.16));
}
.mn-tb-btn {
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.24));
  background: transparent;
  color: var(--ui-text-primary, inherit);
  font-size: 11.5px;
  cursor: pointer;
}
.mn-tb-btn:hover { background: var(--ui-bg-hover, rgba(140,160,210,0.14)); }

.mn-input {
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.24));
  background: color-mix(in srgb, var(--ui-bg-primary, transparent) 55%, transparent);
  color: var(--ui-text-primary, inherit);
  font-size: 12px;
  outline: none;
}
.mn-input:focus { border-color: var(--ui-accent, currentColor); }
.mn-search { width: 100%; }

/* ── Document Canvas: Space Smoked-Glass Sheet vs. Standard Notepad ── */
.mn-doc-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  padding: 24px 28px 64px;
}
.mn-pane-mode .mn-doc-scroll { padding: 14px 16px 44px; }
.mn-doc {
  position: relative;
  max-width: 820px;
  margin: 0 auto;
}
.mn-root[data-surface="standard"] .mn-doc { max-width: 960px; }
.mn-doc.mn-space-sheet {
  padding: 32px 40px 58px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 26%, var(--border, rgba(160,185,255,0.18)));
  background: color-mix(in srgb, var(--card, var(--ui-bg-secondary, #080c1e)) 76%, transparent);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  box-shadow: 0 22px 58px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  transition: border-color 160ms ease;
}
.mn-doc.mn-space-sheet[data-resizing="true"] {
  border-color: color-mix(in srgb, var(--ui-accent, currentColor) 60%, transparent);
  user-select: none;
}

/* Glowing Space Sheet Side Resize Handles */
.mn-sheet-edge {
  position: absolute;
  top: 16px;
  bottom: 16px;
  width: 14px;
  cursor: ew-resize;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 4;
  outline: none;
}
.mn-sheet-edge[data-side="start"] { left: -7px; }
.mn-sheet-edge[data-side="end"] { right: -7px; }
.mn-sheet-edge > span {
  width: 2px;
  height: 100%;
  border-radius: 2px;
  background: transparent;
  transition: background 150ms ease, box-shadow 150ms ease;
}
.mn-sheet-edge:hover > span,
.mn-sheet-edge:focus-visible > span,
.mn-doc[data-resizing="true"] .mn-sheet-edge > span {
  background: var(--ui-accent, currentColor);
  box-shadow: 0 0 12px color-mix(in srgb, var(--ui-accent, currentColor) 75%, transparent);
}

/* ── Mercury Typography ── */
.mn-crumb {
  font-size: 12.5px;
  letter-spacing: 0.02em;
  color: var(--foreground, var(--ui-text-primary, inherit));
  opacity: 0.82;
  margin-bottom: 10px;
}
.mn-title {
  font-size: 30px;
  font-weight: 500;
  letter-spacing: -0.03em;
  margin: 0 0 10px;
  cursor: text;
  line-height: 1.2;
}
.mn-pane-mode .mn-title { font-size: 22px; }
.mn-title-input {
  width: 100%;
  font-size: 30px;
  font-weight: 500;
  letter-spacing: -0.03em;
  margin: 0 0 10px;
  background: transparent;
  color: inherit;
  border: 1px solid var(--ui-accent, currentColor);
  border-radius: 8px;
  padding: 2px 8px;
}
.mn-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 22px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.16));
}
.mn-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.mn-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 99px;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.24));
  background: transparent;
  color: var(--ui-text-secondary, inherit);
  cursor: pointer;
}
.mn-tag-add { border-style: dashed; }
.mn-tag-input { width: 90px; padding: 2px 6px; font-size: 11px; }
.mn-sync-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  color: var(--ui-text-secondary, inherit);
  opacity: 0.72;
}
.mn-muted { font-size: 12px; color: var(--ui-text-secondary, inherit); opacity: 0.78; }

.mn-rich-content {
  outline: none;
  min-height: 320px;
  font-size: 15.5px;
  line-height: 1.72;
  overflow-wrap: anywhere;
}
.mn-rich-content p { margin: 0 0 0.85em; }
.mn-rich-content h1 { font-size: 1.75em; font-weight: 600; margin: 1.2em 0 0.45em; letter-spacing: -0.02em; }
.mn-rich-content h2 { font-size: 1.3em; font-weight: 600; margin: 1.1em 0 0.4em; }
.mn-rich-content h3 { font-size: 1.1em; font-weight: 600; margin: 0.95em 0 0.35em; }
.mn-rich-content ul, .mn-rich-content ol { padding-left: 1.5em; margin: 0 0 0.8em; }
.mn-rich-content ul[data-type="taskList"] { list-style: none; padding-left: 0.2em; }
.mn-rich-content ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 9px; }
.mn-rich-content ul[data-type="taskList"] input[type="checkbox"] { margin-top: 6px; accent-color: var(--ui-accent, currentColor); }
.mn-rich-content li[data-checked="true"] > div { opacity: 0.6; text-decoration: line-through; }
.mn-rich-content blockquote {
  border-left: 3px solid var(--ui-accent, currentColor);
  padding: 8px 14px;
  margin: 0.8em 0;
  border-radius: 0 8px 8px 0;
  background: color-mix(in srgb, var(--ui-accent, currentColor) 7%, transparent);
}
.mn-rich-content pre {
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.2));
  background: color-mix(in srgb, var(--ui-bg-primary, transparent) 60%, transparent);
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
}
.mn-rich-content table { width: 100%; border-collapse: collapse; margin: 1em 0; }
.mn-rich-content th, .mn-rich-content td {
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.28));
  padding: 8px 10px;
  vertical-align: top;
}
.mn-rich-content th {
  font-weight: 600;
  background: color-mix(in srgb, var(--ui-accent, currentColor) 8%, transparent);
  text-align: left;
}
.mn-rich-content img { max-width: 100%; border-radius: 8px; margin: 8px 0; }
.mn-rich-content details {
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.22));
  border-radius: 8px;
  padding: 8px 12px;
  margin: 0.8em 0;
}
.mn-rich-content summary { cursor: pointer; font-weight: 600; }
.mn-outline-header { position: relative; }
.mn-outline-toggle {
  position: absolute;
  left: -22px;
  top: 2px;
  width: 18px;
  height: 20px;
  border: none;
  background: transparent;
  color: var(--ui-text-secondary, inherit);
  cursor: pointer;
  opacity: 0;
  padding: 0;
}
.mn-outline-header:hover .mn-outline-toggle,
.mn-outline-toggle:focus-visible { opacity: 0.9; }
.mn-outline-hidden { display: none; }
.mn-empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  text-align: center;
}
.mn-error-text { color: var(--ui-status-error, var(--ui-accent, inherit)); font-size: 12.5px; }
.mn-setup-box {
  text-align: left;
  border: 1px solid var(--ui-stroke-secondary, rgba(140,160,210,0.25));
  border-radius: 8px;
  padding: 12px 14px;
  max-width: 520px;
}
.mn-setup-box pre { margin-top: 8px; font-size: 11.5px; overflow-x: auto; }

.mn-pane-mode .mn-doc-scroll { padding: 10px 12px 24px; }
.mn-pane-mode .mn-space-sheet {
  margin: 4px 0 18px;
  padding: 18px 18px 28px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--card, #0e1424) 76%, transparent);
  backdrop-filter: blur(22px) saturate(140%);
  -webkit-backdrop-filter: blur(22px) saturate(140%);
  border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.36), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
}
.mn-pane-mode[data-surface="standard"] .mn-doc {
  padding: 12px 8px 24px;
  background: transparent;
  border: none;
  box-shadow: none;
}

.mn-fmt-btn:disabled { opacity: 0.34; cursor: default; pointer-events: none; }
/* Row ellipsis button */
.mn-tree-more {
  opacity: 0;
  border: none;
  background: transparent;
  color: var(--muted-foreground, var(--ui-text-secondary, inherit));
  border-radius: 5px;
  padding: 0 5px;
  height: 22px;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  flex: none;
  transition: opacity 110ms ease, background 110ms ease, color 110ms ease;
}
.mn-tree-row:hover .mn-tree-more,
.mn-tree-row:focus-within .mn-tree-more { opacity: 0.85; }
.mn-tree-more:hover {
  opacity: 1 !important;
  background: var(--ui-bg-hover, rgba(140,160,210,0.16));
  color: var(--foreground, var(--ui-text-primary, inherit));
}

/* Recent list scroll & resize grip */
.mn-recent-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
}
.mn-recent-grip {
  height: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: ns-resize;
  user-select: none;
  margin: 2px 0 4px;
}
.mn-recent-grip span {
  width: 28px;
  height: 3px;
  border-radius: 999px;
  background: var(--border, rgba(160,180,220,0.22));
  transition: background 120ms ease, width 120ms ease;
}
.mn-recent-grip:hover span {
  width: 44px;
  background: var(--primary, var(--ui-accent, currentColor));
}

/* Sidebar footer & Trash */
.mn-sidebar-foot {
  padding: 8px 10px;
  border-top: 1px solid var(--border, var(--ui-stroke-primary, rgba(140,160,210,0.14)));
}
.mn-trash-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted-foreground, var(--ui-text-secondary, inherit));
  font-size: 12.5px;
  cursor: pointer;
}
.mn-trash-btn:hover,
.mn-trash-btn.mn-active {
  background: var(--ui-bg-hover, rgba(140,160,210,0.12));
  color: var(--foreground, var(--ui-text-primary, inherit));
}
.mn-trash-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px;
  border-radius: 7px;
}
.mn-trash-row:hover { background: var(--ui-bg-hover, rgba(140,160,210,0.1)); }

/* Floating Context Menu */
.mn-ctx-menu {
  position: fixed;
  z-index: 9999;
  min-width: 210px;
  max-width: 260px;
  padding: 6px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--popover, var(--card, #0f1420)) 92%, transparent);
  backdrop-filter: blur(22px) saturate(140%);
  -webkit-backdrop-filter: blur(22px) saturate(140%);
  border: 1px solid var(--border, rgba(255,255,255,0.12));
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.48), 0 1px 0 rgba(255, 255, 255, 0.08) inset;
  color: var(--foreground, var(--ui-text-primary, #eef2ff));
}
.mn-ctx-head {
  padding: 6px 10px 8px;
  border-bottom: 1px solid var(--border, rgba(255,255,255,0.08));
  margin-bottom: 4px;
}
.mn-ctx-title {
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mn-ctx-meta {
  font-size: 11px;
  color: var(--muted-foreground, var(--ui-text-secondary, inherit));
  opacity: 0.78;
}
.mn-ctx-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
.mn-ctx-item:hover {
  background: color-mix(in srgb, var(--primary, var(--ui-accent, #5b8cff)) 18%, transparent);
}
.mn-ctx-item.mn-tone-accent { color: var(--primary, var(--ui-accent, inherit)); font-weight: 500; }
.mn-ctx-item.mn-tone-danger { color: #f87171; }
.mn-ctx-item.mn-tone-danger:hover { background: rgba(248, 113, 113, 0.16); }
.mn-ctx-divider {
  height: 1px;
  margin: 4px 6px;
  background: var(--border, rgba(255,255,255,0.08));
}
.mn-ctx-kbd {
  font-family: inherit;
  font-size: 10.5px;
  opacity: 0.65;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border, rgba(255,255,255,0.14));
}

/* Action Modals */
.mn-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9998;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(4, 7, 16, 0.58);
  backdrop-filter: blur(6px);
  padding: 20px;
}
.mn-modal {
  width: min(440px, 100%);
  border-radius: 14px;
  background: color-mix(in srgb, var(--popover, var(--card, #111626)) 96%, transparent);
  border: 1px solid var(--border, rgba(255,255,255,0.12));
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  color: var(--foreground, var(--ui-text-primary, inherit));
  overflow: hidden;
}
.mn-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border, rgba(255,255,255,0.08));
}
.mn-modal-head h3 { margin: 0; font-size: 14px; font-weight: 600; }
.mn-modal-body { padding: 14px 16px 16px; }
.mn-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.mn-danger-btn { color: #f87171 !important; border-color: rgba(248, 113, 113, 0.35) !important; }
.mn-danger-btn:hover { background: rgba(248, 113, 113, 0.16) !important; }

.mn-move-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 300px;
  overflow-y: auto;
}
.mn-move-item {
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.mn-move-item:hover { background: var(--ui-bg-hover, rgba(140,160,210,0.14)); }
.mn-move-item.mn-active {
  border-color: var(--primary, var(--ui-accent, currentColor));
  background: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 16%, transparent);
}

.mn-color-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.mn-color-choice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--border, rgba(255,255,255,0.1));
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.mn-color-choice:hover,
.mn-color-choice.mn-active {
  border-color: var(--primary, var(--ui-accent, currentColor));
  background: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 14%, transparent);
}
.mn-color-swatch {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  flex: none;
}
.mn-color-swatch[data-color="blue"] { background: #60a5fa; }
.mn-color-swatch[data-color="green"] { background: #34d399; }
.mn-color-swatch[data-color="purple"] { background: #a78bfa; }
.mn-color-swatch[data-color="orange"] { background: #fb923c; }
.mn-color-swatch[data-color="pink"] { background: #f472b6; }
.mn-color-swatch[data-color="gray"] { background: #94a3b8; }

.mn-share-active { display: flex; flex-direction: column; gap: 10px; }

/* Storage Settings Modal */
.mn-settings-form { display: flex; flex-direction: column; gap: 12px; }
.mn-settings-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  background: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 28%, transparent);
}
.mn-mode-choices { display: flex; flex-direction: column; gap: 6px; }
.mn-mode-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(255,255,255,0.1));
  cursor: pointer;
}
.mn-mode-card.mn-active {
  border-color: var(--primary, var(--ui-accent, currentColor));
  background: color-mix(in srgb, var(--primary, var(--ui-accent, currentColor)) 12%, transparent);
}
.mn-mode-card input { margin-top: 3px; }
.mn-mode-title { font-size: 13px; font-weight: 600; }
.mn-mode-desc { font-size: 11.5px; color: var(--muted-foreground, var(--ui-text-secondary, inherit)); opacity: 0.82; }
.mn-settings-path {
  font-size: 11.5px;
  color: var(--muted-foreground, var(--ui-text-secondary, inherit));
  word-break: break-all;
}
.mn-remote-fields { display: flex; flex-direction: column; gap: 8px; }
.mn-field-label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.mn-field-label .mn-input { width: 100%; }
select.mn-input option {
  background: var(--popover, var(--card, #111626));
  color: var(--foreground, var(--ui-text-primary, #eef2ff));
}
.mn-custom-select { position: relative; }
.mn-select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: pointer;
}
.mn-select-popover {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 40;
  padding: 5px;
  border-radius: 10px;
  background: var(--popover, var(--card, #101628));
  border: 1px solid var(--border, rgba(160, 185, 240, 0.24));
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mn-select-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--foreground, var(--ui-text-primary, #eef2ff));
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
.mn-select-option:hover {
  background: color-mix(in srgb, var(--primary, var(--ui-accent, #5b8cff)) 18%, transparent);
}
.mn-select-option.mn-active {
  background: color-mix(in srgb, var(--primary, var(--ui-accent, #5b8cff)) 24%, transparent);
  font-weight: 600;
}

/* Comments Drawer */
.mn-doc-body-row {
  flex: 1;
  min-height: 0;
  display: flex;
}
.mn-comments-drawer {
  width: 286px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border, rgba(255,255,255,0.1));
  background: color-mix(in srgb, var(--card, #0e1320) 72%, transparent);
  backdrop-filter: blur(18px);
}
.mn-comments-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  border-bottom: 1px solid var(--border, rgba(255,255,255,0.08));
}
.mn-comments-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mn-comment-card {
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(255,255,255,0.08));
  background: color-mix(in srgb, var(--background, #0a0e18) 55%, transparent);
}
.mn-comment-meta {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  margin-bottom: 4px;
  color: var(--muted-foreground, var(--ui-text-secondary, inherit));
}
.mn-comment-meta strong { color: var(--foreground, var(--ui-text-primary, inherit)); }
.mn-comment-body { margin: 0; font-size: 12.5px; line-height: 1.45; white-space: pre-wrap; }
.mn-comment-form {
  padding: 10px 12px;
  border-top: 1px solid var(--border, rgba(255,255,255,0.08));
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mn-comment-input { width: 100%; resize: vertical; min-height: 64px; font-family: inherit; }

/* Clean Print / PDF stylesheet */
@media print {
  .mn-sidebar,
  .mn-action-bar,
  .mn-toolbar,
  .mn-find-bar,
  .mn-comments-drawer,
  .mn-meta-row,
  .mn-sheet-edge,
  .mn-ctx-menu,
  .mn-modal-backdrop {
    display: none !important;
  }
  .mn-root,
  .mn-main,
  .mn-editor-shell,
  .mn-doc-body-row,
  .mn-doc-scroll {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    background: #ffffff !important;
    color: #111827 !important;
  }
  .mn-doc {
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border: none !important;
    box-shadow: none !important;
    background: #ffffff !important;
    color: #111827 !important;
  }
}
`;
