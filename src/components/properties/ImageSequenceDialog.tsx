import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * A photo on the whole screen, on white, with the close button at the top left. The browser's back button
 * closes it and returns to the card, instead of leaving the page.
 */
export function ImageSequenceDialog({ photos, current, onChange, alt = 'תמונת הנכס' }: { photos: string[]; current: string | null; onChange: (url: string | null) => void; alt?: string }) {
  const index = current ? photos.indexOf(current) : -1;
  const move = (delta: number) => {
    if (!photos.length) return;
    onChange(photos[(Math.max(0, index) + delta + photos.length) % photos.length]);
  };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const open = !!current;
  const pushed = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const moveRef = useRef(move);
  moveRef.current = move;

  // One history entry while open: back closes the viewer; the close button undoes that entry.
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ ...(window.history.state ?? {}), imageViewer: true }, '');
    pushed.current = true;
    const onPop = () => { pushed.current = false; onChangeRef.current(null); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onChangeRef.current(null); if (event.key === 'ArrowLeft') moveRef.current(1); if (event.key === 'ArrowRight') moveRef.current(-1); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (pushed.current) { pushed.current = false; window.history.back(); }
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => onChangeRef.current(null);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={alt} dir="rtl" className="fixed inset-0 z-[200] flex items-center justify-center bg-white">
      <div className="relative flex h-full w-full touch-pan-y select-none items-center justify-center"
        onPointerDown={event => { swipe.current = { x: event.clientX, y: event.clientY }; }}
        onPointerUp={event => { const start = swipe.current; swipe.current = null; if (!start) return; const dx = event.clientX - start.x; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(event.clientY - start.y)) move(dx > 0 ? 1 : -1); }}
        onPointerCancel={() => { swipe.current = null; }}>
        <img src={current!} alt={alt} draggable={false} className="max-h-[100dvh] max-w-full object-contain" />
        {photos.length > 1 && <>
          <Button type="button" variant="secondary" size="icon" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full shadow" aria-label="תמונה קודמת" onClick={() => move(-1)}><ChevronRight /></Button>
          <Button type="button" variant="secondary" size="icon" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full shadow" aria-label="תמונה הבאה" onClick={() => move(1)}><ChevronLeft /></Button>
          <span dir="ltr" className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-md bg-muted px-2 py-1 text-xs text-foreground">{index + 1} / {photos.length}</span>
        </>}
      </div>
      <button type="button" onClick={close} aria-label="סגירת התמונה" title="סגירה" className="absolute left-2 top-[max(0.5rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full text-foreground hover:bg-muted"><X className="h-6 w-6" /></button>
    </div>,
    document.body,
  );
}
