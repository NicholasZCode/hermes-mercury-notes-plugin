import type { PluginContext } from '@hermes/plugin-sdk';
import type { NoteComment, NoteItem, NoteSync, NoteSyncResult, NotesTree } from './notes/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export interface NotesStatus {
  backend: string;
  configured: boolean;
  connected: boolean;
  baseUrl?: string;
  username?: string;
  itemCount?: number;
  error?: string;
  status?: number;
}

export interface ShareInfo {
  enabled: boolean;
  token?: string | null;
  url?: string | null;
  localOnly?: boolean;
}

export type ExternalAuthType = 'auto' | 'bearer' | 'session' | 'basic' | 'none';

export interface StorageSettings {
  storageMode: 'auto' | 'local' | 'remote';
  activeBackend: 'local_sqlite' | 'remote_mercury';
  localDataDir: string;
  remoteUrl: string;
  remoteAuthType: ExternalAuthType;
  remoteUsername: string;
  hasRemotePassword: boolean;
  hasRemoteApiKey: boolean;
  envConfigured: boolean;
}

export class NotesApi {
  constructor(private readonly ctx: PluginContext) {}

  private async call<T>(path: string, opts?: { method?: string; body?: unknown; timeoutMs?: number }): Promise<T> {
    try {
      return await this.ctx.rest<T>(path, opts);
    } catch (err: unknown) {
      const anyErr = err as { status?: number; statusCode?: number; message?: string };
      const status = Number(anyErr?.status ?? anyErr?.statusCode ?? 502);
      throw new ApiError(anyErr?.message || 'Mercury Notes request failed', status);
    }
  }

  status(): Promise<NotesStatus> {
    return this.call<NotesStatus>('/status');
  }

  getSettings(): Promise<StorageSettings> {
    return this.call<StorageSettings>('/settings');
  }

  saveSettings(payload: {
    storageMode: 'auto' | 'local' | 'remote';
    remoteUrl?: string;
    remoteAuthType?: ExternalAuthType;
    remoteUsername?: string;
    remotePassword?: string;
    remoteApiKey?: string;
  }): Promise<{ settings: StorageSettings; status: NotesStatus }> {
    return this.call('/settings', { method: 'POST', body: payload });
  }

  testConnection(payload: {
    remoteUrl: string;
    remoteAuthType: ExternalAuthType;
    remoteUsername?: string;
    remotePassword?: string;
    remoteApiKey?: string;
  }): Promise<NotesStatus> {
    return this.call('/settings/test', { method: 'POST', body: payload });
  }

  tree(): Promise<NotesTree> {
    return this.call<NotesTree>('/tree');
  }

  mutate(command: Record<string, unknown>): Promise<NoteItem> {
    return this.call<NoteItem>('/operations', { method: 'POST', body: command });
  }

  readPage(pageId: string): Promise<{ page?: NoteItem; comments: NoteComment[] }> {
    return this.call(`/pages/${encodeURIComponent(pageId)}`);
  }

  syncPull(pageId: string, vector: string): Promise<NoteSyncResult> {
    return this.call<NoteSyncResult>(
      `/pages/${encodeURIComponent(pageId)}/sync?vector=${encodeURIComponent(vector)}`,
    );
  }

  syncPush(pageId: string, payload: NoteSync): Promise<NoteSyncResult> {
    return this.call<NoteSyncResult>(`/pages/${encodeURIComponent(pageId)}/sync`, {
      method: 'POST',
      body: payload,
      timeoutMs: 30000,
    });
  }

  uploadAsset(
    pageId: string,
    payload: { operationId: string; name: string; mime: string; data: string },
  ): Promise<{ src: string; name: string; mime: string }> {
    return this.call(`/pages/${encodeURIComponent(pageId)}/assets`, {
      method: 'POST',
      body: payload,
      timeoutMs: 30000,
    });
  }

  shareStatus(pageId: string): Promise<ShareInfo> {
    return this.call<ShareInfo>(`/pages/${encodeURIComponent(pageId)}/share`);
  }

  shareChange(
    pageId: string,
    payload: { operationId: string; expectedRevision: number; enabled: boolean },
  ): Promise<ShareInfo> {
    return this.call<ShareInfo>(`/pages/${encodeURIComponent(pageId)}/share`, {
      method: 'POST',
      body: payload,
    });
  }
}
