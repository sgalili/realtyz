import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Sparkles, Trash2, Users, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Suggestion = { id: string; title: string | null; reason: string | null; description: string | null; member_count: number | null; photo_url: string | null; score: number; status: 'suggested' | 'opened' | 'joined' | 'dismissed' };

/** Scores from Rita: 60 and up fits the request clearly; 30 to 59 may fit. */
const BEST = 60;

const call = async <T,>(body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke('wa-group-discovery', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((b: { error?: string }) => b?.error).catch(() => null) : null;
    throw new Error(msg || 'הפעולה נכשלה');
  }
  return data as T;
};

function GroupPhoto({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  return src && !broken
    ? <img src={src} alt="" onError={() => setBroken(true)} className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover" />
    : <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-sm font-semibold text-muted-foreground">{name.trim().slice(0, 2) || <Users className="h-5 w-5" />}</span>;
}

/**
 * Finding public WhatsApp groups from a free text request. Rita turns it into keywords, reads each invitation's
 * name and photo, and splits the results into best matches and ones that may fit. The user joins in their own WhatsApp.
 */
export function WaGroupDiscovery({ workspace, inline = false, onJoined }: { workspace: string; inline?: boolean; onJoined?: () => void }) {
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // Groups chosen to join together: each opens on its own tap, since a phone blocks windows opened without one.
  const [joinQueue, setJoinQueue] = useState<Suggestion[]>([]);
  const press = useRef<number | null>(null);
  const key = ['wa-group-discoveries', workspace];
  const list = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await (supabase as any).from('wa_group_discoveries').select('id,title,reason,description,member_count,photo_url,score,status').eq('workspace_owner_id', workspace).in('status', ['suggested', 'opened', 'joined']).order('score', { ascending: false }).limit(80);
    if (error) throw error;
    return (data ?? []) as Suggestion[];
  } });
  const find = useMutation({
    mutationFn: () => call<{ found: number; suggested: number }>({ action: 'search', workspace, query: query.trim() }),
    onSuccess: r => { toast.success(r.suggested ? `נמצאו ${r.suggested} קבוצות` : r.found ? 'נמצאו קבוצות, אבל אף אחת לא מתאימה מספיק. נסו לנסח אחרת' : 'לא נמצאו קבוצות ציבוריות. נסו לנסח אחרת'); void qc.invalidateQueries({ queryKey: key }); },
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
      return true;
    } catch (e) { w?.close(); toast.error(e instanceof Error ? e.message : 'הפתיחה נכשלה'); return false; }
  };
  const stopSelecting = () => { setSelecting(false); setPicked([]); };
  const toggle = (id: string) => setPicked(values => values.includes(id) ? values.filter(v => v !== id) : [...values, id]);
  const removePicked = async () => {
    await Promise.all(picked.map(id => call({ action: 'mark', workspace, id, status: 'dismissed' }).catch(() => null)));
    toast.success(picked.length === 1 ? 'ההצעה נמחקה' : `${picked.length} הצעות נמחקו`);
    stopSelecting();
    void qc.invalidateQueries({ queryKey: key });
  };
  const rows = list.data ?? [];
  const open = rows.filter(s => s.status !== 'joined');
  const best = open.filter(s => s.score >= BEST);
  const maybe = open.filter(s => s.score < BEST);
  const joined = rows.filter(s => s.status === 'joined').length;
  const holdStart = (id: string) => { press.current = window.setTimeout(() => { setSelecting(true); setPicked(values => values.includes(id) ? values : [...values, id]); press.current = null; }, 500); };
  const holdEnd = () => { if (press.current) { window.clearTimeout(press.current); press.current = null; } };

  const card = (s: Suggestion) => {
    // Older suggestions may carry a phone number as their name, which says nothing about the group.
    const name = s.title && !/^[\d\s+()-]+$/.test(s.title) ? s.title : 'קבוצת וואטסאפ';
    const chosen = picked.includes(s.id);
    return <li key={s.id}
      className={cn('select-none rounded-xl bg-muted/50 p-3 text-sm', chosen && 'ring-2 ring-success/60')}
      onPointerDown={() => holdStart(s.id)} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd}
      onContextMenu={e => e.preventDefault()}
      onClick={() => { if (selecting) toggle(s.id); }}>
      <div className="flex items-start gap-3">
        {selecting && <Checkbox className="mt-3" checked={chosen} aria-label={`בחירת ${name}`} onClick={e => e.stopPropagation()} onCheckedChange={() => toggle(s.id)} />}
        <GroupPhoto src={s.photo_url} name={name} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{name}</p>
          {s.member_count ? <p className="flex items-center gap-1 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" aria-hidden /><span className="tabular-nums">{s.member_count.toLocaleString('he-IL')}</span> חברים</p> : null}
          {s.description && <p className="text-xs text-foreground/80">{s.description}</p>}
          {s.score < BEST && s.reason && !s.reason.startsWith('נמצא קישור') && <p className="text-xs text-muted-foreground">{s.reason}</p>}
        </div>
        {!selecting && <button type="button" className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="הסרת ההצעה" title="הסרה" onClick={() => mark.mutate({ id: s.id, status: 'dismissed' })}><X className="h-4 w-4" /></button>}
      </div>
      {!selecting && <div className="mt-2 flex items-center justify-end gap-2">
        {s.status === 'opened'
          ? <><span className="min-w-0 flex-1 text-xs">הקבוצה נפתחה בוואטסאפ. הצטרפת?</span>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => mark.mutate({ id: s.id, status: 'suggested' })}>עוד לא</Button>
              <Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => mark.mutate({ id: s.id, status: 'joined' })}>הצטרפתי</Button></>
          : <Button size="sm" className="h-7 bg-success px-2.5 text-xs text-success-foreground hover:bg-success/90" onClick={() => void join(s)}>הצטרפות לקבוצה</Button>}
      </div>}
    </li>;
  };
  const next = joinQueue[0];

  return <section dir="rtl" aria-label="מציאת קבוצות חדשות" className={inline ? 'space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3' : 'space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm'}>
    {!inline && <div className="flex items-center gap-2"><Search className="h-5 w-5 text-emerald-700" aria-hidden /><h2 className="text-lg font-semibold">מציאת קבוצות וואטסאפ חדשות</h2></div>}
    <p className="text-sm text-muted-foreground">ריטה מחפשת קבוצות ציבוריות לפי התיאור שלכם, כולל אזור או כל פרט אחר. ההצטרפות בלחיצה, מהוואטסאפ האישי שלכם.</p>
    <div className="flex items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Sparkles className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" aria-hidden />
        <Input value={query} maxLength={300} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && query.trim().length >= 2 && !find.isPending) find.mutate(); }} placeholder="מה מחפשים? לדוגמה: דירות להשכרה בתל אביב" aria-label="תיאור הקבוצות שמחפשים" className="h-12 pr-10 text-base" />
      </div>
      <Button className="h-12 shrink-0 bg-success text-success-foreground hover:bg-success/90" disabled={query.trim().length < 2 || find.isPending} onClick={() => find.mutate()}>
        {find.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}{find.isPending ? 'מחפשת…' : 'חיפוש'}
      </Button>
    </div>
    {joined > 0 && <p className="text-xs text-muted-foreground">{inline ? `הצטרפת ל${joined} קבוצות מכאן. הן מופיעות ברשימה אחרי רענון.` : `הצטרפת ל${joined} קבוצות מכאן. הן נכנסות לניטור אחרי רענון רשימת הקבוצות.`}</p>}
    {next && <div className="flex items-center gap-2 rounded-xl border border-success/40 bg-background p-2 text-sm">
      <span className="min-w-0 flex-1 truncate">הצטרפות {joinQueue.length > 1 ? `(נותרו ${joinQueue.length})` : ''}: {next.title || 'קבוצת וואטסאפ'}</span>
      <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => setJoinQueue([])}>הפסקה</Button>
      <Button size="sm" className="h-8 bg-success px-3 text-xs text-success-foreground hover:bg-success/90" onClick={() => void join(next).then(ok => { if (ok) setJoinQueue(q => q.slice(1)); else setJoinQueue([]); })}>פתיחה</Button>
    </div>}
    {selecting && <div className="sticky top-0 z-10 flex items-center gap-2 rounded-xl border bg-background p-2 shadow-sm">
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="יציאה מבחירה" onClick={stopSelecting}><X className="h-4 w-4" /></Button>
      <span className="min-w-0 flex-1 text-sm">נבחרו {picked.length}</span>
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="מחיקת הנבחרות" title="מחיקה" disabled={!picked.length} onClick={() => void removePicked()}><Trash2 className="h-4 w-4 !text-slate-500" /></Button>
      <Button size="sm" className="h-8 bg-success px-3 text-xs text-success-foreground hover:bg-success/90" disabled={!picked.length} onClick={() => { setJoinQueue(open.filter(s => picked.includes(s.id))); stopSelecting(); }}>הצטרפות ({picked.length})</Button>
    </div>}
    {best.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold">הכי מתאימות ({best.length})</h3><ul className="space-y-2">{best.map(card)}</ul></div>}
    {maybe.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold text-muted-foreground">אולי יתאימו ({maybe.length})</h3><ul className="space-y-2">{maybe.map(card)}</ul></div>}
    {open.length > 1 && !selecting && <p className="text-xs text-muted-foreground">לחיצה ארוכה על כרטיס לבחירה מרובה.</p>}
  </section>;
}
