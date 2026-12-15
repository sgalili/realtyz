import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Div = { children?: ReactNode; className?: string; dir?: string };

/**
 * Same dialog parts, rendered as a section inside the page when inline is true.
 * Lets one form open as a popup elsewhere and in place on the client card.
 */
export function dialogParts(inline: boolean, onClose?: () => void) {
  if (!inline) return { Root: Dialog, Content: DialogContent, Header: DialogHeader, Title: DialogTitle, Description: DialogDescription, Footer: DialogFooter };
  return {
    Root: ({ open, children }: { open: boolean; onOpenChange?: (v: boolean) => void; children?: ReactNode }) => (open ? <>{children}</> : null),
    Content: ({ children, className, dir }: Div) => (
      <section dir={dir ?? 'rtl'} className={cn('relative space-y-3 rounded-xl border border-border bg-card p-4 text-right', className, 'max-h-none overflow-visible')}>
        {onClose && <button type="button" data-inline-close aria-label="סגירה" onClick={onClose} className="absolute end-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-muted"><X className="h-5 w-5" /></button>}
        {children}
      </section>
    ),
    Header: ({ children, className }: Div) => <div className={cn('space-y-1 pe-8', className)}>{children}</div>,
    Title: ({ children, className }: Div) => <h3 className={cn('text-lg font-bold', className)}>{children}</h3>,
    Description: ({ children, className }: Div) => <p className={cn('text-base text-muted-foreground', className)}>{children}</p>,
    Footer: ({ children, className }: Div) => <div className={cn('flex gap-2 pt-2', className)}>{children}</div>,
  };
}
