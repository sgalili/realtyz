import { createContext, useContext, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Div = { children?: ReactNode; className?: string; dir?: string };

// The inline parts are fixed components: creating them per render would remount the whole form,
// and every field would lose focus after each typed character.
const InlineClose = createContext<(() => void) | undefined>(undefined);

function InlineRoot({ open, onOpenChange, children }: { open: boolean; onOpenChange?: (v: boolean) => void; children?: ReactNode }) {
  if (!open) return null;
  return <InlineClose.Provider value={onOpenChange ? () => onOpenChange(false) : undefined}>{children}</InlineClose.Provider>;
}
function InlineContent({ children, className, dir }: Div) {
  const onClose = useContext(InlineClose);
  return (
    <section dir={dir ?? 'rtl'} className={cn('relative space-y-3 rounded-xl border border-border bg-card p-4 text-right', className, 'max-h-none overflow-visible')}>
      {onClose && <button type="button" data-inline-close aria-label="סגירה" onClick={onClose} className="absolute end-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-muted"><X className="h-5 w-5" /></button>}
      {children}
    </section>
  );
}
function InlineHeader({ children, className }: Div) { return <div className={cn('space-y-1 pe-8', className)}>{children}</div>; }
function InlineTitle({ children, className }: Div) { return <h3 className={cn('text-lg font-bold', className)}>{children}</h3>; }
function InlineDescription({ children, className }: Div) { return <p className={cn('text-base text-muted-foreground', className)}>{children}</p>; }
function InlineFooter({ children, className }: Div) { return <div className={cn('flex gap-2 pt-2', className)}>{children}</div>; }

const POPUP_PARTS = { Root: Dialog, Content: DialogContent, Header: DialogHeader, Title: DialogTitle, Description: DialogDescription, Footer: DialogFooter };
const INLINE_PARTS = { Root: InlineRoot, Content: InlineContent, Header: InlineHeader, Title: InlineTitle, Description: InlineDescription, Footer: InlineFooter };

/**
 * Same dialog parts, rendered as a section inside the page when inline is true.
 * Lets one form open as a popup elsewhere and in place on the client card.
 * The inline close button calls the Root's onOpenChange(false).
 */
export function dialogParts(inline: boolean) {
  return inline ? INLINE_PARTS : POPUP_PARTS;
}
