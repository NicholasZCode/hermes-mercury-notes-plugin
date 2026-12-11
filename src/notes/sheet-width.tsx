import { useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

const KEY = 'mercury-notes.space.sheet';
export const SHEET_DEFAULT = 740;
export const SHEET_MIN = 460;

function readWidth(): number {
  try {
    const value = Number(localStorage.getItem(KEY));
    return Number.isFinite(value) && value >= SHEET_MIN ? value : SHEET_DEFAULT;
  } catch {
    return SHEET_DEFAULT;
  }
}

/**
 * Space-mode expandable/contractable glass sheet width.
 * Both side edges glow on hover and drag the sheet wider or narrower symmetrically
 * around its center (460px up to the scroll container); double-click resets to 740px.
 */
export function useSheetWidth() {
  const [width, setWidth] = useState(readWidth);
  const [live, setLive] = useState<number | null>(null);

  const save = (next: number) => {
    setWidth(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const maxFor = (element: Element) =>
    Math.max(SHEET_MIN, (element.closest('.mn-doc')?.parentElement?.clientWidth ?? 1200) - 56);

  const edgeProps = (sign: -1 | 1) => ({
    role: 'separator' as const,
    'aria-orientation': 'vertical' as const,
    'aria-label': 'Resize note sheet',
    'aria-valuenow': live ?? width,
    tabIndex: 0,
    'data-side': sign < 0 ? 'start' : 'end',
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const target = event.currentTarget;
      const from = event.clientX;
      const max = maxFor(target);
      const start = Math.min(width, max);
      target.setPointerCapture(event.pointerId);
      let current = start;
      const move = (e: PointerEvent) => {
        current = Math.round(Math.max(SHEET_MIN, Math.min(max, start + sign * 2 * (e.clientX - from))));
        setLive(current);
      };
      const up = () => {
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
        target.removeEventListener('pointercancel', up);
        setLive(null);
        save(current);
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
      target.addEventListener('pointercancel', up);
    },
    onDoubleClick: () => save(SHEET_DEFAULT),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const by = event.key === 'ArrowRight' ? 24 : event.key === 'ArrowLeft' ? -24 : 0;
      if (!by) return;
      event.preventDefault();
      save(Math.max(SHEET_MIN, Math.min(maxFor(event.currentTarget), width + by * sign)));
    },
  });

  return {
    width: live ?? width,
    resizing: live !== null,
    edges: (
      <>
        {([-1, 1] as const).map(sign => (
          <div key={sign} className="mn-sheet-edge" title="Drag to resize page (double-click to reset)" {...edgeProps(sign)}>
            <span aria-hidden="true" />
          </div>
        ))}
      </>
    ),
  };
}
