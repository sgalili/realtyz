import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Button } from '@/components/ui/button';
import { invalidateLiveData } from '@/lib/liveSync';

type Suggestion = { id: string; lead_id: string | null; action_type: string; title: string; due_at: string | null; evidence: string | null; source: string; leads?: { full_name: string | null } | null };

const TYPE_HE: Record<string, string> = { meeting: 'סיור או פגישה', call: 'שיחה', reminder: 'תזכורת', follow_up: 'מעקב', property_search: 'חיפוש נכס', status_check: 'בדיקת מצב', signature: 'חתימה' };
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : 'בלי תאריך';

/** Tasks a client's WhatsApp message implied: nothing is created until the broker approves. */
export function SuggestedTasksCard() {
  const ownerId = useActiveWorkspaceOwnerId();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: rows = [] } = useQuery({
    queryKey: ['task-suggestions', ownerId], enabled: !!ownerId, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase.from as any)('task_suggestions').select('id, lead_id, action_type, title, due_at, evidence, source, leads(full_name)')
        .eq('workspace_owner_id', ownerId).eq('status', 'suggested').order('created_at', { ascending: false }).limit(30);
      if (error) return [];
      return (data ?? []) as Suggestion[];
    },
  });
  if (!rows.length) return null;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['task-suggestions', ownerId] }); invalidateLiveData(qc); };
  const approve = async (ids: string[]) => {
    setBusy(true);
    let done = 0;
    for (const s of rows.filter(r => ids.includes(r.id))) {
      const { data: item, error } = await supabase.from('scheduled_items').insert({
        user_id: ownerId!, title: s.title, content: s.evidence ? `${s.source === 'call_summary' ? 'מתוך סיכום השיחה' : 'מתוך הודעת הלקוח'}: ${s.evidence}` : s.title, item_type: 'task', channel: 'internal', status: 'pending',
        scheduled_for: s.due_at ?? new Date().toISOString(),
        metadata: { lead_id: s.lead_id, action_type: s.action_type, priority: 'medium', source: 'task_suggestion', suggestion_id: s.id },
      } as any).select('id').maybeSingle();
      if (error) continue;
      await (supabase.from as any)('task_suggestions').update({ status: 'approved', scheduled_item_id: item?.id ?? null, decided_at: new Date().toISOString() }).eq('id', s.id);
      done++;
    }
    setBusy(false); setConfirm(null); refresh();
    if (done) toast.success(done === 1 ? 'המטלה נוצרה' : `נוצרו ${done} מטלות`); else toast.error('היצירה נכשלה. נסו שוב.');
  };
  const dismiss = async (id: string) => {
    await (supabase.from as any)('task_suggestions').update({ status: 'dismissed', decided_at: new Date().toISOString() }).eq('id', id);
    refresh();
  };
  return <section aria-label="מטלות מוצעות לאישור" className="mb-3 space-y-2 rounded-xl border border-violet-300/60 bg-violet-50/60 p-3 dark:bg-violet-950/20">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-violet-800 dark:text-violet-200">{rows.length === 1 ? 'מטלה אחת מוצעת מהודעות לקוחות' : `${rows.length} מטלות מוצעות מהודעות לקוחות`}</h2>
      {rows.length > 1 && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setConfirm(rows.map(r => r.id))}>אישור הכול</Button>}
    </div>
    {confirm && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-background p-2 text-sm">
      <span className="font-semibold">{confirm.length === 1 ? 'ליצור מטלה אחת?' : `ליצור ${confirm.length} מטלות?`}</span>
      <Button size="sm" className="h-7 bg-success text-success-foreground hover:bg-success/90" disabled={busy} onClick={() => void approve(confirm)}>{busy ? 'יוצרת…' : confirm.length === 1 ? 'יצירת מטלה' : `יצירת ${confirm.length} מטלות`}</Button>
      <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>ביטול</Button>
    </div>}
    <ul className="space-y-1.5">
      {rows.map(s => <li key={s.id} className="flex items-start gap-2 rounded-lg bg-background p-2">
        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{s.title}</p>
          <p className="text-xs text-muted-foreground">{TYPE_HE[s.action_type] ?? 'מטלה'} · {when(s.due_at)}{s.leads?.full_name ? ` · ${s.leads.full_name}` : ''}</p>
          {s.evidence && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">"{s.evidence}"</p>}
        </div>
        <button type="button" aria-label="אישור המטלה" title="אישור" className="rounded-full p-1 text-success hover:bg-success/10" onClick={() => setConfirm([s.id])}><Check className="h-5 w-5" /></button>
        <button type="button" aria-label="דחיית ההצעה" title="לא צריך" className="rounded-full p-1 text-muted-foreground hover:bg-muted" onClick={() => void dismiss(s.id)}><X className="h-5 w-5" /></button>
      </li>)}
    </ul>
  </section>;
}
