import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** Collapsed-by-default row for one Super Admin connection; content mounts only when opened. */
export function AdminConnectionSection({ title, status, tone = 'neutral', children }: { title: string; status?: string; tone?: 'ok' | 'warn' | 'neutral'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const dot = tone === 'ok' ? 'bg-success' : tone === 'warn' ? 'bg-destructive' : 'bg-muted-foreground/40';
  return (
    <section dir="rtl" className="rounded-lg border border-border/60 bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 text-right sm:flex">
        <span className="min-w-0 truncate font-medium">{title}</span>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground sm:ms-auto">
          {status && <><span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />{status}</>}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {open && <div className="border-t border-border/50 p-2">{children}</div>}
    </section>
  );
}
