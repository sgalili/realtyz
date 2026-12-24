import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { QueueItem } from '@/lib/brokerInviteQueue';

type Range = 'today' | '3d' | '7d' | '14d' | '30d' | 'custom';
const RANGES: [Range, string][] = [['today', 'היום'], ['3d', '3 ימים'], ['7d', 'שבוע'], ['14d', 'שבועיים'], ['30d', 'חודש'], ['custom', 'מתאריך עד תאריך']];
const dayStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
const DAY = 86_400_000;

/** From when to when a range covers, in local time; days count back from the start of today. */
export function rangeBounds(range: Range, from: string, to: string, now = new Date()): [number, number] {
  const today = dayStart(now);
  if (range === 'custom') return [from ? dayStart(new Date(from)) : 0, to ? dayStart(new Date(to)) + DAY : today + DAY];
  const days = { today: 1, '3d': 3, '7d': 7, '14d': 14, '30d': 30 }[range];
  return [today - (days - 1) * DAY, today + DAY];
}

/** The total of invitations sent, in orange beside the batch button; a tap opens the list by date range. */
export function InvitesSentCounter({ items }: { items: QueueItem[] }) {
  const sent = useMemo(() => items.filter(i => i.status === 'sent').sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [items]);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<Range>('today');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [start, end] = rangeBounds(range, from, to);
  const shown = sent.filter(i => { const t = Date.parse(i.updated_at); return t >= start && t < end; });
  const ids = shown.slice(0, 300).map(i => i.broker_id);
  const names = useQuery({ queryKey: ['invite-sent-names', ids.join(',')], enabled: open && ids.length > 0, staleTime: 60_000,
    queryFn: async () => { const { data, error } = await supabase.from('profiles').select('id,full_name').in('id', ids); if (error) throw error; return new Map((data ?? []).map(p => [p.id, p.full_name ?? ''])); } });
  if (!sent.length) return null;
  return <>
    <button type="button" onClick={() => setOpen(true)} title="הזמנות שנשלחו" aria-label={`${sent.length} הזמנות נשלחו`}
      className="inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-bold tabular-nums text-white" style={{ backgroundColor: '#f97316' }}>{sent.length}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto text-right">
      <DialogHeader><DialogTitle>הזמנות שנשלחו</DialogTitle><DialogDescription>בחירת טווח מציגה רק את ההזמנות שנשלחו בו.</DialogDescription></DialogHeader>
      <div className="flex flex-wrap gap-1.5">{RANGES.map(([k, label]) => <button key={k} type="button" onClick={() => setRange(k)}
        className={cn('rounded-full px-3 py-1 text-sm font-semibold', range === k ? 'text-white' : 'bg-muted text-muted-foreground')} style={range === k ? { backgroundColor: '#f97316' } : undefined}>{label}</button>)}</div>
      {range === 'custom' && <div className="flex items-center gap-2 text-sm"><span>מ</span><Input type="date" className="h-9" value={from} onChange={e => setFrom(e.target.value)} /><span>עד</span><Input type="date" className="h-9" value={to} onChange={e => setTo(e.target.value)} /></div>}
      <p className="text-base">נשלחו: <b className="tabular-nums" style={{ color: '#f97316' }}>{shown.length}</b></p>
      {shown.length > 0 && <ul className="divide-y rounded-md border text-sm">{shown.slice(0, 300).map(i => <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="truncate">{names.data?.get(i.broker_id) || 'מתווך'}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{new Date(i.updated_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>}
    </DialogContent></Dialog>
  </>;
}
