import { useEffect, useState } from 'react';
import { useNavigate } from '@/lib/router-compat';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { markRitaDraftSent } from '@/hooks/useRitaDrafts';
import type { RitaMode } from '@/lib/ritaMode';

type Findings = { unanswered: boolean; silent_days: number | null; open_tasks: { title: string; overdue: boolean }[]; next_meeting: { title: string } | null };
type Result = { draft_id: string; text: string; findings: Findings };

/** After a client moves from notify only to semi or full auto: Rita reads where things stand and proposes an opening message that waits for approval. */
export function RitaKickoffDialog({ leadId, leadName, mode, identity, open, onOpenChange }: { leadId: string; leadName?: string | null; mode: Exclude<RitaMode, 'off'>; identity: 'self' | 'rita'; open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    setResult(null); setError(false);
    void supabase.functions.invoke('rita-kickoff', { body: { lead_id: leadId, mode, identity } }).then(({ data, error: e }) => {
      if (e || !data?.draft_id) setError(true); else { setResult(data as Result); void qc.invalidateQueries({ queryKey: ['rita-drafts'] }); }
    });
  }, [open, leadId, mode, identity]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = result?.findings;
  const overdue = f?.open_tasks.filter(t => t.overdue).length ?? 0;
  const lines = f ? [
    f.unanswered ? 'ההודעה האחרונה של הלקוח עוד לא נענתה' : null,
    f.silent_days != null ? (f.silent_days === 0 ? 'הייתה שיחה היום' : `${f.silent_days} ימים בלי שיחה`) : 'עוד לא הייתה שיחה עם הלקוח',
    f.open_tasks.length ? `${f.open_tasks.length} משימות פתוחות${overdue ? `, ${overdue} באיחור` : ''}` : null,
    f.next_meeting ? `פגישה קרובה: ${f.next_meeting.title}` : null,
  ].filter(Boolean) as string[] : [];
  const close = () => onOpenChange(false);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent dir="rtl" className="max-w-md text-right" onClick={e => e.stopPropagation()}>
      <DialogHeader className="text-right">
        <DialogTitle>התנעה של ריטה{leadName ? ` מול ${leadName.trim().split(/\s+/)[0]}` : ''}</DialogTitle>
        <DialogDescription>{mode === 'autopilot' ? 'מהאישור הזה והלאה ריטה ממשיכה לבד.' : 'מעכשיו ריטה מכינה לך כל תשובה לאישור.'} קודם בדקתי איפה הדברים עומדים.</DialogDescription>
      </DialogHeader>
      {!result && !error && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />ריטה סורקת את השיחה והמשימות…</p>}
      {error && <p role="alert" className="text-sm text-destructive">לא הצלחתי להכין הודעת התנעה. אפשר לכתוב ללקוח מהצ'אט כרגיל.</p>}
      {result && <div className="space-y-3 text-sm">
        {lines.length > 0 && <ul className="list-inside list-disc space-y-0.5 text-muted-foreground">{lines.map(l => <li key={l}>{l}</li>)}</ul>}
        <div><p className="mb-1 text-xs font-semibold text-primary">ההודעה שהכנתי לפתיחה</p><p className="whitespace-pre-wrap rounded-xl bg-muted/50 p-3 leading-relaxed">{result.text}</p></div>
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => { void markRitaDraftSent(result.draft_id, 'rejected').then(() => qc.invalidateQueries({ queryKey: ['rita-drafts'] })); close(); }}>לא עכשיו</Button>
          <Button className="bg-success text-success-foreground hover:bg-success/90" onClick={() => { close(); navigate(`/inbox?lead=${leadId}&channel=whatsapp`); }}>לאישור ושליחה בצ'אט (1)</Button>
        </div>
      </div>}
    </DialogContent>
  </Dialog>;
}
