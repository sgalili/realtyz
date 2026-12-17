import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Square } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { tidyDetail } from './UserActivityDialog';

type Msg = { at: string; role: 'user' | 'assistant'; content: string; channel: string };
export type ReplayTurn = { at: string; channel: string; ask: string; old: string };
type Result = { reply: string; planned: string[]; writes: string[]; error?: string };

const ACTION_HE: Record<string, string> = {
  create_contact: 'פתיחת כרטיס לקוח', update_contact: 'עדכון כרטיס לקוח', delete_contact: 'מחיקת לקוח', merge_contacts: 'איחוד כרטיסים',
  create_property: 'הוספת נכס', update_property: 'עדכון נכס', delete_property: 'מחיקת נכס', create_note: 'הערה', log_call: 'תיעוד שיחה',
  create_reminder: 'תזכורת', create_task: 'מטלה', schedule_tour: 'סיור', update_task: 'עדכון מטלה', update_tour: 'עדכון סיור',
  complete_task: 'סגירת מטלה', delete_task: 'מחיקת מטלה', import_json: 'ייבוא',
};
const TABLE_HE: Record<string, string> = { leads: 'לקוחות', listings: 'נכסים', scheduled_items: 'מטלות', property_tours: 'סיורים', personal_wa_campaign_replies: 'טיוטות וואטסאפ', market_research_logs: 'יומן מחקר' };

/** Each message the user wrote, with Rita's answer at the time. */
export function replayTurns(messages: Msg[]): ReplayTurn[] {
  const turns: ReplayTurn[] = [];
  for (const m of messages) {
    if (m.role === 'user' && m.content.trim()) turns.push({ at: m.at, channel: m.channel, ask: m.content.trim(), old: '' });
    else if (m.role === 'assistant' && turns.length) { const t = turns[turns.length - 1]; t.old = t.old ? `${t.old}\n\n${m.content}` : m.content; }
  }
  return turns;
}

const when = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Super Admin: runs every message a user wrote to Rita through today's Rita on the user's real data, without saving or sending anything. */
/** Opens the replay for one user. */
export function RitaReplayButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return <>
    {/* Manual only: it runs every message through Rita again, which costs AI calls, so an icon and not a background job. */}
    <Button variant="outline" size="icon" className="h-8 w-8 self-start" aria-label="בדיקה חוזרת של השיחות עם ריטה" title="בדיקה חוזרת של השיחות עם ריטה" onClick={() => setOpen(true)}><FlaskConical className="h-4 w-4" /></Button>
    <RitaReplayDialog target={open ? { id, name } : null} onClose={() => setOpen(false)} />
  </>;
}

export function RitaReplayDialog({ target, onClose }: { target: { id: string; name: string } | null; onClose: () => void }) {
  const transcript = useQuery({ queryKey: ['super-admin-rita-transcript', target?.id], enabled: !!target, queryFn: async () => {
    const { data, error } = await (supabase.rpc as any)('super_admin_rita_transcript', { _user_id: target!.id, _limit: 1000 });
    if (error) throw error;
    return (data ?? []) as Msg[];
  } });
  const turns = useMemo(() => replayTurns(transcript.data ?? []), [transcript.data]);
  const [results, setResults] = useState<Record<number, Result>>({});
  const [running, setRunning] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const stop = useRef(false);

  const run = async () => {
    setConfirm(false); stop.current = false; setResults({});
    const history: { role: 'user' | 'assistant'; content: string }[] = [];
    for (let i = 0; i < turns.length && !stop.current; i++) {
      setRunning(i);
      // A new conversation starts after a quiet day, like the real chat.
      if (i > 0 && Date.parse(turns[i].at) - Date.parse(turns[i - 1].at) > 86400000) history.length = 0;
      history.push({ role: 'user', content: turns[i].ask });
      let result: Result;
      try {
        const { data, error } = await supabase.functions.invoke('ai-agent', { body: { messages: history.slice(-12), dry_run_owner_id: target!.id, ui_mode: 'core' } });
        if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'שגיאה');
        const planned = (Array.isArray(data?.actions_executed) ? data.actions_executed : []).map((a: { kind?: string }) => ACTION_HE[a.kind ?? ''] ?? a.kind ?? 'פעולה');
        const writes = (Array.isArray(data?.dry_run_writes) ? data.dry_run_writes : []).map((w: { op: string; table: string }) => TABLE_HE[w.table] ?? w.table);
        result = { reply: String(data?.content ?? ''), planned, writes };
      } catch (e) {
        result = { reply: '', planned: [], writes: [], error: e instanceof Error ? e.message : 'שגיאה' };
      }
      history.push({ role: 'assistant', content: result.reply || '…' });
      setResults(r => ({ ...r, [i]: result }));
    }
    setRunning(null);
  };

  const done = Object.keys(results).length;
  return <Dialog open={!!target} onOpenChange={o => { if (!o) { stop.current = true; onClose(); } }}>
    <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-2xl flex-col overflow-hidden text-right">
      <DialogHeader className="text-right"><DialogTitle className="flex items-center gap-2"><FlaskConical className="h-5 w-5 text-primary" />בדיקה חוזרת של ריטה: {target?.name}</DialogTitle></DialogHeader>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1">כל הודעה של {target?.name} לריטה רצה שוב מול ריטה של היום, על הנתונים האמיתיים שלו. שום דבר לא נשמר ושום הודעה לא נשלחת.</span>
        {running === null
          ? <Button size="sm" className="bg-success text-success-foreground hover:bg-success/90" disabled={!turns.length} onClick={() => setConfirm(true)}>הרצה ({turns.length})</Button>
          : <Button size="sm" variant="outline" className="gap-1" onClick={() => { stop.current = true; }}><Square className="h-3.5 w-3.5" />עצירה ({done}/{turns.length})</Button>}
      </div>
      {transcript.isLoading ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">טוען את השיחות…</p>
        : transcript.isError ? <p role="alert" className="py-6 text-center text-sm text-destructive">טעינת השיחות נכשלה. ייתכן שההרצה החדשה עוד לא הופעלה בדף ההרצות.</p>
        : !turns.length ? <p className="py-6 text-center text-sm text-muted-foreground">אין הודעות לריטה</p>
        : <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pe-1">
          {turns.map((t, i) => {
            const r = results[i];
            return <li key={`${t.at}:${i}`} className="space-y-1.5 rounded-xl border border-border/60 p-2.5 text-sm">
              <p className="flex justify-between gap-2 text-[11px] text-muted-foreground"><span>{t.channel === 'whatsapp' ? 'וואטסאפ' : 'צ׳אט באתר'}</span><span dir="ltr">{when(t.at)}</span></p>
              <p className="whitespace-pre-wrap break-words font-semibold">{t.ask}</p>
              {t.old && <div className="rounded-lg bg-muted/50 p-2"><p className="text-[11px] font-bold text-muted-foreground">ריטה ענתה אז</p><p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{tidyDetail('rita_reply', t.old)}</p></div>}
              {running === i && <p role="status" className="text-xs text-primary">ריטה חושבת…</p>}
              {r && <div className={`rounded-lg p-2 ${r.error ? 'bg-destructive/10' : 'bg-success/10'}`}>
                <p className="text-[11px] font-bold">{r.error ? 'שגיאה' : 'ריטה עונה עכשיו'}</p>
                <p className="whitespace-pre-wrap break-words text-xs">{r.error ?? tidyDetail('rita_reply', r.reply)}</p>
                {(r.planned.length > 0 || r.writes.length > 0) && <p className="mt-1 flex flex-wrap gap-1">
                  {[...new Set([...r.planned, ...r.writes])].map(x => <span key={x} className="rounded-full bg-background px-2 py-0.5 text-[11px]">הייתה מבצעת: {x}</span>)}
                </p>}
              </div>}
            </li>;
          })}
        </ol>}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader><AlertDialogTitle>להריץ מחדש {turns.length} הודעות?</AlertDialogTitle>
            <AlertDialogDescription>ריטה תענה על כל הודעה מחדש, אחת אחרי השנייה. שום דבר לא נשמר אצל {target?.name} ושום הודעה לא נשלחת. כל הודעה היא קריאה אחת למודל.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>ביטול</AlertDialogCancel><Button className="bg-success text-success-foreground hover:bg-success/90" onClick={() => void run()}>הרצה ({turns.length})</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogContent>
  </Dialog>;
}
