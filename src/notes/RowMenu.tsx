import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NotesApi, ShareInfo, StorageSettings } from '../api-adapter';
import { sectionColors, type NoteItem } from './types';

export type RowMenuAction =
  | { key: string; gap?: false; label: string; kbd?: string; tone?: 'accent' | 'danger'; run: () => void }
  | { key: string; gap: true };

export function RowContextMenu({
  title,
  meta,
  at,
  actions,
  onClose,
}: {
  title: string;
  meta: string;
  at: { x: number; y: number };
  actions: RowMenuAction[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(8, Math.min(at.x + 2, window.innerWidth - rect.width - 8));
    const y =
      at.y + 2 + rect.height > window.innerHeight - 8
        ? Math.max(8, at.y - rect.height - 2)
        : Math.max(8, at.y + 2);
    setPos({ x, y });
  }, [at.x, at.y]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="mn-ctx-menu"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      role="menu"
      aria-label={`Actions for ${title}`}
      onContextMenu={e => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="mn-ctx-head">
        <div className="mn-ctx-title">{title}</div>
        <div className="mn-ctx-meta">{meta}</div>
      </div>
      {actions.map(action =>
        action.gap ? (
          <div key={action.key} className="mn-ctx-divider" />
        ) : (
          <button
            key={action.key}
            type="button"
            role="menuitem"
            className={`mn-ctx-item${action.tone ? ` mn-tone-${action.tone}` : ''}`}
            onClick={() => {
              onClose();
              action.run();
            }}
          >
            <span>{action.label}</span>
            {action.kbd && <kbd className="mn-ctx-kbd">{action.kbd}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

export function ActionModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="mn-modal-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mn-modal" role="dialog" aria-label={title}>
        <div className="mn-modal-head">
          <h3>{title}</h3>
          <button type="button" className="mn-icon-btn" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="mn-modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ColorPickerModal({
  item,
  onPick,
  onClose,
}: {
  item: NoteItem;
  onPick: (color: string) => void;
  onClose: () => void;
}) {
  return (
    <ActionModal title={`Folder color — ${item.title}`} onClose={onClose}>
      <div className="mn-color-grid">
        {sectionColors.map(color => (
          <button
            key={color}
            type="button"
            className={`mn-color-choice${item.color === color ? ' mn-active' : ''}`}
            onClick={() => onPick(color)}
          >
            <span className="mn-color-swatch" data-color={color} />
            <span>{color[0].toUpperCase() + color.slice(1)}</span>
          </button>
        ))}
      </div>
    </ActionModal>
  );
}

export function ShareLinkModal({
  api,
  page,
  onClose,
  onNotify,
}: {
  api: NotesApi;
  page: NoteItem;
  onClose: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [info, setInfo] = useState<ShareInfo | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    void api
      .shareStatus(page.id)
      .then(res => {
        if (alive) {
          setInfo(res);
          setBusy(false);
        }
      })
      .catch(e => {
        if (alive) {
          setErr(e instanceof Error ? e.message : 'Failed to load share status.');
          setBusy(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [api, page.id]);

  const toggleShare = async (enabled: boolean) => {
    setBusy(true);
    setErr('');
    try {
      const res = await api.shareChange(page.id, {
        operationId: crypto.randomUUID(),
        expectedRevision: page.revision,
        enabled,
      });
      setInfo(res);
      onNotify('success', enabled ? 'Read-only share link created.' : 'Share link revoked.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update share link.');
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    const link = info?.url;
    if (!link) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(link);
      onNotify('success', 'Copied read-only link to clipboard.');
    }
  };

  return (
    <ActionModal title={`Share read-only link — ${page.title}`} onClose={onClose}>
      <p className="mn-muted" style={{ marginBottom: '12px' }}>
        Creates a read-only link for this single page (no comments or other notebooks exposed).
      </p>
      {err && <p className="mn-error-text" style={{ marginBottom: '10px' }}>{err}</p>}
      {busy && !info ? (
        <p className="mn-muted">Loading share status…</p>
      ) : info?.enabled && info.url ? (
        <div className="mn-share-active">
          <input className="mn-input" readOnly value={info.url} onFocus={e => e.currentTarget.select()} />
          <div className="mn-modal-actions">
            <button type="button" className="mn-tb-accent" onClick={() => void copyLink()}>
              Copy link
            </button>
            <button type="button" className="mn-tb-btn mn-danger-btn" disabled={busy} onClick={() => void toggleShare(false)}>
              Revoke link
            </button>
          </div>
        </div>
      ) : (
        <div className="mn-modal-actions">
          <button type="button" className="mn-tb-accent" disabled={busy} onClick={() => void toggleShare(true)}>
            Create read-only link
          </button>
        </div>
      )}
    </ActionModal>
  );
}

export function StorageSettingsModal({
  api,
  onClose,
  onSaved,
  onNotify,
}: {
  api: NotesApi;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [settings, setSettings] = useState<StorageSettings | null>(null);
  const [mode, setMode] = useState<'auto' | 'local' | 'remote'>('auto');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteUsername, setRemoteUsername] = useState('');
  const [remotePassword, setRemotePassword] = useState('');
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    void api
      .getSettings()
      .then(s => {
        if (!alive) return;
        setSettings(s);
        setMode(s.storageMode);
        setRemoteUrl(s.remoteUrl);
        setRemoteUsername(s.remoteUsername);
        setBusy(false);
      })
      .catch(e => {
        if (!alive) return;
        setErr(e instanceof Error ? e.message : 'Failed to load storage settings.');
        setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await api.saveSettings({
        storageMode: mode,
        remoteUrl: remoteUrl.trim(),
        remoteUsername: remoteUsername.trim(),
        ...(remotePassword ? { remotePassword } : {}),
      });
      setSettings(res.settings);
      setRemotePassword('');
      await onSaved();
      onNotify(
        'success',
        res.settings.activeBackend === 'local_sqlite'
          ? 'Switched to Local SQLite storage.'
          : 'Connected to Remote Mercury Server.',
      );
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not save storage settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionModal title="Storage & Connection Settings" onClose={onClose}>
      {busy && !settings ? (
        <p className="mn-muted">Loading settings…</p>
      ) : (
        <form onSubmit={e => void handleSave(e)} className="mn-settings-form">
          <div className="mn-settings-status">
            <span>Active backend:</span>
            <strong>
              {settings?.activeBackend === 'local_sqlite' ? 'Local SQLite (on this machine)' : 'Remote Mercury Server'}
            </strong>
          </div>

          <div className="mn-mode-choices" role="radiogroup" aria-label="Storage backend">
            {(
              [
                ['auto', 'Auto', 'Uses Remote Mercury if configured, otherwise Local SQLite'],
                ['local', 'Local SQLite', 'Zero-setup private database on this computer'],
                ['remote', 'Remote Mercury Server', 'Sync with your self-hosted Mercury VPS'],
              ] as const
            ).map(([val, title, desc]) => (
              <label key={val} className={`mn-mode-card${mode === val ? ' mn-active' : ''}`}>
                <input
                  type="radio"
                  name="storageMode"
                  value={val}
                  checked={mode === val}
                  onChange={() => setMode(val)}
                />
                <div>
                  <div className="mn-mode-title">{title}</div>
                  <div className="mn-mode-desc">{desc}</div>
                </div>
              </label>
            ))}
          </div>

          {settings?.localDataDir && (
            <div className="mn-settings-path">
              Local data folder: <code>{settings.localDataDir}</code>
            </div>
          )}

          {mode !== 'local' && (
            <div className="mn-remote-fields">
              <label className="mn-field-label">
                <span>Mercury Server URL</span>
                <input
                  className="mn-input"
                  placeholder="https://your-mercury-host"
                  value={remoteUrl}
                  onChange={e => setRemoteUrl(e.target.value)}
                />
              </label>
              <label className="mn-field-label">
                <span>Username</span>
                <input
                  className="mn-input"
                  placeholder="username"
                  value={remoteUsername}
                  onChange={e => setRemoteUsername(e.target.value)}
                />
              </label>
              <label className="mn-field-label">
                <span>Password {settings?.hasRemotePassword ? '(saved — leave blank to keep)' : ''}</span>
                <input
                  className="mn-input"
                  type="password"
                  placeholder={settings?.hasRemotePassword ? '••••••••' : 'password'}
                  value={remotePassword}
                  onChange={e => setRemotePassword(e.target.value)}
                />
              </label>
            </div>
          )}

          {err && <p className="mn-error-text">{err}</p>}

          <div className="mn-modal-actions">
            <button type="button" className="mn-tb-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="mn-tb-accent" disabled={busy}>
              {busy ? 'Saving…' : 'Save & Reconnect'}
            </button>
          </div>
        </form>
      )}
    </ActionModal>
  );
}
