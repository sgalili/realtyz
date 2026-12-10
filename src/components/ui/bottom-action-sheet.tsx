import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const CLOSE_DRAG_DISTANCE = 72;

type BottomActionSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  className?: string;
  handleOnly?: boolean;
  hideTitle?: boolean;
};

/** Shared bottom action card: tap the handle or drag it down to dismiss. */
export function BottomActionSheet({ open, onOpenChange, title, children, className, handleOnly = false, hideTitle = false }: BottomActionSheetProps) {
  const drag = useRef<{ startY: number; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      drag.current = null;
      ignoreClick.current = false;
      setOffset(0);
      setDragging(false);
    }
  }, [open]);

  const close = () => {
    drag.current = null;
    setOffset(0);
    setDragging(false);
    onOpenChange(false);
  };
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (handleOnly) return;
    drag.current = { startY: event.clientY, moved: false };
    ignoreClick.current = false;
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveDrag = (event: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    const distance = Math.max(0, event.clientY - drag.current.startY);
    drag.current.moved ||= distance > 4;
    setOffset(distance);
  };
  const finishDrag = (event: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    const shouldClose = event.clientY - drag.current.startY >= CLOSE_DRAG_DISTANCE;
    ignoreClick.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
    setOffset(0);
    if (shouldClose) onOpenChange(false);
  };

  return <Sheet open={open} onOpenChange={next => { if (next) onOpenChange(true); else close(); }}>
    <SheetContent
      side="bottom"
      handleOnly={handleOnly}
      showClose={!handleOnly}
      dir="rtl"
      closeAriaLabel={`סגירת ${title}`}
      className={cn('mx-auto flex max-h-[85dvh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-t-2xl border-x-0 border-b-0 p-0', className)}
      style={{ transform: offset ? `translateY(${offset}px)` : undefined, transition: dragging ? 'none' : undefined }}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={() => { drag.current = null; setDragging(false); setOffset(0); }}
    >
      <button
        type="button"
        aria-label={handleOnly ? `סגירת ${title} בלחיצה על הידית` : `סגירת ${title} בלחיצה או בגרירה מטה`}
        title={handleOnly ? "לחיצה לסגירה" : "לחיצה או גרירה מטה לסגירה"}
        className="flex h-9 w-full shrink-0 cursor-grab touch-none items-center justify-center bg-transparent active:cursor-grabbing"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={finishDrag}
        onPointerCancel={() => { drag.current = null; setDragging(false); setOffset(0); }}
        onClick={() => {
          if (ignoreClick.current) { ignoreClick.current = false; return; }
          close();
        }}
      >
        <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
      </button>
      <SheetHeader className={hideTitle ? "sr-only" : "shrink-0 px-6 pb-4 pt-1 text-right"}>
        <SheetTitle className="text-xl">{title}</SheetTitle>
      </SheetHeader>
      <div className="min-h-0 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </SheetContent>
  </Sheet>;
}
