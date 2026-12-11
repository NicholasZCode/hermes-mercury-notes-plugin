declare module '@hermes/plugin-sdk' {
  import type { ReactNode } from 'react';

  export interface Atom<T> {
    get(): T;
    set(value: T): void;
    subscribe(fn: (value: T) => void): () => void;
  }

  export function atom<T>(initial: T): Atom<T>;
  export function useValue<T>(a: Atom<T>): T;

  export const ROUTES_AREA: string;
  export const SIDEBAR_NAV_AREA: string;
  export const PALETTE_AREA: string;
  export const host: PluginHost;

  export interface PluginHost {
    navigate(path: string): void;
    notify(opts: { kind?: 'info' | 'success' | 'warning' | 'error'; message: string }): void;
    request<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
    state?: {
      focusedSessionId?: Atom<string | null>;
      activeSessionId?: Atom<string | null>;
    };
  }

  export interface PluginContext {
    host?: PluginHost;
    rest<T = unknown>(
      path: string,
      opts?: { method?: string; body?: unknown; timeoutMs?: number },
    ): Promise<T>;
    register(contribution: {
      id: string;
      area: string;
      order?: number;
      title?: string;
      render?: () => ReactNode;
      data?: Record<string, unknown>;
    }): () => void;
    storage?: {
      get<T = unknown>(key: string): Promise<T | undefined>;
      set(key: string, value: unknown): Promise<void>;
      remove(key: string): Promise<void>;
    };
    os?: {
      writeClipboard?(text: string): Promise<boolean>;
    };
  }
}
