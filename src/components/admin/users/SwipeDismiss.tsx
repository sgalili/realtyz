import { useRef, useState, type ReactNode } from 'react';

const KEY = 'toraff:admin-reply-seen';
type Seen = Record<string, string>;
const read = (): Seen => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Seen; } catch { return {}; } };

/** Has this strip (one user, up to one moment) already been seen and put away? */
export function wasSeen(id: string, at: string): boolean {
  const seen = read()[id];
  return !!seen && Date.parse(seen) >= Date.parse(at);
}
export function markSeen(id: string, at: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: at })); } catch { /* private mode */ }
  window.dispatchEvent(new Event('admin-reply-seen'));
}

/** A strip that slides away to the right and stays gone until something newer arrives. */
export function SwipeDismiss({ onDismiss, children, className }: { onDismiss: () => void; children: ReactNode; className?: string }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [gone, setGone] = useState(false);
  const end = () => {
    if (!start.current) return;
    start.current = null;
    if (dx > 80) { setGone(true); window.setTimeout(onDismiss, 180); } else setDx(0);
  };
  return (
    <div
      className={className}
      style={{ transform: `translateX(${gone ? 110 : dx}${gone ? '%' : 'px'})`, opacity: gone ? 0 : 1 - Math.min(dx, 160) / 240, transition: start.current ? 'none' : 'transform 180ms, opacity 180ms', touchAction: 'pan-y' }}
      onPointerDown={(e) => { e.stopPropagation(); start.current = { x: e.clientX, y: e.clientY }; }}
      onTouchStart={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      onPointerMove={(e) => {
        if (!start.current) return;
        const x = e.clientX - start.current.x, y = e.clientY - start.current.y;
        if (Math.abs(y) > Math.abs(x) && Math.abs(x) < 10) return;
        e.stopPropagation();
        setDx(Math.max(0, x));
      }}
      onPointerUp={(e) => { if (dx > 0) e.stopPropagation(); end(); }}
      onPointerCancel={end}
    >
      {children}
    </div>
  );
}
