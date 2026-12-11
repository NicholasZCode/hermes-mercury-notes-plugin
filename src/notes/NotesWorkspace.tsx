import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Editor } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import { host, useValue, type Atom, type PluginContext } from '@hermes/plugin-sdk';
import { NotesApi, type NotesStatus } from '../api-adapter';
import { notesExtensions } from './editor-schema';
import { NoteConnection, bytesToBase64, type SyncStatus } from './client';
import { EditorToolbar } from './EditorToolbar';
import { FindReplaceBar } from './FindReplaceBar';
import { PagePicker } from './PagePicker';
import { ActionModal, ColorPickerModal, RowContextMenu, ShareLinkModal, StorageSettingsModal, type RowMenuAction } from './RowMenu';
import { useSheetWidth } from './sheet-width';
import { downloadNote, markdown } from './export';
import { exportItemAsMarkdown, exportItemAsZip } from './zip';
import { itemPath, liveItems, pathLabel } from './tree';
import type { NoteComment, NoteItem, NoteKind } from './types';

interface WorkspaceProps {
  ctx: PluginContext;
  api: NotesApi;
  mode: 'full' | 'pane';
  selectedPageAtom: Atom<string>;
}

const MAX_ATTACHMENT_BYTES = 16 * 1024 * 1024;
const EXPANDED_KEY = 'mercury-notes.expanded.v1';
const SIDEBAR_WIDTH_KEY = 'mercury-notes.sidebar.width';
const SURFACE_KEY = 'mercury-notes.surface.v1';
const FORMAT_OPEN_KEY = 'mercury-notes.format.open.v2';
const SECTION_ORDER_KEY = 'mercury-notes.sections.order.v1';
const SECTION_OPEN_KEY = 'mercury-notes.sections.open.v1';
const ITEM_ORDER_KEY = 'mercury-notes.order.v1';
const RECENT_HEIGHT_KEY = 'mercury-notes.recent.height';
const RECENT_DEFAULT_HEIGHT = 156;
const SIDEBAR_DEFAULT = 252;
const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 480;

function readRecentHeight(): number {
  try {
    const n = Number(localStorage.getItem(RECENT_HEIGHT_KEY));
    return Number.isFinite(n) && n >= 64 && n <= 440 ? n : RECENT_DEFAULT_HEIGHT;
  } catch {
    return RECENT_DEFAULT_HEIGHT;
  }
}

type DropPosition = 'before' | 'after' | 'inside';
type ItemOrderMap = Record<string, string[]>;

function readItemOrder(): ItemOrderMap {
  try {
    const raw = localStorage.getItem(ITEM_ORDER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ItemOrderMap) : {};
  } catch {
    return {};
  }
}

function parentOrderKey(parentId: string | null): string {
  return parentId ?? '__root__';
}

function sortByOrder<T extends { id: string }>(items: T[], orderIds: string[] | undefined): T[] {
  if (!orderIds || orderIds.length === 0) return items;
  const rank = new Map(orderIds.map((id, idx) => [id, idx]));
  return [...items].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

type SidebarSectionId = 'recent' | 'pinned' | 'notebooks';
const DEFAULT_SECTION_ORDER: SidebarSectionId[] = ['recent', 'pinned', 'notebooks'];

function readSectionOrder(): SidebarSectionId[] {
  try {
    const raw = localStorage.getItem(SECTION_ORDER_KEY);
    if (!raw) return DEFAULT_SECTION_ORDER;
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      DEFAULT_SECTION_ORDER.every(id => parsed.includes(id))
    ) {
      return parsed as SidebarSectionId[];
    }
    return DEFAULT_SECTION_ORDER;
  } catch {
    return DEFAULT_SECTION_ORDER;
  }
}

function readSectionOpen(): Record<SidebarSectionId, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_OPEN_KEY);
    if (!raw) return { recent: true, pinned: true, notebooks: true };
    const parsed = JSON.parse(raw);
    return {
      recent: parsed?.recent !== false,
      pinned: parsed?.pinned !== false,
      notebooks: parsed?.notebooks !== false,
    };
  } catch {
    return { recent: true, pinned: true, notebooks: true };
  }
}

function readExpanded(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readSidebarWidth(): number {
  try {
    const n = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    return Number.isFinite(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX ? n : SIDEBAR_DEFAULT;
  } catch {
    return SIDEBAR_DEFAULT;
  }
}

function readSurface(): 'space' | 'standard' {
  try {
    return localStorage.getItem(SURFACE_KEY) === 'standard' ? 'standard' : 'space';
  } catch {
    return 'space';
  }
}

function readFormatOpen(): boolean {
  try {
    return localStorage.getItem(FORMAT_OPEN_KEY) !== 'false';
  } catch {
    return true;
  }
}

function rewriteAssetSrc(src: string): string {
  if (src.startsWith('/api/notes/assets/')) {
    return `/api/plugins/mercury-notes/assets/${src.slice('/api/notes/assets/'.length)}`;
  }
  return src;
}

function TreeIcon({ kind, color }: { kind: NoteKind; color?: string }) {
  if (kind === 'notebook') {
    return (
      <svg className="mn-svg-icon mn-icon-notebook" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  if (kind === 'section') {
    return (
      <span className="mn-folder-icon" data-color={color || 'blue'} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      </span>
    );
  }
  return (
    <svg className="mn-svg-icon mn-icon-page" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

export function NotesWorkspace({ ctx, api, mode, selectedPageAtom }: WorkspaceProps) {
  const selectedId = useValue(selectedPageAtom);
  const [statusInfo, setStatusInfo] = useState<NotesStatus | null>(null);
  const [items, setItems] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(readExpanded);
  const [itemOrder, setItemOrder] = useState<ItemOrderMap>(readItemOrder);
  const [sectionOrder, setSectionOrder] = useState<SidebarSectionId[]>(readSectionOrder);
  const [sectionOpen, setSectionOpen] = useState<Record<SidebarSectionId, boolean>>(readSectionOpen);
  const [dragSection, setDragSection] = useState<SidebarSectionId | null>(null);
  const [dropSection, setDropSection] = useState<SidebarSectionId | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(readSidebarWidth);
  const [recentHeight, setRecentHeight] = useState<number>(readRecentHeight);
  const [focusMode, setFocusMode] = useState(false);
  const [trashView, setTrashView] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState<{ item: NoteItem; at: { x: number; y: number } } | null>(null);
  const [modal, setModal] = useState<
    | { mode: 'rename'; item: NoteItem }
    | { mode: 'move'; item: NoteItem }
    | { mode: 'color'; item: NoteItem }
    | { mode: 'delete'; item: NoteItem }
    | null
  >(null);
  const [modalValue, setModalValue] = useState('');
  const [surface, setSurface] = useState<'space' | 'standard'>(readSurface);
  const [creating, setCreating] = useState<{ kind: NoteKind; parentId: string | null } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: DropPosition } | null>(null);

  const startRecentResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    const startY = event.clientY;
    const startH = recentHeight;
    target.setPointerCapture(event.pointerId);
    let current = startH;
    const onMove = (e: PointerEvent) => {
      current = Math.round(Math.max(64, Math.min(440, startH + (e.clientY - startY))));
      setRecentHeight(current);
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      try {
        localStorage.setItem(RECENT_HEIGHT_KEY, String(current));
      } catch {
        // ignore
      }
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const saveItemOrder = useCallback((updater: (prev: ItemOrderMap) => ItemOrderMap) => {
    setItemOrder(prev => {
      const next = updater(prev);
      try {
        localStorage.setItem(ITEM_ORDER_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const visibleItems = useMemo(() => liveItems(items), [items]);
  const trashedItems = useMemo(() => items.filter(i => i.deletedAt !== null), [items]);
  const pages = useMemo(() => visibleItems.filter(i => i.kind === 'page'), [visibleItems]);
  const pinnedPages = useMemo(
    () => sortByOrder(pages.filter(p => p.pinned), itemOrder['__pinned__']),
    [pages, itemOrder],
  );
  const recentPages = useMemo(
    () => [...pages].sort((a, b) => (b.editedAt || 0) - (a.editedAt || 0)).slice(0, 20),
    [pages],
  );

  const toggleSectionOpen = (id: SidebarSectionId) => {
    setSectionOpen(prev => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(SECTION_OPEN_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const reorderSection = (from: SidebarSectionId, to: SidebarSectionId) => {
    if (from === to) return;
    setSectionOrder(prev => {
      const next = prev.filter(x => x !== from);
      const targetIdx = next.indexOf(to);
      if (targetIdx === -1) return prev;
      next.splice(targetIdx, 0, from);
      try {
        localStorage.setItem(SECTION_ORDER_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const descendantPageCounts = useMemo(() => {
    const childrenByParent = new Map<string, NoteItem[]>();
    for (const it of visibleItems) {
      if (it.parentId) {
        const list = childrenByParent.get(it.parentId) ?? [];
        list.push(it);
        childrenByParent.set(it.parentId, list);
      }
    }
    const memo = new Map<string, number>();
    const count = (id: string, depth = 0): number => {
      if (depth > 50) return 0;
      const hit = memo.get(id);
      if (hit !== undefined) return hit;
      let total = 0;
      for (const ch of childrenByParent.get(id) ?? []) {
        total += ch.kind === 'page' ? 1 : count(ch.id, depth + 1);
      }
      memo.set(id, total);
      return total;
    };
    for (const it of visibleItems) if (it.kind !== 'page') count(it.id);
    return memo;
  }, [visibleItems]);

  const setExpandedPersist = useCallback((updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
    setExpandedIds(prev => {
      const next = updater(prev);
      try {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleSurface = () => {
    setSurface(prev => {
      const next = prev === 'space' ? 'standard' : 'space';
      try {
        localStorage.setItem(SURFACE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const startSidebarResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    const startX = event.clientX;
    const startW = sidebarWidth;
    target.setPointerCapture(event.pointerId);
    let current = startW;
    const onMove = (e: PointerEvent) => {
      current = Math.round(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, startW + (e.clientX - startX))));
      setSidebarWidth(current);
    };
    const onUp = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      try {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(current));
      } catch {
        // ignore
      }
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return visibleItems;
    return visibleItems.filter(
      it =>
        it.title.toLowerCase().includes(q) ||
        pathLabel(visibleItems, it.id).toLowerCase().includes(q) ||
        it.tags.some(t => t.toLowerCase().includes(q)),
    );
  }, [visibleItems, search]);

  const refreshTree = useCallback(async () => {
    try {
      const res = await api.tree();
      const list = res.items ?? [];
      setItems(list);
      setError('');
      setLoading(false);
      const current = selectedPageAtom.get();
      const alive = liveItems(list);
      if (!current || !alive.some(i => i.id === current && i.kind === 'page')) {
        const firstPage = alive.find(i => i.kind === 'page');
        if (firstPage) selectedPageAtom.set(firstPage.id);
      }
      return true;
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : 'Cannot reach Mercury Notes.');
      try {
        setStatusInfo(await api.status());
      } catch {
        // ignore secondary probe error
      }
      return false;
    }
  }, [api, selectedPageAtom]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      if (!alive) return;
      const ok = await refreshTree();
      if (alive && ok) timer = setTimeout(() => void poll(), 4000);
    };
    void poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [refreshTree]);

  const selectedPage = useMemo(
    () => visibleItems.find(i => i.id === selectedId && i.kind === 'page') ?? null,
    [visibleItems, selectedId],
  );

  const selectPageAndReveal = useCallback(
    (pageId: string) => {
      selectedPageAtom.set(pageId);
      const ancestors = itemPath(visibleItems, pageId).slice(0, -1);
      if (ancestors.length) {
        setExpandedPersist(prev => {
          const next = { ...prev };
          for (const a of ancestors) next[a.id] = true;
          return next;
        });
      }
    },
    [selectedPageAtom, visibleItems, setExpandedPersist],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creating || !newTitle.trim()) return;
    try {
      const res = (await api.mutate({
        operationId: crypto.randomUUID(),
        action: 'create',
        kind: creating.kind,
        parentId: creating.parentId,
        title: newTitle.trim(),
      })) as unknown as { item?: NoteItem; id?: string };
      const createdId = res?.item?.id ?? res?.id;
      if (creating.parentId) {
        setExpandedPersist(prev => ({ ...prev, [creating.parentId!]: true }));
      }
      setCreating(null);
      setNewTitle('');
      await refreshTree();
      if (creating.kind === 'page' && createdId) {
        selectedPageAtom.set(createdId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create item.');
    }
  };

  const canMoveInto = (dragged: NoteItem, target: NoteItem): boolean => {
    if (dragged.id === target.id || dragged.parentId === target.id) return false;
    if (target.kind === 'page') return false;
    if (dragged.kind === 'notebook') return false;
    if (dragged.kind === 'page' && target.kind === 'notebook') return false;
    const targetPath = itemPath(visibleItems, target.id);
    if (targetPath.some(ancestor => ancestor.id === dragged.id)) return false;
    return true;
  };

  const canReorderBeside = (dragged: NoteItem, target: NoteItem): boolean => {
    if (dragged.id === target.id) return false;
    if (dragged.kind === 'notebook') return target.kind === 'notebook';
    if (target.kind === 'notebook') return false;
    if (dragged.kind === 'page' && target.parentId === null) return false;
    // Prevent placing a section beside a descendant of itself
    if (target.parentId) {
      const parentPath = itemPath(visibleItems, target.parentId);
      if (parentPath.some(a => a.id === dragged.id)) return false;
    }
    return true;
  };

  const computeDropPos = (e: DragEvent, dragged: NoteItem, target: NoteItem): DropPosition | null => {
    const insideOk = canMoveInto(dragged, target);
    const besideOk = canReorderBeside(dragged, target);
    if (!insideOk && !besideOk) return null;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    if (insideOk && besideOk) {
      if (ratio < 0.28) return 'before';
      if (ratio > 0.72) return 'after';
      return 'inside';
    }
    if (insideOk) return 'inside';
    return ratio < 0.5 ? 'before' : 'after';
  };

  const placeInOrder = (parentKey: string, siblingIds: string[], draggedId: string, targetId: string, pos: 'before' | 'after') => {
    saveItemOrder(prev => {
      const base = sortByOrder(
        siblingIds.map(id => ({ id })),
        prev[parentKey],
      )
        .map(x => x.id)
        .filter(id => id !== draggedId);
      const idx = base.indexOf(targetId);
      const insertAt = idx === -1 ? base.length : pos === 'before' ? idx : idx + 1;
      base.splice(insertAt, 0, draggedId);
      return { ...prev, [parentKey]: base };
    });
  };

  const handleDropOnItem = async (e: DragEvent, target: NoteItem) => {
    e.preventDefault();
    const currentPos = dropTarget?.id === target.id ? dropTarget.pos : null;
    setDropTarget(null);
    const draggedId = dragId || e.dataTransfer.getData('text/plain');
    setDragId(null);
    if (!draggedId || draggedId === target.id) return;
    const dragged = visibleItems.find(it => it.id === draggedId);
    if (!dragged) return;
    const pos = currentPos ?? computeDropPos(e, dragged, target);
    if (!pos) return;

    if (pos === 'inside') {
      if (!canMoveInto(dragged, target)) return;
      try {
        await api.mutate({
          operationId: crypto.randomUUID(),
          action: 'update',
          id: dragged.id,
          expectedRevision: dragged.revision,
          parentId: target.id,
        });
        setExpandedPersist(prev => ({ ...prev, [target.id]: true }));
        (host ?? ctx.host)?.notify({ kind: 'success', message: `Moved "${dragged.title}" into "${target.title}".` });
        await refreshTree();
      } catch (err) {
        (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'Move failed.' });
      }
      return;
    }

    // Reorder before/after target (and reparent on Mercury VPS if parent differs)
    if (!canReorderBeside(dragged, target)) return;
    const destParentId = target.parentId;
    const siblings = visibleItems.filter(it => it.parentId === destParentId).map(it => it.id);
    if (dragged.parentId !== destParentId && destParentId !== null) {
      try {
        await api.mutate({
          operationId: crypto.randomUUID(),
          action: 'update',
          id: dragged.id,
          expectedRevision: dragged.revision,
          parentId: destParentId,
        });
        placeInOrder(parentOrderKey(destParentId), [...siblings, dragged.id], dragged.id, target.id, pos);
        await refreshTree();
      } catch (err) {
        (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'Move failed.' });
      }
    } else {
      placeInOrder(parentOrderKey(destParentId), siblings, dragged.id, target.id, pos);
    }
  };

  const runRowMutation = async (command: Record<string, unknown>, successMsg?: string) => {
    try {
      const res = (await api.mutate({ operationId: crypto.randomUUID(), ...command })) as unknown as {
        id?: string;
        item?: NoteItem;
      };
      setModal(null);
      await refreshTree();
      if (command.action === 'duplicate') {
        const dupId = res?.item?.id ?? res?.id;
        if (dupId) selectPageAndReveal(dupId);
      }
      if (successMsg) (host ?? ctx.host)?.notify({ kind: 'success', message: successMsg });
    } catch (err) {
      (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'Action failed.' });
    }
  };

  const openRowMenu = (item: NoteItem, x: number, y: number) => {
    setRowMenu({ item, at: { x, y } });
  };

  const buildMenuActions = (item: NoteItem): RowMenuAction[] => {
    const actions: RowMenuAction[] = [];
    if (item.kind !== 'page') {
      if (item.kind === 'section') {
        actions.push({
          key: 'new-page',
          label: 'New page',
          tone: 'accent',
          run: () => {
            setExpandedPersist(prev => ({ ...prev, [item.id]: true }));
            setCreating({ kind: 'page', parentId: item.id });
            setNewTitle('');
          },
        });
      }
      actions.push({
        key: 'new-folder',
        label: 'New folder',
        run: () => {
          setExpandedPersist(prev => ({ ...prev, [item.id]: true }));
          setCreating({ kind: 'section', parentId: item.id });
          setNewTitle('');
        },
      });
      actions.push({ key: 'gap-1', gap: true });
    }

    actions.push({
      key: 'rename',
      label: 'Rename',
      kbd: 'F2',
      run: () => {
        setModalValue(item.title);
        setModal({ mode: 'rename', item });
      },
    });

    if (item.kind === 'page') {
      actions.push({
        key: 'pin',
        label: item.pinned ? 'Unpin page' : 'Pin page',
        run: () =>
          void runRowMutation(
            { action: 'update', id: item.id, expectedRevision: item.revision, pinned: !item.pinned },
            item.pinned ? 'Unpinned page.' : 'Pinned page.',
          ),
      });
      actions.push({
        key: 'duplicate',
        label: 'Duplicate',
        run: () =>
          void runRowMutation(
            { action: 'duplicate', id: item.id, expectedRevision: item.revision },
            `Duplicated "${item.title}".`,
          ),
      });
    }

    if (item.kind !== 'notebook') {
      actions.push({
        key: 'move',
        label: 'Move to…',
        run: () => {
          setModalValue(item.parentId ?? '');
          setModal({ mode: 'move', item });
        },
      });
    }

    if (item.kind === 'section') {
      actions.push({
        key: 'color',
        label: 'Folder color',
        run: () => setModal({ mode: 'color', item }),
      });
    }

    actions.push({ key: 'gap-2', gap: true });
    actions.push({
      key: 'export-md',
      label: 'Export as Markdown',
      run: () =>
        void exportItemAsMarkdown(api, item, visibleItems).catch(err =>
          (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'Export failed.' }),
        ),
    });
    actions.push({
      key: 'export-zip',
      label: 'Export as ZIP',
      run: () =>
        void exportItemAsZip(api, item, visibleItems).catch(err =>
          (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'ZIP export failed.' }),
        ),
    });

    actions.push({ key: 'gap-3', gap: true });
    actions.push({
      key: 'trash',
      label: 'Move to Trash',
      tone: 'danger',
      run: () => setModal({ mode: 'delete', item }),
    });
    return actions;
  };

  const renderBranch = (parentId: string | null, depth: number) => {
    const rawChildren = visibleItems.filter(it => it.parentId === parentId);
    const children = sortByOrder(rawChildren, itemOrder[parentOrderKey(parentId)]);
    if (!children.length) return null;
    return (
      <div className={depth > 0 ? 'mn-tree-children' : undefined}>
        {children.map(item => {
          const isFolder = item.kind !== 'page';
          const isExpanded = !!expandedIds[item.id];
          const dropPos = dropTarget?.id === item.id ? dropTarget.pos : null;
          const count = isFolder ? descendantPageCounts.get(item.id) ?? 0 : 0;
          return (
            <div key={item.id}>
              <div
                className={`mn-tree-row${item.kind === 'notebook' ? ' mn-notebook-row' : ''}${item.id === selectedId ? ' mn-active' : ''}${dragId === item.id ? ' mn-dragging' : ''}`}
                data-drop-pos={dropPos ?? undefined}
                tabIndex={0}
                draggable
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  openRowMenu(item, e.clientX, e.clientY);
                }}
                onKeyDown={e => {
                  if (e.key === 'F2') {
                    e.preventDefault();
                    setModalValue(item.title);
                    setModal({ mode: 'rename', item });
                  }
                }}
                onDragStart={e => {
                  e.stopPropagation();
                  setDragId(item.id);
                  e.dataTransfer.setData('text/plain', item.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setDropTarget(null);
                }}
                onDragOver={e => {
                  if (dragSection) return;
                  const dragged = dragId ? visibleItems.find(x => x.id === dragId) : null;
                  if (!dragged) return;
                  const pos = computeDropPos(e, dragged, item);
                  if (pos) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTarget?.id !== item.id || dropTarget?.pos !== pos) {
                      setDropTarget({ id: item.id, pos });
                    }
                  }
                }}
                onDragLeave={() => {
                  if (dropTarget?.id === item.id) setDropTarget(null);
                }}
                onDrop={e => {
                  if (dragSection) return;
                  e.stopPropagation();
                  void handleDropOnItem(e, item);
                }}
                onClick={() => {
                  if (item.kind === 'page') {
                    selectedPageAtom.set(item.id);
                  } else {
                    setExpandedPersist(prev => ({ ...prev, [item.id]: !prev[item.id] }));
                  }
                }}
              >
                <span className="mn-tree-caret">{isFolder ? (isExpanded ? '▾' : '▸') : ''}</span>
                <TreeIcon kind={item.kind} color={item.color} />
                <span className="mn-tree-title" title={item.title}>
                  {item.title}
                </span>
                {isFolder && !isExpanded && count > 0 && <span className="mn-tree-count">{count}</span>}
                {isFolder && (
                  <button
                    type="button"
                    className="mn-tree-add"
                    title={item.kind === 'notebook' ? 'New folder' : 'New page'}
                    onClick={e => {
                      e.stopPropagation();
                      setCreating({
                        kind: item.kind === 'notebook' ? 'section' : 'page',
                        parentId: item.id,
                      });
                      setNewTitle('');
                    }}
                  >
                    +
                  </button>
                )}
                <button
                  type="button"
                  className="mn-tree-more"
                  title={`Actions for ${item.title}`}
                  aria-label={`Actions for ${item.title}`}
                  onClick={e => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    openRowMenu(item, rect.left, rect.bottom + 2);
                  }}
                >
                  ···
                </button>
              </div>
              {isFolder && isExpanded && renderBranch(item.id, depth + 1)}
            </div>
          );
        })}
      </div>
    );
  };

  const toggleMode = () => {
    if (mode === 'full') {
      (host ?? ctx.host)?.navigate('/');
      (host ?? ctx.host)?.notify({ kind: 'info', message: 'Switched to Chat — use the Mercury Notes pane on the right.' });
    } else {
      (host ?? ctx.host)?.navigate('/mercury-notes');
    }
  };

  if (!loading && error && items.length === 0) {
    return (
      <div className="mn-root mn-empty-state" data-surface={surface}>
        <h3>Mercury Notes — Connection Setup</h3>
        <p className="mn-error-text">{error}</p>
        {statusInfo && !statusInfo.configured && (
          <div className="mn-setup-box">
            <p>Add these 3 entries to your Hermes <code>.env</code> file, then restart the gateway:</p>
            <pre>{`MERCURY_NOTES_URL=https://your-mercury-host\nMERCURY_NOTES_USERNAME=your-username\nMERCURY_NOTES_PASSWORD=your-password`}</pre>
          </div>
        )}
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="mn-tb-accent" onClick={() => void refreshTree()}>
            Retry Connection
          </button>
          <button type="button" className="mn-tb-btn" onClick={() => setSettingsOpen(true)}>
            ⚙ Storage Settings
          </button>
        </div>
        {settingsOpen && (
          <StorageSettingsModal
            api={api}
            onClose={() => setSettingsOpen(false)}
            onSaved={async () => {
              selectedPageAtom.set('');
              await refreshTree();
            }}
            onNotify={(kind, message) => (host ?? ctx.host)?.notify({ kind, message })}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`mn-root${mode === 'pane' ? ' mn-pane-mode' : ' mn-full-mode'}`}
      data-surface={surface}
    >
      {mode === 'full' ? (
        !focusMode && (
        <aside className="mn-sidebar" style={{ width: `${sidebarWidth}px` }} aria-label="Notebooks">
          <div className="mn-sidebar-head">
            <span className="mn-sidebar-kicker">{trashView ? 'TRASH' : 'NOTES'}</span>
            <div className="mn-sidebar-head-actions">
              {trashView ? (
                <button
                  type="button"
                  className="mn-icon-btn"
                  title="Back to Notebooks"
                  onClick={() => setTrashView(false)}
                >
                  ←
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="mn-icon-btn"
                    title="Collapse all folders"
                    onClick={() => setExpandedPersist(() => ({}))}
                  >
                    ⊟
                  </button>
                  <button
                    type="button"
                    className="mn-icon-btn"
                    title="Storage & Connection Settings"
                    onClick={() => setSettingsOpen(true)}
                  >
                    ⚙
                  </button>
                  <button
                    type="button"
                    className="mn-icon-btn"
                    title="New notebook"
                    onClick={() => {
                      setCreating({ kind: 'notebook', parentId: null });
                      setNewTitle('');
                    }}
                  >
                    +
                  </button>
                </>
              )}
            </div>
          </div>

          {!trashView && (
            <input
              className="mn-input mn-search"
              placeholder="Filter notebooks & pages…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          )}

          {creating && !trashView && (
            <form className="mn-create-form" onSubmit={e => void handleCreate(e)}>
              <input
                className="mn-input"
                autoFocus
                placeholder={`New ${creating.kind} title…`}
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setCreating(null);
                }}
              />
              <button type="submit" className="mn-tb-accent">
                Add
              </button>
            </form>
          )}

          <div className="mn-tree-scroll">
            {trashView ? (
              trashedItems.length === 0 ? (
                <p className="mn-muted" style={{ padding: '12px 6px' }}>Trash is empty.</p>
              ) : (
                trashedItems.map(t => (
                  <div key={t.id} className="mn-trash-row">
                    <TreeIcon kind={t.kind} color={t.color} />
                    <span className="mn-tree-title" title={t.title}>{t.title}</span>
                    <button
                      type="button"
                      className="mn-tb-btn"
                      onClick={() =>
                        void runRowMutation(
                          { action: 'restore', id: t.id, expectedRevision: t.revision },
                          `Restored "${t.title}".`,
                        )
                      }
                    >
                      Restore
                    </button>
                  </div>
                ))
              )
            ) : loading ? (
              <p className="mn-muted" style={{ padding: '8px' }}>
                Loading notebooks…
              </p>
            ) : search.trim() ? (
              filteredItems.map(it => (
                <div
                  key={it.id}
                  className={`mn-tree-row${it.id === selectedId ? ' mn-active' : ''}`}
                  onContextMenu={e => {
                    e.preventDefault();
                    e.stopPropagation();
                    openRowMenu(it, e.clientX, e.clientY);
                  }}
                  onClick={() => {
                    if (it.kind === 'page') selectPageAndReveal(it.id);
                  }}
                >
                  <TreeIcon kind={it.kind} color={it.color} />
                  <span className="mn-tree-title">{pathLabel(visibleItems, it.id)}</span>
                </div>
              ))
            ) : (
              <>
                {sectionOrder.map(secId => {
                  const isOpen = sectionOpen[secId];
                  const label = secId === 'recent' ? 'RECENT' : secId === 'pinned' ? 'PINNED' : 'NOTEBOOKS';
                  const count =
                    secId === 'recent'
                      ? recentPages.length
                      : secId === 'pinned'
                        ? pinnedPages.length
                        : visibleItems.filter(i => i.kind === 'notebook').length;
                  return (
                    <div
                      key={secId}
                      className={`mn-tree-group${dropSection === secId ? ' mn-section-drop' : ''}`}
                      onDragOver={e => {
                        if (dragSection && dragSection !== secId) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dropSection !== secId) setDropSection(secId);
                        }
                      }}
                      onDragLeave={() => {
                        if (dropSection === secId) setDropSection(null);
                      }}
                      onDrop={e => {
                        if (!dragSection) return;
                        e.preventDefault();
                        reorderSection(dragSection, secId);
                        setDragSection(null);
                        setDropSection(null);
                      }}
                    >
                      <div
                        className="mn-tree-kicker mn-section-head"
                        draggable
                        onDragStart={e => {
                          setDragSection(secId);
                          e.dataTransfer.setData('text/x-mn-section', secId);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragSection(null);
                          setDropSection(null);
                        }}
                        onClick={() => toggleSectionOpen(secId)}
                        title="Click to collapse/expand · Drag to reorder sections"
                      >
                        <span className="mn-tree-caret">{isOpen ? '▾' : '▸'}</span>
                        <span className="mn-section-label">{label}</span>
                        <span className="mn-tree-count">{count}</span>
                        <span className="mn-section-grip" aria-hidden="true">⋮⋮</span>
                      </div>

                      {isOpen && secId === 'recent' && (
                        <>
                          <div className="mn-recent-scroll" style={{ maxHeight: `${recentHeight}px` }}>
                            {recentPages.length === 0 ? (
                              <p className="mn-muted" style={{ padding: '4px 10px' }}>No recent pages</p>
                            ) : (
                              recentPages.map(p => (
                                <div
                                  key={`rec-${p.id}`}
                                  className={`mn-tree-row${p.id === selectedId ? ' mn-active' : ''}`}
                                  onContextMenu={e => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openRowMenu(p, e.clientX, e.clientY);
                                  }}
                                  onClick={() => selectPageAndReveal(p.id)}
                                >
                                  <TreeIcon kind="page" />
                                  <span className="mn-tree-title" title={pathLabel(visibleItems, p.id)}>
                                    {p.title}
                                  </span>
                                  <button
                                    type="button"
                                    className="mn-tree-more"
                                    title={`Actions for ${p.title}`}
                                    onClick={e => {
                                      e.stopPropagation();
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      openRowMenu(p, rect.left, rect.bottom + 2);
                                    }}
                                  >
                                    ···
                                  </button>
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
                              setRecentHeight(RECENT_DEFAULT_HEIGHT);
                              try {
                                localStorage.setItem(RECENT_HEIGHT_KEY, String(RECENT_DEFAULT_HEIGHT));
                              } catch {
                                // ignore
                              }
                            }}
                          >
                            <span />
                          </div>
                        </>
                      )}

                      {isOpen && secId === 'pinned' && (
                        <div>
                          {pinnedPages.length === 0 ? (
                            <p className="mn-muted" style={{ padding: '4px 10px' }}>No pinned pages</p>
                          ) : (
                            pinnedPages.map(p => (
                              <div
                                key={`pin-${p.id}`}
                                className={`mn-tree-row${p.id === selectedId ? ' mn-active' : ''}${dragId === `pin:${p.id}` ? ' mn-dragging' : ''}`}
                                data-drop-pos={dropTarget?.id === `pin:${p.id}` ? dropTarget.pos : undefined}
                                draggable
                                onContextMenu={e => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openRowMenu(p, e.clientX, e.clientY);
                                }}
                                onDragStart={e => {
                                  e.stopPropagation();
                                  setDragId(`pin:${p.id}`);
                                  e.dataTransfer.setData('text/plain', `pin:${p.id}`);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDragId(null);
                                  setDropTarget(null);
                                }}
                                onDragOver={e => {
                                  if (!dragId?.startsWith('pin:') || dragId === `pin:${p.id}`) return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                  const pos: DropPosition = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
                                  if (dropTarget?.id !== `pin:${p.id}` || dropTarget?.pos !== pos) {
                                    setDropTarget({ id: `pin:${p.id}`, pos });
                                  }
                                }}
                                onDragLeave={() => {
                                  if (dropTarget?.id === `pin:${p.id}`) setDropTarget(null);
                                }}
                                onDrop={e => {
                                  if (!dragId?.startsWith('pin:')) return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const fromId = dragId.slice(4);
                                  const pos = dropTarget?.id === `pin:${p.id}` && dropTarget.pos === 'after' ? 'after' : 'before';
                                  setDragId(null);
                                  setDropTarget(null);
                                  placeInOrder('__pinned__', pinnedPages.map(x => x.id), fromId, p.id, pos);
                                }}
                                onClick={() => selectPageAndReveal(p.id)}
                              >
                                <span className="mn-pin-dot" />
                                <span className="mn-tree-title" title={pathLabel(visibleItems, p.id)}>
                                  {p.title}
                                </span>
                                <button
                                  type="button"
                                  className="mn-tree-more"
                                  title={`Actions for ${p.title}`}
                                  onClick={e => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    openRowMenu(p, rect.left, rect.bottom + 2);
                                  }}
                                >
                                  ···
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {isOpen && secId === 'notebooks' && renderBranch(null, 0)}
                    </div>
                  );
                })}
              </>
            )}
          </div>

          <div className="mn-sidebar-foot">
            <button
              type="button"
              className={`mn-trash-btn${trashView ? ' mn-active' : ''}`}
              onClick={() => setTrashView(v => !v)}
            >
              <span>Trash</span>
              {trashedItems.length > 0 && <span className="mn-tree-count">{trashedItems.length}</span>}
            </button>
          </div>

          <div
            className="mn-sidebar-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            title="Drag to resize sidebar (double-click to reset)"
            onPointerDown={startSidebarResize}
            onDoubleClick={() => {
              setSidebarWidth(SIDEBAR_DEFAULT);
              try {
                localStorage.setItem(SIDEBAR_WIDTH_KEY, String(SIDEBAR_DEFAULT));
              } catch {
                // ignore
              }
            }}
          />
        </aside>
        )
      ) : (
        <PagePicker
          items={visibleItems}
          pages={pages}
          selectedId={selectedId}
          onSelect={id => selectedPageAtom.set(id)}
          onRefresh={() => void refreshTree()}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <main className="mn-main">
        {selectedPage ? (
          <PageSurface
            key={selectedPage.id}
            ctx={ctx}
            api={api}
            page={selectedPage}
            allItems={visibleItems}
            mode={mode}
            surface={surface}
            focusMode={focusMode}
            onToggleFocus={() => setFocusMode(f => !f)}
            onToggleSurface={toggleSurface}
            onTreeChanged={refreshTree}
            onModeToggle={toggleMode}
          />
        ) : (
          <div className="mn-empty-state">
            <p className="mn-muted">{loading ? 'Connecting to Mercury…' : 'Select a page to start writing.'}</p>
          </div>
        )}
      </main>

      {rowMenu && (
        <RowContextMenu
          title={rowMenu.item.title}
          meta={
            rowMenu.item.kind === 'page'
              ? 'Page'
              : `${rowMenu.item.kind === 'notebook' ? 'Notebook' : 'Folder'} · ${descendantPageCounts.get(rowMenu.item.id) ?? 0} pages`
          }
          at={rowMenu.at}
          actions={buildMenuActions(rowMenu.item)}
          onClose={() => setRowMenu(null)}
        />
      )}

      {modal?.mode === 'rename' && (
        <ActionModal title={`Rename ${modal.item.kind === 'section' ? 'folder' : modal.item.kind}`} onClose={() => setModal(null)}>
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!modalValue.trim()) return;
              void runRowMutation(
                { action: 'update', id: modal.item.id, expectedRevision: modal.item.revision, title: modalValue.trim() },
                'Renamed.',
              );
            }}
          >
            <input
              className="mn-input"
              style={{ width: '100%' }}
              autoFocus
              maxLength={240}
              value={modalValue}
              onChange={e => setModalValue(e.target.value)}
            />
            <div className="mn-modal-actions">
              <button type="button" className="mn-tb-btn" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="mn-tb-accent">Save</button>
            </div>
          </form>
        </ActionModal>
      )}

      {modal?.mode === 'move' && (
        <ActionModal title={`Move "${modal.item.title}" to…`} onClose={() => setModal(null)}>
          <div className="mn-move-list">
            {visibleItems
              .filter(c => (modal.item.kind === 'page' ? c.kind === 'section' : c.kind !== 'page'))
              .filter(c => c.id !== modal.item.id && !itemPath(visibleItems, c.id).some(a => a.id === modal.item.id))
              .sort((a, b) => pathLabel(visibleItems, a.id).localeCompare(pathLabel(visibleItems, b.id)))
              .map(dest => (
                <button
                  key={dest.id}
                  type="button"
                  className={`mn-move-item${dest.id === modal.item.parentId ? ' mn-active' : ''}`}
                  onClick={() =>
                    void runRowMutation(
                      { action: 'update', id: modal.item.id, expectedRevision: modal.item.revision, parentId: dest.id },
                      `Moved to "${dest.title}".`,
                    )
                  }
                >
                  {pathLabel(visibleItems, dest.id)}
                </button>
              ))}
          </div>
        </ActionModal>
      )}

      {modal?.mode === 'color' && (
        <ColorPickerModal
          item={modal.item}
          onClose={() => setModal(null)}
          onPick={color =>
            void runRowMutation(
              { action: 'update', id: modal.item.id, expectedRevision: modal.item.revision, color },
              'Updated folder color.',
            )
          }
        />
      )}

      {modal?.mode === 'delete' && (
        <ActionModal title={`Move "${modal.item.title}" to Trash?`} onClose={() => setModal(null)}>
          <p className="mn-muted" style={{ marginBottom: '14px' }}>
            You can restore it later from the Trash tab at the bottom of the sidebar.
          </p>
          <div className="mn-modal-actions">
            <button type="button" className="mn-tb-btn" onClick={() => setModal(null)}>Cancel</button>
            <button
              type="button"
              className="mn-tb-btn mn-danger-btn"
              onClick={() =>
                void runRowMutation(
                  { action: 'delete', id: modal.item.id, expectedRevision: modal.item.revision },
                  `Moved "${modal.item.title}" to Trash.`,
                )
              }
            >
              Move to Trash
            </button>
          </div>
        </ActionModal>
      )}
      {settingsOpen && (
        <StorageSettingsModal
          api={api}
          onClose={() => setSettingsOpen(false)}
          onSaved={async () => {
            selectedPageAtom.set('');
            await refreshTree();
          }}
          onNotify={(kind, message) => (host ?? ctx.host)?.notify({ kind, message })}
        />
      )}
    </div>
  );
}

interface PageSurfaceProps {
  ctx: PluginContext;
  api: NotesApi;
  page: NoteItem;
  allItems: NoteItem[];
  mode: 'full' | 'pane';
  surface: 'space' | 'standard';
  focusMode: boolean;
  onToggleFocus: () => void;
  onToggleSurface: () => void;
  onTreeChanged: () => Promise<boolean>;
  onModeToggle: () => void;
}

function PageSurface(props: PageSurfaceProps) {
  const [connection, setConnection] = useState<NoteConnection | null>(null);
  const [sync, setSync] = useState<SyncStatus>({
    state: 'loading',
    message: 'Opening page…',
    revision: 0,
    editedAt: 0,
  });

  useEffect(() => {
    const conn = new NoteConnection(props.api, props.page.id, setSync);
    setConnection(conn);
    void conn.start().catch(() =>
      setSync({ state: 'blocked', message: 'Could not initialize local storage.', revision: 0, editedAt: 0 }),
    );
    return () => {
      void conn.close();
    };
  }, [props.api, props.page.id]);

  if (!connection || sync.state === 'loading') {
    return (
      <div className="mn-empty-state">
        <p className="mn-muted">{sync.message}</p>
      </div>
    );
  }

  return <ConnectedEditor {...props} connection={connection} sync={sync} />;
}

function ConnectedEditor({
  ctx,
  api,
  page,
  allItems,
  mode,
  surface,
  focusMode,
  onToggleFocus,
  onToggleSurface,
  connection,
  sync,
  onTreeChanged,
  onModeToggle,
}: PageSurfaceProps & { connection: NoteConnection; sync: SyncStatus }) {
  const [, redraw] = useReducer(x => x + 1, 0);
  const sheet = useSheetWidth();
  const [formatOpen, setFormatOpen] = useState<boolean>(readFormatOpen);
  const [findOpen, setFindOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<NoteComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [title, setTitle] = useState(page.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const attachRef = useRef<(f: File) => Promise<void>>(async () => {});

  const loadComments = useCallback(async () => {
    try {
      const detail = await api.readPage(page.id);
      setComments(detail.comments ?? []);
    } catch {
      // ignore transient comment fetch errors
    }
  }, [api, page.id]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = commentDraft.trim();
    if (!body) return;
    try {
      await api.mutate({
        operationId: crypto.randomUUID(),
        action: 'comment',
        id: page.id,
        body,
      });
      setCommentDraft('');
      await loadComments();
    } catch (err) {
      (host ?? ctx.host)?.notify({ kind: 'error', message: err instanceof Error ? err.message : 'Comment failed.' });
    }
  };

  useEffect(() => {
    setTitle(page.title);
  }, [page.title]);

  const toggleFormat = () => {
    setFormatOpen(prev => {
      const next = !prev;
      try {
        localStorage.setItem(FORMAT_OPEN_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const instance = new Editor({
      element: el,
      extensions: [...notesExtensions(), Collaboration.configure({ document: connection.doc, field: 'content' })],
      editable: sync.state !== 'blocked',
      editorProps: {
        attributes: { class: 'mn-rich-content', 'aria-label': 'Page content', spellcheck: 'true' },
        handlePaste: (_view, event) => {
          const f = event.clipboardData?.files?.[0];
          if (!f) return false;
          void attachRef.current(f);
          return true;
        },
        handleDrop: (_view, event) => {
          const f = event.dataTransfer?.files?.[0];
          if (!f) return false;
          event.preventDefault();
          void attachRef.current(f);
          return true;
        },
      },
      onTransaction: () => redraw(),
    });
    setEditor(instance);
    return () => {
      instance.destroy();
      setEditor(null);
    };
  }, [connection]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(sync.state !== 'blocked');
  }, [editor, sync.state]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;
    dom.querySelectorAll<HTMLImageElement>('img[src^="/api/notes/assets/"]').forEach(img => {
      img.src = rewriteAssetSrc(img.getAttribute('src') || '');
    });
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
      } else if (e.key === 'Escape' && findOpen) {
        setFindOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [findOpen]);

  const attachFile = async (selected: File) => {
    if (!editor) return;
    setUploadError('');
    try {
      if (selected.size > MAX_ATTACHMENT_BYTES) throw new Error('Attachments must be 16 MiB or smaller.');
      const mime =
        selected.type ||
        (selected.name.endsWith('.md')
          ? 'text/markdown'
          : selected.name.endsWith('.csv')
            ? 'text/csv'
            : 'text/plain');
      const data = bytesToBase64(new Uint8Array(await selected.arrayBuffer()));
      const result = await api.uploadAsset(page.id, {
        operationId: crypto.randomUUID(),
        name: selected.name,
        mime,
        data,
      });
      const src = rewriteAssetSrc(result.src);
      if (['image/png', 'image/jpeg'].includes(result.mime)) {
        editor.chain().focus().setImage({ src, alt: result.name }).run();
      } else {
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'paragraph',
            content: [{ type: 'text', text: result.name, marks: [{ type: 'link', attrs: { href: src } }] }],
          })
          .run();
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  attachRef.current = attachFile;

  const saveTitle = async () => {
    setEditingTitle(false);
    const trimmed = title.trim();
    if (!trimmed || trimmed === page.title) {
      setTitle(page.title);
      return;
    }
    await api.mutate({
      operationId: crypto.randomUUID(),
      action: 'update',
      id: page.id,
      expectedRevision: page.revision,
      title: trimmed,
    });
    await onTreeChanged();
  };

  const updateTags = async (nextTags: string[]) => {
    await api.mutate({
      operationId: crypto.randomUUID(),
      action: 'update',
      id: page.id,
      expectedRevision: page.revision,
      tags: nextTags,
    });
    await onTreeChanged();
  };

  const sendToChat = async () => {
    if (!editor) return;
    const sel = editor.state.selection;
    const excerpt = sel.empty
      ? markdown(editor.getJSON()).trim()
      : editor.state.doc.textBetween(sel.from, sel.to, '\n');
    const breadcrumb = pathLabel(allItems, page.id);
    const payload = `[Mercury Note: ${breadcrumb} (id: ${page.id})]\n\n${excerpt.slice(0, 8000)}`;
    if (ctx.os?.writeClipboard) {
      await ctx.os.writeClipboard(payload);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(payload);
    }
    (host ?? ctx.host)?.notify({
      kind: 'success',
      message: sel.empty
        ? `Copied "${page.title}" to clipboard — paste into chat or ask Hermes to edit page ${page.id}.`
        : 'Copied selection + note reference to clipboard for chat.',
    });
  };

  const words = editor ? editor.getText().trim().split(/\s+/).filter(Boolean).length : 0;
  const crumbs = itemPath(allItems, page.parentId);
  const isSpaceSheet = surface === 'space';
  const showSheetEdges = isSpaceSheet && mode === 'full';

  return (
    <div className="mn-editor-shell">
      <header className="mn-action-bar">
        <div className="mn-action-left">
          <button
            type="button"
            className={`mn-action-btn${formatOpen ? ' mn-active' : ''}`}
            aria-expanded={formatOpen}
            title="Toggle formatting toolbar"
            onMouseDown={e => e.preventDefault()}
            onClick={toggleFormat}
          >
            Aa
          </button>
          <button
            type="button"
            className={`mn-action-btn${findOpen ? ' mn-active' : ''}`}
            title="Find in page (Ctrl+F)"
            onClick={() => setFindOpen(v => !v)}
          >
            Find
          </button>
          <button
            type="button"
            className="mn-action-btn"
            title="Export page as Markdown"
            onClick={() =>
              editor && downloadNote(`${page.title}.md`, `# ${page.title}\n\n${markdown(editor.getJSON())}`)
            }
          >
            Export
          </button>
          <button
            type="button"
            className="mn-action-btn"
            title="Print or Save as PDF"
            onClick={() => window.print()}
          >
            Print
          </button>
          <button
            type="button"
            className={`mn-action-btn${commentsOpen ? ' mn-active' : ''}`}
            title="Toggle page comments"
            onClick={() => setCommentsOpen(v => !v)}
          >
            Comments{comments.length > 0 ? ` (${comments.length})` : ''}
          </button>
          <button
            type="button"
            className="mn-action-btn"
            title="Read-only share link for this page"
            onClick={() => setShareOpen(true)}
          >
            Share
          </button>
        </div>

        <div className="mn-action-right">
          {mode === 'full' && (
            <button
              type="button"
              className={`mn-action-btn${focusMode ? ' mn-active' : ''}`}
              title={focusMode ? 'Exit Focus mode' : 'Focus mode (hide sidebar)'}
              onClick={onToggleFocus}
            >
              {focusMode ? '◧ Show Nav' : '◎ Focus'}
            </button>
          )}
          <button
            type="button"
            className="mn-action-btn"
            title={surface === 'space' ? 'Switch to Standard Notepad mode' : 'Switch to Mercury Space Glass mode'}
            onClick={onToggleSurface}
          >
            {surface === 'space' ? '✦ Space' : '▤ Notepad'}
          </button>
          <button
            type="button"
            className="mn-tb-accent"
            title="Copy current selection (or whole page) for chat"
            onClick={() => void sendToChat()}
          >
            ↗ Send to chat
          </button>
          <button type="button" className="mn-action-btn" onClick={onModeToggle}>
            {mode === 'full' ? '◫ Dock' : '⤢ Full Page'}
          </button>
        </div>
      </header>

      {editor && formatOpen && <EditorToolbar editor={editor} onUpload={() => fileRef.current?.click()} />}
      {editor && findOpen && <FindReplaceBar editor={editor} onClose={() => setFindOpen(false)} />}

      <input
        ref={fileRef}
        type="file"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) void attachFile(f);
          e.target.value = '';
        }}
      />
      {uploadError && <p className="mn-error-text" style={{ padding: '6px 16px' }}>{uploadError}</p>}

      <div className="mn-doc-body-row">
        <div className="mn-doc-scroll">
          <article
            className={`mn-doc${isSpaceSheet ? ' mn-space-sheet' : ''}`}
            data-resizing={showSheetEdges && sheet.resizing ? 'true' : undefined}
            style={showSheetEdges ? { maxWidth: `${sheet.width}px` } : undefined}
          >
            {showSheetEdges && sheet.edges}

            <nav className="mn-crumb" aria-label="Breadcrumb">
              {crumbs.map(c => c.title).join(' › ')}
            </nav>

            {editingTitle ? (
              <input
                className="mn-title-input"
                value={title}
                autoFocus
                maxLength={240}
                onChange={e => setTitle(e.target.value)}
                onBlur={() => void saveTitle()}
                onKeyDown={e => {
                  if (e.key === 'Enter') void saveTitle();
                  if (e.key === 'Escape') {
                    setEditingTitle(false);
                    setTitle(page.title);
                  }
                }}
              />
            ) : (
              <h1 className="mn-title" onClick={() => setEditingTitle(true)} title="Click to rename">
                {page.title}
              </h1>
            )}

            <div className="mn-meta-row">
              <div className="mn-tags">
                {page.tags.map(t => (
                  <button
                    key={t}
                    type="button"
                    className="mn-tag"
                    title={`Remove tag ${t}`}
                    onClick={() => void updateTags(page.tags.filter(x => x !== t))}
                  >
                    #{t} <span>×</span>
                  </button>
                ))}
                {addingTag ? (
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      if (tagDraft.trim()) {
                        void updateTags([...new Set([...page.tags, tagDraft.trim()])]);
                      }
                      setTagDraft('');
                      setAddingTag(false);
                    }}
                  >
                    <input
                      className="mn-input mn-tag-input"
                      autoFocus
                      placeholder="tag…"
                      value={tagDraft}
                      onChange={e => setTagDraft(e.target.value)}
                      onBlur={() => setAddingTag(false)}
                    />
                  </form>
                ) : (
                  <button type="button" className="mn-tag mn-tag-add" onClick={() => setAddingTag(true)}>
                    + tag
                  </button>
                )}
              </div>
              <span className="mn-sync-meta">
                {sync.message} · v{sync.revision} · {words} words
              </span>
            </div>

            <div ref={mountRef} />
          </article>
        </div>

        {commentsOpen && (
          <aside className="mn-comments-drawer" aria-label="Page comments">
            <div className="mn-comments-head">
              <span>COMMENTS ({comments.length})</span>
              <button type="button" className="mn-icon-btn" onClick={() => setCommentsOpen(false)}>×</button>
            </div>
            <div className="mn-comments-list">
              {comments.length === 0 ? (
                <p className="mn-muted">No comments yet.</p>
              ) : (
                comments.map(c => (
                  <div key={c.id} className="mn-comment-card">
                    <div className="mn-comment-meta">
                      <strong>{c.author}</strong>
                      <span>{new Date(c.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mn-comment-body">{c.body}</p>
                  </div>
                ))
              )}
            </div>
            <form className="mn-comment-form" onSubmit={e => void submitComment(e)}>
              <textarea
                className="mn-input mn-comment-input"
                rows={3}
                placeholder="Write a comment…"
                value={commentDraft}
                onChange={e => setCommentDraft(e.target.value)}
              />
              <button type="submit" className="mn-tb-accent" disabled={!commentDraft.trim()}>
                Post comment
              </button>
            </form>
          </aside>
        )}
      </div>

      {shareOpen && (
        <ShareLinkModal
          api={api}
          page={page}
          onClose={() => setShareOpen(false)}
          onNotify={(kind, message) => (host ?? ctx.host)?.notify({ kind, message })}
        />
      )}
    </div>
  );
}
