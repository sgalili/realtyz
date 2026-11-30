import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export function ImageSequenceDialog({ photos, current, onChange, alt = 'תמונת הנכס' }: { photos: string[]; current: string | null; onChange: (url: string | null) => void; alt?: string }) {
  const index = current ? photos.indexOf(current) : -1;
  const move = (delta: number) => {
    if (!photos.length) return;
    onChange(photos[(Math.max(0, index) + delta + photos.length) % photos.length]);
  };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  return <Dialog open={!!current} onOpenChange={open => { if (!open) onChange(null); }}>
    <DialogContent dir="rtl" className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-none items-center justify-center rounded-none border-0 bg-black p-0 text-white sm:rounded-none" onKeyDown={event => { if (event.key === 'ArrowLeft') move(1); if (event.key === 'ArrowRight') move(-1); }}>
      <DialogTitle className="sr-only">{alt}</DialogTitle>
      <div className="relative flex h-full w-full touch-pan-y select-none items-center justify-center"
        onPointerDown={event => { swipe.current = { x: event.clientX, y: event.clientY }; }}
        onPointerUp={event => { const start = swipe.current; swipe.current = null; if (!start) return; const dx = event.clientX - start.x; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(event.clientY - start.y)) move(dx > 0 ? 1 : -1); }}
        onPointerCancel={() => { swipe.current = null; }}>
        {current && <img src={current} alt={alt} draggable={false} className="max-h-[100dvh] w-full object-contain" />}
        {photos.length > 1 && <>
          <Button type="button" variant="secondary" size="icon" className="absolute right-2 top-1/2 -translate-y-1/2" aria-label="תמונה קודמת" onClick={() => move(-1)}><ChevronRight /></Button>
          <Button type="button" variant="secondary" size="icon" className="absolute left-2 top-1/2 -translate-y-1/2" aria-label="תמונה הבאה" onClick={() => move(1)}><ChevronLeft /></Button>
          <span dir="ltr" className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-background/90 px-2 py-1 text-xs text-foreground">{index + 1} / {photos.length}</span>
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}