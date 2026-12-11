import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { ApiError, type NotesApi } from '../api-adapter';
import type { NoteSync, NoteSyncResult } from './types';

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
};

export const base64ToBytes = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));

export type SyncStatus = {
  state: 'loading' | 'saving' | 'saved' | 'offline' | 'blocked';
  message: string;
  revision: number;
  editedAt: number;
};

/** One page, one Yjs + IndexedDB sync connection backed by the local plugin proxy. */
export class NoteConnection {
  readonly doc = new Y.Doc();
  private persistence: IndexeddbPersistence | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: NoteSync;
  private dirty = false;
  private stopped = false;
  private closing = false;
  private busy = false;
  private serverVector = new Uint8Array([0]);
  private status: SyncStatus = { state: 'loading', message: 'Opening page…', revision: 0, editedAt: 0 };

  constructor(
    private readonly api: NotesApi,
    readonly pageId: string,
    private readonly changed: (state: SyncStatus) => void,
  ) {
    if (typeof indexedDB !== 'undefined') {
      this.persistence = new IndexeddbPersistence(`hermes-mercury-notes-v1:${pageId}`, this.doc);
    }
  }

  async start() {
    if (this.persistence) {
      await this.persistence.whenSynced;
    }
    if (this.stopped) return;
    this.doc.on('update', this.onUpdate);
    this.dirty = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.wake);
      document.addEventListener('visibilitychange', this.wake);
    }
    await this.tick();
  }

  private emit(state: SyncStatus['state'], message: string, result?: NoteSyncResult) {
    this.status = {
      ...this.status,
      state,
      message,
      ...(result ? { revision: result.revision, editedAt: result.editedAt } : {}),
    };
    if (!this.stopped && !this.closing) this.changed(this.status);
  }

  private onUpdate = (_update: Uint8Array, origin: unknown) => {
    if (origin === 'server' || origin === this.persistence || this.stopped) return;
    this.dirty = true;
    this.emit('saving', 'Saving…');
    this.schedule(140);
  };

  private wake = () => {
    if (!this.stopped) this.schedule(0);
  };

  private schedule(delay: number) {
    clearTimeout(this.timer);
    if (!this.stopped) this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async tick() {
    if (this.stopped || this.busy) return;
    this.busy = true;
    try {
      const result = await this.api.syncPull(this.pageId, bytesToBase64(Y.encodeStateVector(this.doc)));
      if (this.stopped) return;
      if (result.update) Y.applyUpdate(this.doc, base64ToBytes(result.update), 'server');
      this.serverVector = base64ToBytes(result.vector);
      if (this.dirty && !this.pending) {
        const update = Y.encodeStateAsUpdate(this.doc, this.serverVector);
        this.dirty = false;
        if (update.length > 2) {
          this.pending = {
            operationId: crypto.randomUUID(),
            update: bytesToBase64(update),
            vector: bytesToBase64(Y.encodeStateVector(this.doc)),
          };
        }
      }
      if (this.pending) {
        const ack = await this.api.syncPush(this.pageId, this.pending);
        if (this.stopped) return;
        if (ack.update) Y.applyUpdate(this.doc, base64ToBytes(ack.update), 'server');
        this.pending = undefined;
        this.emit(this.dirty ? 'saving' : 'saved', this.dirty ? 'Saving…' : 'Saved', ack);
      } else {
        this.emit('saved', 'Saved', result);
      }
    } catch (error) {
      if (error instanceof ApiError && [403, 404].includes(error.status)) {
        this.dirty = false;
        this.pending = undefined;
        await this.persistence?.clearData();
        this.doc.transact(
          () => this.doc.getXmlFragment('content').delete(0, this.doc.getXmlFragment('content').length),
          'server',
        );
      }
      const blocked = error instanceof ApiError && [400, 401, 403, 404, 409, 410, 413].includes(error.status);
      this.emit(
        blocked ? 'blocked' : 'offline',
        blocked
          ? error instanceof ApiError && error.status === 410
            ? 'Page moved to Trash. Local draft preserved.'
            : error instanceof ApiError
              ? error.message
              : 'Sync stopped. Reload after resolving access.'
          : 'Offline · changes kept locally',
      );
      if (blocked) {
        this.stopped = true;
        return;
      }
    } finally {
      this.busy = false;
      if (
        this.closing &&
        ((!this.dirty && !this.pending) || this.status.state === 'offline' || this.status.state === 'blocked')
      ) {
        void this.dispose();
      } else if (!this.stopped) {
        const hidden = typeof document !== 'undefined' && document.hidden;
        this.schedule(this.dirty ? 140 : hidden ? 3000 : 1000);
      }
    }
  }

  async close() {
    this.closing = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
    if (this.status.state === 'loading' || this.stopped) {
      await this.dispose();
      return;
    }
    if (!this.busy) await this.tick();
  }

  private async dispose() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.doc.off('update', this.onUpdate);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
    if (this.persistence) await this.persistence.destroy();
    this.doc.destroy();
  }
}
