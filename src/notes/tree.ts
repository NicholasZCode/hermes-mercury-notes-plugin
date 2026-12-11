import type { NoteItem } from './types';

const index = (items: NoteItem[]) => new Map(items.map(item => [item.id, item]));

export function itemPath(items: NoteItem[], id: string | null | undefined): NoteItem[] {
  const byId = index(items);
  const path: NoteItem[] = [];
  const seen = new Set<string>();
  for (
    let at = id ? byId.get(id) : undefined;
    at && !seen.has(at.id);
    at = at.parentId ? byId.get(at.parentId) : undefined
  ) {
    seen.add(at.id);
    path.unshift(at);
  }
  return path;
}

export function liveItems(items: NoteItem[]): NoteItem[] {
  const byId = index(items);
  const memo = new Map<string, boolean>();
  const alive = (item: NoteItem | undefined, depth = 0): boolean => {
    if (!item || item.deletedAt !== null || depth > 500) return false;
    const known = memo.get(item.id);
    if (known !== undefined) return known;
    const result = item.parentId === null || alive(byId.get(item.parentId), depth + 1);
    memo.set(item.id, result);
    return result;
  };
  return items.filter(item => alive(item));
}

export function pathLabel(items: NoteItem[], id: string | null | undefined, separator = ' › ') {
  return itemPath(items, id)
    .map(item => item.title)
    .join(separator);
}
