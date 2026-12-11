import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { pathLabel } from './tree';
import type { NoteItem, NoteKind } from './types';

interface Props {
  items: NoteItem[];
  pages: NoteItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onOpenSettings?: () => void;
}

const PANE_RECENT_HEIGHT_KEY = 'mercury-notes.pane.recent.height.v1';
const PANE_RECENT_DEFAULT = 98; // ~3 rows

function readPaneRecentHeight(): number {
  try {
    const n = Number(localStorage.getItem(PANE_RECENT_HEIGHT_KEY));
    return Number.isFinite(n) && n >= 44 && n <= 360 ? n : PANE_RECENT_DEFAULT;
  } catch {
    return PANE_RECENT_DEFAULT;
  }
}

function PickerIcon({ kind, color }: { kind: NoteKind; color?: string }) {
  if (kind === 'notebook') {
    return (
      <svg className="mn-tree-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M5 4h11a3 3 0 0 1 3 3v13H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
        <path d="M8 4v16" />
      </svg>
    );
  }
  if (kind === 'section') {
    return (
      <span className="mn-folder-glyph" data-color={color || 'gray'} aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
      </span>
    );
  }
  return (
    <svg className="mn-tree-icon mn-page-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

export function PagePicker({ items, pages, selectedId, onSelect, onRefresh, onOpenSettings }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [recentOpen, setRecentOpen] = useState(true);
  const [notebooksOpen, setNotebooksOpen] = useState(true);
  const [recentHeight, setRecentHeight] = useState<number>(readPaneRecentHeight);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedPage = useMemo(() => pages.find(p => p.id === selectedId) ?? null, [pages, selectedId]);
  const selectedLabel = selectedPage ? pathLabel(items, selectedPage.id, ' › ') : 'Select a page…';

  const pinnedPages = useMemo(() => pages.filter(p => p.pinned), [pages]);
  const recentPages = useMemo(
    () => [...pages].sort((a, b) => (b.editedAt || 0) - (a.editedAt || 0)).slice(0, 20),
    [pages],
  );

  const descendantCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const byId = new Map(items.map(i => [i.id, i]));
    for (const p of pages) {
      let cur = p.parentId;
      let guard = 0;
      while (cur && guard++ < 32) {
        counts.set(cur, (counts.get(cur) ?? 0) + 1);
        cur = byId.get(cur)?.parentId ?? null;
      }
    }
    return counts;
  }, [items, pages]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pages
      .map(p => {
        const parentPath = pathLabel(items, p.parentId, ' › ');
        const fullPath = parentPath ? `${parentPath} › ${p.title}` : p.title;
        return { page: p, parentPath: parentPath || 'Unfiled', fullPath };
      })
      .filter(
        e =>
          e.page.title.toLowerCase().includes(q) ||
          e.fullPath.toLowerCase().includes(q) ||
          e.page.tags.some(t => t.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.fullPath.localeCompare(b.fullPath));
  }, [items, pages, query]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 0);
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (id: string) => {
    onSelect(id);
    setOpen(false);
    setQuery('');
  };

  const startRecentResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    const startY = event.clientY;
    const startH = recentHeight;
    target.setPointerCapture(event.pointerId);
    let current = startH;
    const onMove = (e: PointerEvent) => {
      current = Math.round(Math.max(44, Math.min(360, startH + (e.clientY - startY))));
      setRecentHeight(current);
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      try {
        localStorage.setItem(PANE_RECENT_HEIGHT_KEY, String(current));
      } catch {
        // ignore
      }
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const renderTree = (parentId: string | null, depth: number) => {
    const children = items.filter(it => it.parentId === parentId);
    if (!children.length) return null;
    return (
      <div className={depth > 0 ? 'mn-tree-children' : undefined}>
        {children.map(item => {
          const isFolder = item.kind !== 'page';
          const isOpen = !!expanded[item.id];
          const count = isFolder ? descendantCounts.get(item.id) ?? 0 : 0;
          return (
            <div key={item.id}>
              <div
                className={`mn-tree-row${item.kind === 'notebook' ? ' mn-notebook-row' : ''}${item.id === selectedId ? ' mn-active' : ''}`}
                onClick={() => {
                  if (item.kind === 'page') {
                    choose(item.id);
                  } else {
                    setExpanded(prev => ({ ...prev, [item.id]: !prev[item.id] }));
                  }
                }}
              >
                <span className="mn-tree-caret">{isFolder ? (isOpen ? '▾' : '▸') : ''}</span>
                <PickerIcon kind={item.kind} color={item.color} />
                <span className="mn-tree-title" title={item.title}>{item.title}</span>
                {isFolder && !isOpen && count > 0 && <span className="mn-tree-count">{count}</span>}
              </div>
              {isFolder && isOpen && renderTree(item.id, depth + 1)}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="mn-pane-bar" ref={wrapRef}>
      <button
        type="button"
        className="mn-picker-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(v => !v)}
        title={selectedLabel}
      >
        <span className="mn-picker-label">{selectedLabel}</span>
        <span className="mn-picker-caret" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>

      <button type="button" className="mn-icon-btn" title="Refresh notebooks" aria-label="Refresh notebooks" onClick={onRefresh}>
        ↻
      </button>
      {onOpenSettings && (
        <button type="button" className="mn-icon-btn" title="Storage & Connection Settings" aria-label="Storage & Connection Settings" onClick={onOpenSettings}>
          ⚙
        </button>
      )}

      {open && (
        <div className="mn-picker-popover" role="dialog" aria-label="Switch page">
          <div className="mn-picker-search-wrap">
            <input
              ref={inputRef}
              className="mn-input mn-picker-search"
              placeholder="Search pages, notebooks, tags…"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query.trim() && <span className="mn-picker-count">{searchResults.length}</span>}
          </div>

          <div className="mn-picker-list">
            {query.trim() ? (
              searchResults.length === 0 ? (
                <div className="mn-picker-empty">No matching pages</div>
              ) : (
                searchResults.map(entry => (
                  <button
                    key={entry.page.id}
                    type="button"
                    className={`mn-picker-item${entry.page.id === selectedId ? ' mn-selected' : ''}`}
                    onClick={() => choose(entry.page.id)}
                  >
                    <span className="mn-picker-item-title">
                      {entry.page.pinned && <span className="mn-pin-dot" title="Pinned" />}
                      {entry.page.title}
                    </span>
                    <span className="mn-picker-item-path">{entry.parentPath}</span>
                  </button>
                ))
              )
            ) : (
              <>
                {pinnedPages.length > 0 && (
                  <div className="mn-tree-group">
                    <div
                      className="mn-tree-kicker mn-section-head"
                      onClick={() => setPinnedOpen(v => !v)}
                    >
                      <span className="mn-tree-caret">{pinnedOpen ? '▾' : '▸'}</span>
                      <span className="mn-section-label">PINNED</span>
                      <span className="mn-tree-count">{pinnedPages.length}</span>
                    </div>
                    {pinnedOpen &&
                      pinnedPages.map(p => (
                        <div
                          key={`pane-pin-${p.id}`}
                          className={`mn-tree-row${p.id === selectedId ? ' mn-active' : ''}`}
                          onClick={() => choose(p.id)}
                        >
                          <span className="mn-pin-dot" />
                          <span className="mn-tree-title" title={pathLabel(items, p.id)}>
                            {p.title}
                          </span>
                        </div>
                      ))}
                  </div>
                )}

                <div className="mn-tree-group">
                  <div
                    className="mn-tree-kicker mn-section-head"
                    onClick={() => setRecentOpen(v => !v)}
                  >
                    <span className="mn-tree-caret">{recentOpen ? '▾' : '▸'}</span>
                    <span className="mn-section-label">RECENT</span>
                    <span className="mn-tree-count">{recentPages.length}</span>
                  </div>
                  {recentOpen && (
                    <>
                      <div className="mn-recent-scroll" style={{ maxHeight: `${recentHeight}px` }}>
                        {recentPages.length === 0 ? (
                          <div className="mn-picker-empty">No recent pages</div>
                        ) : (
                          recentPages.map(p => (
                            <div
                              key={`pane-rec-${p.id}`}
                              className={`mn-tree-row${p.id === selectedId ? ' mn-active' : ''}`}
                              onClick={() => choose(p.id)}
                            >
                              <PickerIcon kind="page" />
                              <span className="mn-tree-title" title={pathLabel(items, p.id)}>
                                {p.title}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                      <div
                        className="mn-recent-grip"
                        role="separator"
                        aria-orientation="horizontal"
                        title="Drag to resize Recent list (double-click to reset)"
                        onPointerDown={startRecentResize}
                        onDoubleClick={() => {
                          setRecentHeight(PANE_RECENT_DEFAULT);
                          try {
                            localStorage.setItem(PANE_RECENT_HEIGHT_KEY, String(PANE_RECENT_DEFAULT));
                          } catch {
                            // ignore
                          }
                        }}
                      >
                        <span />
                      </div>
                    </>
                  )}
                </div>

                <div className="mn-tree-group">
                  <div
                    className="mn-tree-kicker mn-section-head"
                    onClick={() => setNotebooksOpen(v => !v)}
                  >
                    <span className="mn-tree-caret">{notebooksOpen ? '▾' : '▸'}</span>
                    <span className="mn-section-label">NOTEBOOKS</span>
                    <span className="mn-tree-count">{items.filter(i => i.kind === 'notebook').length}</span>
                  </div>
                  {notebooksOpen && renderTree(null, 0)}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
