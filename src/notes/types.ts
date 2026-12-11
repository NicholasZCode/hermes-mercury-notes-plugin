export type NoteKind = 'notebook' | 'section' | 'page';

export type NoteItem = {
  id: string;
  parentId: string | null;
  kind: NoteKind;
  title: string;
  color: string;
  pinned: boolean;
  tags: string[];
  revision: number;
  createdAt: number;
  editedAt: number;
  deletedAt: number | null;
  shared?: boolean;
  canManage?: boolean;
};

export type NoteComment = {
  id: string;
  body: string;
  author: string;
  createdAt: number;
};

export type NotesTree = { items: NoteItem[] };

export type NoteMutation = { operationId: string } & (
  | { action: 'create'; kind: NoteKind; parentId: string | null; title: string }
  | {
      action: 'update';
      id: string;
      expectedRevision: number;
      title?: string;
      parentId?: string;
      pinned?: boolean;
      tags?: string[];
      color?: string;
    }
  | { action: 'delete' | 'restore' | 'duplicate'; id: string; expectedRevision: number }
  | { action: 'comment'; id: string; body: string }
);

export type NoteSync = { operationId: string; update: string; vector: string };
export type NoteSyncResult = { update: string; vector: string; revision: number; editedAt: number };

export const sectionColors = ['blue', 'green', 'purple', 'orange', 'pink', 'gray'] as const;
