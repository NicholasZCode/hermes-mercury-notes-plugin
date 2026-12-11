import {
  PALETTE_AREA,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  atom,
  host,
  type PluginContext,
} from '@hermes/plugin-sdk';
import { NotesApi } from './api-adapter';
import { NotesWorkspace } from './notes/NotesWorkspace';
import { MERCURY_NOTES_CSS } from './styles';

const STYLE_ID = 'hermes-mercury-notes-styles';

function ensureStyles(): () => void {
  if (typeof document === 'undefined') return () => {};
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  // Always update textContent on reload so new CSS rules take effect immediately.
  el.textContent = MERCURY_NOTES_CSS;
  return () => {
    const existing = document.getElementById(STYLE_ID);
    if (existing) existing.remove();
  };
}

export default {
  id: 'mercury-notes',
  name: 'Mercury Notes',
  register(ctx: PluginContext) {
    const removeStyles = ensureStyles();
    const api = new NotesApi(ctx);
    const selectedPageAtom = atom<string>('');

    const disposers = [
      removeStyles,

      // Option C — Full-page Notes route on the left rail
      ctx.register({
        id: 'mercury-notes-route',
        area: ROUTES_AREA,
        data: { path: '/mercury-notes' },
        render: () => (
          <NotesWorkspace ctx={ctx} api={api} mode="full" selectedPageAtom={selectedPageAtom} />
        ),
      }),

      ctx.register({
        id: 'mercury-notes-nav',
        area: SIDEBAR_NAV_AREA,
        order: 35,
        data: {
          path: '/mercury-notes',
          label: 'Mercury Notes',
          codicon: 'book',
        },
      }),

      // Option C — Dockable Side Pane beside Chat
      ctx.register({
        id: 'mercury-notes-pane',
        area: 'panes',
        title: 'Mercury Notes',
        data: {
          placement: 'right',
          width: '480px',
        },
        render: () => (
          <NotesWorkspace ctx={ctx} api={api} mode="pane" selectedPageAtom={selectedPageAtom} />
        ),
      }),

      // Command palette shortcut
      ctx.register({
        id: 'mercury-notes-open-cmd',
        area: PALETTE_AREA,
        data: {
          label: 'Open Mercury Notes',
          category: 'Notes',
          run: () => {
            if (typeof document !== 'undefined') {
              (host ?? ctx.host)?.navigate('/mercury-notes');
            }
          },
        },
      }),
    ];

    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  },
};
