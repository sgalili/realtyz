import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';

/** Multi select shared by every card on the Super Admin users page, the waiting broker queue included. */
export type AdminSelection = {
  selecting: boolean;
  isSelected: (id: string) => boolean;
  canSelect: (id: string) => boolean;
  toggle: (id: string) => void;
  /** A long press starts selecting with this card marked. */
  start: (id: string) => void;
  /** The cards a list shows now, for "select all". */
  reportVisible: (ids: string[]) => void;
};

export const AdminSelectionContext = createContext<AdminSelection | null>(null);
export const useAdminSelection = () => useContext(AdminSelectionContext);

/** Long press (550ms) marks a card; while selecting, any tap on the card toggles it and nothing inside it runs. */
export function useSelectableCard(id: string) {
  const sel = useAdminSelection();
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  useEffect(() => () => { if (press.current) clearTimeout(press.current.timer); }, []);
  if (!sel || !sel.canSelect(id)) return { selected: false, props: {} };
  const clear = () => { if (press.current && !press.current.fired) { clearTimeout(press.current.timer); press.current = null; } };
  return {
    selected: sel.isSelected(id),
    props: {
      onPointerDown: (e: RPointerEvent) => {
        if (e.button !== 0 || sel.selecting) return;
        const timer = window.setTimeout(() => { if (press.current) press.current.fired = true; sel.start(id); navigator.vibrate?.(30); }, 550);
        press.current = { timer, x: e.clientX, y: e.clientY, fired: false };
      },
      onPointerMove: (e: RPointerEvent) => { const p = press.current; if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) clear(); },
      onPointerUp: clear,
      onPointerCancel: clear,
      onClickCapture: (e: RMouseEvent) => {
        if (press.current?.fired) { press.current = null; e.preventDefault(); e.stopPropagation(); return; }
        if (sel.selecting) { e.preventDefault(); e.stopPropagation(); sel.toggle(id); }
      },
      onContextMenu: (e: RMouseEvent) => { if (press.current?.fired || sel.selecting) e.preventDefault(); },
    },
  };
}

/** Where a page wants its multi-select bar: right above its cards, under the page's own bars. */
export function SelectionSlot() {
  return <div data-selection-slot="" className="sticky top-0 z-30 empty:hidden" />;
}
/** The multi-select bar: always at the top of the page, above the cards, in the page's slot (or in place when it has none). */
export function SelectionBar({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setSlot(document.querySelector<HTMLElement>('[data-selection-slot]')); }, []);
  const bar = <div dir="rtl" role="toolbar" aria-label="בחירה מרובה" className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2 shadow-[0_4px_16px_rgba(15,23,42,0.12)]">{children}</div>;
  return slot ? createPortal(bar, slot) : <div className="sticky top-0 z-30">{bar}</div>;
}
