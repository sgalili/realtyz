import { useState, type ReactNode } from 'react';
import { ChevronDown, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';

export type BulkClientAction = {
  key: string;
  label: string;
  icon: ReactNode;
  /** What will happen, said plainly for the confirmation (the count is shown beside it). */
  summary: (count: number) => string;
  confirmLabel: string;
  run: () => Promise<void> | void;
  danger?: boolean;
  /** Opens its own confirmation (deleting has a dedicated one). */
  ownConfirm?: boolean;
  /** At most this many clients are handled; the confirmation says so. */
  limit?: number;
};

/**
 * The bar shown once clients are selected (by a long press on a row): how many, a single "פעולות" menu with an icon
 * beside every action, and an X to leave selection. Every action first opens a confirmation with a summary of whom it
 * touches, approved by a green button.
 */
export function BulkClientActions({ count, names, actions, onExit, children, total, onToggleAll, unit = { one: 'לקוח', many: 'לקוחות' } }: { count: number; names: string[]; actions: BulkClientAction[]; onExit: () => void; children?: ReactNode; /** With a total: "N נבחרו מתוך M" and one box that selects everyone. */ total?: number; onToggleAll?: () => void; unit?: { one: string; many: string } }) {
  const [pending, setPending] = useState<BulkClientAction | null>(null);
  const [running, setRunning] = useState(false);
  const shown = names.filter(Boolean).slice(0, 5);
  const affected = pending?.limit ? Math.min(count, pending.limit) : count;
  const confirm = async () => {
    if (!pending) return;
    setRunning(true);
    try { await pending.run(); setPending(null); } finally { setRunning(false); }
  };
  return <div role="toolbar" aria-label="פעולות על הנבחרים" className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-primary/5 px-3 py-2 animate-fade-in">
    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="ביטול הבחירה" title="ביטול הבחירה" onClick={onExit}><X className="h-4 w-4" /></Button>
    {onToggleAll && total != null && <Checkbox checked={count >= total && total > 0} onCheckedChange={onToggleAll} aria-label={count >= total ? 'ביטול בחירת הכל' : 'בחירת הכל'} className="h-5 w-5 shrink-0" />}
    <span className="min-w-0 flex-1 truncate text-base font-semibold tabular-nums">{count.toLocaleString('he-IL')} נבחרו{total != null ? ` מתוך ${total.toLocaleString('he-IL')}` : ''}</span>
    {children}
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" className="shrink-0 gap-1.5 text-base" disabled={!count}>פעולות<ChevronDown className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        {actions.map((action, index) => <div key={action.key}>
          {action.danger && index > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => { if (action.ownConfirm) void action.run(); else setPending(action); }} className={cn('gap-2.5 py-2 text-base', action.danger && 'text-destructive focus:text-destructive')}>
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center [&_svg]:h-5 [&_svg]:w-5">{action.icon}</span>
            {action.label}
          </DropdownMenuItem>
        </div>)}
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={!!pending} onOpenChange={open => { if (!open && !running) setPending(null); }}>
      <DialogContent dir="rtl" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg"><span className="inline-flex h-6 w-6 items-center justify-center [&_svg]:h-5 [&_svg]:w-5">{pending?.icon}</span>{pending?.label}</DialogTitle>
          <DialogDescription className="text-base leading-7 text-foreground/80">{pending?.summary(affected)}</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg bg-muted/50 p-3 text-sm leading-6">
          <p className="font-semibold">ישפיע על {affected.toLocaleString('he-IL')} {affected === 1 ? unit.one : unit.many}</p>
          {shown.length > 0 && <p className="text-muted-foreground">{shown.join(', ')}{count > shown.length ? ` ועוד ${(count - shown.length).toLocaleString('he-IL')}` : ''}</p>}
          {pending?.limit && count > pending.limit && <p className="mt-1 text-muted-foreground">בכל פעם עד {pending.limit} {unit.many}. ייבחרו {pending.limit} הראשונים.</p>}
        </div>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button type="button" variant="success" className="gap-1.5" disabled={running} onClick={() => void confirm()}>{running && <Loader2 className="h-4 w-4 animate-spin" />}{pending?.confirmLabel}</Button>
          <Button type="button" variant="outline" disabled={running} onClick={() => setPending(null)}>ביטול</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
