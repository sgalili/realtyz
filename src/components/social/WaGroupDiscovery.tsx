import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';

type Suggestion = { id: string; title: string | null; reason: string | null; score: number; source_url: string | null; source_title: string | null; status: 'suggested' | 'opened' | 'joined' | 'dismissed'; keywords: string[] };

const call = async <T,>(body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke('wa-group-discovery', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((b: { error?: string }) => b?.error).catch(() => null) : null;
    throw new Error(msg || 'הפעולה נכשלה');
  }
  return data as T;
};

/** Finding public WhatsApp groups by keywords. Rita suggests; the user joins with a tap, in their own WhatsApp. */
/** inline: shown inside the group picker under its header, without its own title. onJoined refreshes the caller's group list. */
export function WaGroupDiscovery({ workspace, inline = false, onJoined }: { workspace: string; inline?: boolean; onJoined?: () => void }) {
  const qc = useQueryClient();
  const [keywords, setKeywords] = useState('');
  const [area, setArea] = useState('');
  const key = ['wa-group-discoveries', workspace];
  const list = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await (supabase as any).from('wa_group_discoveries').select('id,title,reason,score,source_url,source_title,status,keywords').eq('workspace_owner_id', workspace).in('status', ['suggested', 'opened', 'joined']).order('score', { ascending: false }).limit(60);
    if (error) throw error;
    return (data ?? []) as Suggestion[];
  } });
  const words = keywords.split(/[,،\n]/).map(w => w.trim()).filter(w => w.length >= 2).slice(0, 6);
  const find = useMutation({
    mutationFn: () => call<{ found: number; suggested: number }>({ action: 'search', workspace, keywords: words, area: area.trim() }),
    onSuccess: r => { toast.success(r.suggested ? `נמצאו ${r.suggested} קבוצות מתאימות` : r.found ? 'נמצאו קבוצות, אבל אף אחת לא מתאימה מספיק. נסו מילים אחרות' : 'לא נמצאו קבוצות ציבוריות. נסו מילים או אזור אחר'); void qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const mark = useMutation({
    mutationFn: (v: { id: string; status: 'joined' | 'dismissed' | 'suggested' }) => call({ action: 'mark', workspace, ...v }),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: key }); if (v.status === 'joined') onJoined?.(); },
    onError: (e: Error) => toast.error(e.message),
  });
  // The window opens on the tap itself (a later open is blocked on phones), then goes to the invitation.
  const join = async (s: Suggestion) => {
    const w = window.open('', '_blank');
    try {
      const { url } = await call<{ url: string }>({ action: 'open', workspace, id: s.id });
      if (w) w.location.href = url; else window.location.href = url;
      void qc.invalidateQueries({ queryKey: key });
    } catch (e) { w?.close(); toast.error(e instanceof Error ? e.message : 'הפתיחה נכשלה'); }
  };
  const open = (list.data ?? []).filter(s => s.status !== 'joined');
  const joined = (list.data ?? []).filter(s => s.status === 'joined').length;

  return <section dir="rtl" aria-label="איתור קבוצות ציבוריות" className={inline ? 'space-y-3 rounded-xl border border-border bg-muted/30 p-3' : 'space-y-3 rounded-2xl border bg-card p-4 shadow-sm'}>
    {!inline && <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" aria-hidden /><h2 className="text-lg font-semibold">מציאת קבוצות וואטסאפ חדשות</h2></div>}
    <p className="text-sm text-muted-foreground">ריטה מחפשת קבוצות ציבוריות באינטרנט, בטלגרם ובאתרי קבוצות לפי המילים שלכם. ההצטרפות בלחיצה, מהוואטסאפ האישי שלכם.</p>
    <div className="grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
      <Input value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="מילות מפתח, מופרדות בפסיק (לדוגמה: דירות למכירה, נדל״ן)" aria-label="מילות מפתח" />
      <Input value={area} onChange={e => setArea(e.target.value)} placeholder="אזור או עיר" aria-label="אזור" />
      <Button className="bg-success text-success-foreground hover:bg-success/90" disabled={!words.length || find.isPending} onClick={() => find.mutate()}>
        {find.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}{find.isPending ? 'מחפשת…' : 'חיפוש קבוצות'}
      </Button>
    </div>
    {joined > 0 && <p className="text-xs text-muted-foreground">{inline ? `הצטרפת ל${joined} קבוצות מכאן. הן מופיעות ברשימה אחרי רענון.` : `הצטרפת ל${joined} קבוצות מכאן. הן נכנסות לניטור אחרי רענון רשימת הקבוצות.`}</p>}
    {open.length > 0 && <ul className="space-y-2">
      {open.map(s => <li key={s.id} className="rounded-xl bg-muted/50 p-3 text-sm">
        <div className="flex items-start gap-2">
          <WhatsAppIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#25D366]" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{s.title || 'קבוצת וואטסאפ'}<span className="ms-2 text-xs font-normal text-muted-foreground tabular-nums">התאמה {s.score}%</span></p>
            {s.reason && <p className="text-xs text-foreground/80">{s.reason}</p>}
            {s.source_url && <a href={s.source_url} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-muted-foreground underline">נמצא ב: {s.source_title || s.source_url}</a>}
          </div>
          <button type="button" className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="הסרת ההצעה" title="הסרה" onClick={() => mark.mutate({ id: s.id, status: 'dismissed' })}><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-2 flex items-center justify-end gap-2">
          {s.status === 'opened'
            ? <><span className="min-w-0 flex-1 text-xs">הקבוצה נפתחה בוואטסאפ. הצטרפת?</span>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => mark.mutate({ id: s.id, status: 'suggested' })}>עוד לא</Button>
                <Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => mark.mutate({ id: s.id, status: 'joined' })}>הצטרפתי</Button></>
            : <Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => void join(s)}>הצטרפות לקבוצה</Button>}
        </div>
      </li>)}
    </ul>}
  </section>;
}
