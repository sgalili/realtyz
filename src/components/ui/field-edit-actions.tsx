import { useRef, useState, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * App wide rule for a field that saves on its own (no form wide save button):
 * entering the field shows X to leave it (and drop the change); once the value
 * changes a green V appears next to it to save. Leaving the field any other way
 * still saves a change, so nothing typed is lost.
 */
export function FieldEditActions({ children, dirty, onSave, onCancel, className }: {
  children: ReactNode;
  dirty: boolean;
  onSave: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const [active, setActive] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const skip = useRef(false);
  const leave = (save: boolean) => {
    skip.current = true;
    if (save) onSave(); else onCancel();
    (document.activeElement as HTMLElement | null)?.blur();
    setActive(false);
    skip.current = false;
  };
  return (
    <div
      ref={box}
      className={cn('relative', active && (dirty ? '[&_input]:!pl-[68px]' : '[&_input]:!pl-9'), className)}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={(event) => {
        if (box.current?.contains(event.relatedTarget as Node | null)) return;
        setActive(false);
        if (!skip.current && dirty) onSave();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); leave(false); }
        if (event.key === 'Enter' && dirty && (event.target as HTMLElement).tagName === 'INPUT') { event.preventDefault(); leave(true); }
      }}
    >
      {children}
      {active && (
        <div className="absolute inset-y-0 left-1 z-10 flex items-center gap-1">
          {dirty && (
            <button type="button" aria-label="שמירת השינוי" title="שמירה" onPointerDown={(e) => e.preventDefault()} onClick={() => leave(true)} className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#16a34a] text-white hover:bg-[#15803d]">
              <Check className="h-4 w-4" strokeWidth={2.5} />
            </button>
          )}
          <button type="button" aria-label="יציאה מעריכה" title="ביטול" onPointerDown={(e) => e.preventDefault()} onClick={() => leave(false)} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
