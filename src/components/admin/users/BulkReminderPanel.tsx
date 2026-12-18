import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { joinReminderLine } from './UserNudgeDialog';

type Account = { id: string; full_name: string | null; phone: string | null; gender?: string | null };

/** The ready reminder of every selected account, sent at once through the official TORAFF WhatsApp (an approved Meta template), in batches. */
export function BulkReminderPanel({ accounts, adminName, onClose, onDone }: { accounts: Account[]; adminName: string; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; failed: number; done: number } | null>(null);
  // Both reminder templates as Meta sees them now, so a blocked send always says why and what to do.
  const status = useQuery({ queryKey: ['rita-engage-status'], staleTime: 30_000, refetchInterval: 60_000, queryFn: async () => { const { data } = await supabase.functions.invoke('rita-engage', { body: { action: 'status' } }); return (data ?? {}) as { template?: string; team?: string }; } });
  const register = useMutation({
    mutationFn: async () => { const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'register' } }); if (error || (data as { error?: string })?.error) throw new Error((data as { error?: string })?.error || 'ההגשה נכשלה'); },
    onSuccess: () => { toast.success('התבניות נשלחו לאישור של Meta'); void status.refetch(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const ready = status.data?.template === 'APPROVED' || status.data?.team === 'APPROVED';
  const canSubmit = !!status.data && !ready && [status.data.template, status.data.team].some(t => t === 'NOT_REGISTERED' || t === 'REJECTED');
  const withPhone = accounts.filter(a => String(a.phone ?? '').replace(/\D/g, '').length >= 9);

  const run = async () => {
    setBusy(true);
    try {
      const st = await supabase.functions.invoke('rita-engage', { body: { action: 'status' } });
      const d = (st.data ?? {}) as { template?: string; team?: string };
      const who = d.template === 'APPROVED' ? 'rita' : d.team === 'APPROVED' ? 'self' : null;
      if (!who) { toast.error('אין כרגע תבנית מאושרת לתזכורת בוואטסאפ הרשמי'); return; }
      let sent = 0, failed = 0, done = 0;
      setProgress({ sent, failed, done });
      for (let i = 0; i < withPhone.length; i += 20) {
        const chunk = withPhone.slice(i, i + 20).map(a => ({ a, line: joinReminderLine({ ...a, gender: a.gender === 'female' ? 'female' : 'male' } as never, who === 'self').replace(/\s*\n+\s*/g, ' ').trim() }));
        const { data, error } = await supabase.functions.invoke('rita-engage', { body: { action: 'send', via: 'official', ...(who === 'self' ? { as_who: 'self', sender: adminName || 'צוות' } : { template: 'toraff_rita_checkin_v1' }), items: chunk.map(c => ({ user_id: c.a.id, text: c.line })) } });
        const results = (data as { results?: { user_id?: string; whatsapp: string }[] } | null)?.results ?? [];
        const notes: Record<string, unknown>[] = [];
        chunk.forEach((c, k) => {
          const ok = !error && !!(results.find(r => r.user_id === c.a.id) ?? results[k])?.whatsapp?.startsWith('sent');
          if (ok) { sent += 1; notes.push({ user_id: user!.id, thread_key: `admin-user:${c.a.id}`, platform: 'whatsapp', action_type: 'note', actor_type: 'human', actor_id: user!.id, actor_label: 'סופר אדמין', content: `${who === 'rita' ? 'הוואטסאפ הרשמי של TORAFF, בשם ריטה' : 'הוואטסאפ הרשמי של TORAFF'}:\n${c.line}`, metadata: { source: 'super_admin_user_note', kind: 'nudge', target_user_id: c.a.id, lead_id: null } }); }
          else failed += 1;
        });
        if (notes.length) await (supabase as any).from('interaction_activity_log').insert(notes);
        done += chunk.length;
        setProgress({ sent, failed, done });
      }
      void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] });
      void qc.invalidateQueries({ queryKey: ['admin-invite-delivery'] });
      if (failed) toast.error(`נשלחו ${sent} תזכורות, ${failed} לא נשלחו`); else toast.success(`נשלחו ${sent} תזכורות מהוואטסאפ הרשמי של TORAFF`);
      onDone();
    } catch (e) {
      toast.error((e as Error).message || 'השליחה נכשלה');
    } finally { setBusy(false); }
  };

  return <div dir="rtl" className="mt-2 space-y-2 rounded-xl border bg-card p-3 text-sm shadow-sm">
    <div className="flex items-center gap-2"><b className="flex-1">שליחת תזכורת</b><button type="button" aria-label="סגירה" title="סגירה" disabled={busy} onClick={onClose} className="rounded-full p-1 hover:bg-muted"><X className="h-4 w-4" /></button></div>
    <p className="text-muted-foreground">התזכורת המוכנה בכל כרטיס תישלח מהוואטסאפ הרשמי של TORAFF, בתבנית מאושרת.{withPhone.length < accounts.length ? ` ${accounts.length - withPhone.length} בלי מספר טלפון ולא יקבלו.` : ''}</p>
    {status.data && !ready && <div className="space-y-1 rounded-md bg-muted/60 p-2 text-xs">
      <p>תבנית בשם ריטה: <b>{templateLabel(status.data.template)}</b></p>
      <p>תבנית בשם הצוות: <b>{templateLabel(status.data.team)}</b></p>
      <p className="text-muted-foreground">אפשר לשלוח מיד כשאחת מהן מאושרת. Meta מאשרת בדרך כלל תוך דקות ועד 24 שעות.</p>
      {canSubmit && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={register.isPending} onClick={() => register.mutate()}>{register.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'הגשה לאישור של Meta'}</Button>}
    </div>}
    {progress && <p role="status" className="tabular-nums">נשלחו {progress.sent} מתוך {withPhone.length}{progress.failed ? ` · ${progress.failed} נכשלו` : ''}</p>}
    <div className="flex items-center gap-2">
      <Button size="sm" className="btn-green-3d" disabled={busy || !withPhone.length || !ready} onClick={() => void run()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : `שליחה עכשיו (${withPhone.length})`}</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>ביטול</Button>
    </div>
  </div>;
}

function templateLabel(status: string | undefined) {
  switch (status) {
    case 'APPROVED': return 'מאושרת';
    case 'PENDING': case 'IN_APPEAL': return 'בבדיקה אצל Meta';
    case 'REJECTED': return 'נדחתה. אפשר להגיש מחדש';
    case 'NOT_REGISTERED': return 'עוד לא הוגשה';
    case 'PAUSED': case 'DISABLED': return 'הושהתה על ידי Meta';
    default: return 'לא ידוע כרגע';
  }
}
