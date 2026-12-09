import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toLocalDateTime } from '@/components/tasks/TaskFormDialog';

const DAYS = 14;
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Two-week calendar of the user's tasks of the selected type; picking a day sets the new task's date. */
export function TaskCalendarPanel({ actionType, typeLabel, when, onPick, onCheckAvailability, checking, slots }: {
  actionType: string;
  typeLabel: string | null;
  when: string;
  onPick: (value: string) => void;
  onCheckAvailability: () => void;
  checking: boolean;
  slots: Array<{ start: string; end: string }>;
}) {
  const { user } = useAuth();
  const days = useMemo(() => { const start = new Date(); start.setHours(0, 0, 0, 0); return Array.from({ length: DAYS }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)); }, []);
  const [selected, setSelected] = useState(() => dayKey(new Date()));
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['task-calendar', user?.id, actionType || 'all'],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const from = days[0] ?? new Date();
      const to = new Date(from.getTime() + DAYS * 86400000);
      let q = (supabase as any).from('scheduled_items').select('id,title,scheduled_for,metadata').eq('user_id', user!.id).eq('item_type', 'task').eq('status', 'pending').gte('scheduled_for', from.toISOString()).lt('scheduled_for', to.toISOString()).order('scheduled_for').limit(200);
      if (actionType) q = q.eq('metadata->>action_type', actionType);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; title: string | null; scheduled_for: string }>;
    },
  });
  const byDay = useMemo(() => { const m = new Map<string, typeof items>(); for (const it of items) { const k = dayKey(new Date(it.scheduled_for)); m.set(k, [...(m.get(k) ?? []), it]); } return m; }, [items]);
  const dayItems = byDay.get(selected) ?? [];
  const time = when.split('T')[1] || '09:00';

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3" aria-label="לוח שנה">
      <p className="text-base font-semibold">{typeLabel ? `משימות ${typeLabel}` : 'כל המשימות'} בשבועיים הקרובים</p>
      <div className="grid grid-cols-7 gap-1">
        {days.map(d => {
          const k = dayKey(d); const count = byDay.get(k)?.length ?? 0;
          return <button key={k} type="button" onClick={() => setSelected(k)} aria-pressed={selected === k} className={`flex flex-col items-center rounded-md px-1 py-1.5 text-sm ${selected === k ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'}`}>
            <span>{d.toLocaleDateString('he-IL', { weekday: 'narrow' })}</span>
            <span className="font-bold">{d.getDate()}</span>
            <span className={`h-1.5 w-1.5 rounded-full ${count ? (selected === k ? 'bg-primary-foreground' : 'bg-primary') : 'bg-transparent'}`} />
          </button>;
        })}
      </div>
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : dayItems.length ? <ul className="space-y-1">{dayItems.map(it => <li key={it.id} className="flex justify-between gap-2 rounded-md bg-background px-2 py-1 text-base"><span className="min-w-0 truncate">{it.title || 'משימה'}</span><span dir="ltr" className="shrink-0 text-muted-foreground">{new Date(it.scheduled_for).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul> : <p className="text-base text-muted-foreground">אין משימות ביום זה</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" className="gap-1.5" onClick={() => onPick(`${selected}T${time}`)}><Plus className="h-4 w-4" />הוספה ביום זה</Button>
        <Button type="button" variant="outline" className="gap-1.5" onClick={onCheckAvailability} disabled={checking}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck2 className="h-4 w-4" />}זמינות ביומן Google</Button>
      </div>
      {slots.length > 0 && <div className="grid grid-cols-1 gap-2">{slots.map(slot => <Button key={slot.start} type="button" variant="outline" onClick={() => onPick(toLocalDateTime(slot.start))} className="justify-between">
        <span>{new Date(slot.start).toLocaleDateString('he-IL', { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>
        <span>{new Date(slot.start).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>
        <span className="text-success">פנוי</span>
      </Button>)}</div>}
    </div>
  );
}
