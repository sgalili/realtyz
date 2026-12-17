import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Row = { user_id: string; name: string; status: string; text: string; whatsapp: string; error?: string };
const STATUS_HE: Record<string, string> = { new: 'חדש', active: 'פעיל', dormant: 'רדום', stuck: 'תקוע' };
const WA_HE: Record<string, string> = { free: 'וואטסאפ ובצ\'אט', template: 'וואטסאפ ובצ\'אט', waiting_template: 'בצ\'אט, וואטסאפ אחרי אישור התבנית', none: 'רק בצ\'אט של ריטה' };
const BATCH = 25;

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('rita-engage', { body });
  if (error || data?.error) throw new Error(typeof data?.error === 'string' ? data.error : error?.message ?? 'הפעולה נכשלה');
  return data;
}

/** Super Admin: Rita writes each chosen user a short personal message that fits their status and history, shown for approval before anything is sent. */
export function RitaInviteDialog({ ids, factsOf, nameOf, open, onOpenChange, onDone }: {
  ids: string[];
  factsOf: (id: string) => { status: string; facts: string };
  nameOf: (id: string) => string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [template, setTemplate] = useState('');
  useEffect(() => {
    if (!open) return;
    let stop = false;
    setRows([]); setLoading(true);
    (async () => {
      for (let i = 0; i < ids.length && !stop; i += BATCH) {
        const items = ids.slice(i, i + BATCH).map(id => ({ user_id: id, ...factsOf(id) }));
        try {
          const data = await call({ action: 'preview', items });
          setTemplate(data.template);
          const statusOf = new Map(items.map(x => [x.user_id, x.status]));
          if (!stop) setRows(r => [...r, ...(data.items as Row[]).filter(x => !x.error).map(x => ({ ...x, name: x.name || nameOf(x.user_id), status: statusOf.get(x.user_id) ?? '' }))]);
        } catch (e) { toast.error(e instanceof Error ? e.message : 'ההכנה נכשלה'); break; }
      }
      if (!stop) setLoading(false);
    })();
    return () => { stop = true; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    setSending(true);
    let app = 0, wa = 0, failed = 0;
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const data = await call({ action: 'send', items: rows.slice(i, i + BATCH).map(r => ({ user_id: r.user_id, text: r.text })) });
        for (const r of data.results as { app: boolean; whatsapp: string }[]) { if (r.app) app++; if (r.whatsapp.startsWith('sent')) wa++; if (r.whatsapp === 'failed') failed++; }
      }
      toast.success(`ריטה פנתה ל${app} משתמשים${wa ? `, ${wa} מהם גם בוואטסאפ` : ''}`);
      if (failed) toast.error(`${failed} הודעות וואטסאפ לא נשלחו`);
      void qc.invalidateQueries({ queryKey: ['super-admin-user-notes'] });
      onDone(); onOpenChange(false);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'השליחה נכשלה'); }
    finally { setSending(false); }
  };
  const register = async () => { try { const d = await call({ action: 'register' }); setTemplate(d.status); toast.success('התבנית נשלחה לאישור Meta'); } catch (e) { toast.error(e instanceof Error ? e.message : 'הרישום נכשל'); } };

  return <Dialog open={open} onOpenChange={o => { if (!sending) onOpenChange(o); }}>
    <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col text-right">
      <DialogHeader className="text-right">
        <DialogTitle>הזמנה אישית של ריטה</DialogTitle>
        <DialogDescription>לכל משתמש הודעה קצרה משלו, לפי המצב וההיסטוריה שלו. היא תופיע בצ'אט של ריטה במערכת, ובוואטסאפ הרשמי כשאפשר.</DialogDescription>
      </DialogHeader>
      {template && template !== 'APPROVED' && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
        <span className="flex-1">{template === 'NOT_REGISTERED' ? 'תבנית הוואטסאפ עוד לא נשלחה לאישור, אז בינתיים רק מי שכתב לריטה במהלך 24 השעות האחרונות יקבל וואטסאפ.' : 'תבנית הוואטסאפ ממתינה לאישור Meta, אז בינתיים רק מי שכתב לריטה במהלך 24 השעות האחרונות יקבל וואטסאפ.'}</span>
        {template === 'NOT_REGISTERED' && <Button size="sm" variant="outline" className="h-7" onClick={() => void register()}>שליחה לאישור Meta</Button>}
      </div>}
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {rows.map(r => <li key={r.user_id} className="rounded-xl border p-2.5 text-sm">
          <div className="mb-1 flex items-center gap-2">
            <span className="font-semibold">{r.name}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{STATUS_HE[r.status] ?? r.status}</span>
            <span className="text-[11px] text-muted-foreground">{WA_HE[r.whatsapp] ?? ''}</span>
            <button type="button" className="ms-auto text-muted-foreground hover:text-destructive" aria-label={`הסרת ${r.name}`} onClick={() => setRows(x => x.filter(y => y.user_id !== r.user_id))}><X className="h-4 w-4" /></button>
          </div>
          <textarea dir="rtl" className="w-full resize-none rounded-lg bg-muted/40 p-2 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-primary" rows={3} value={r.text} onChange={e => setRows(x => x.map(y => y.user_id === r.user_id ? { ...y, text: e.target.value } : y))} />
        </li>)}
        {loading && <li role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />ריטה כותבת הודעה אישית לכל אחד ({rows.length} מתוך {ids.length})…</li>}
      </ul>
      <DialogFooter className="gap-2 sm:justify-start">
        <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={loading || sending || !rows.length} onClick={() => void send()}>{sending ? 'שולחת…' : `שליחה (${rows.length})`}</Button>
        <Button variant="ghost" disabled={sending} onClick={() => onOpenChange(false)}>ביטול</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
