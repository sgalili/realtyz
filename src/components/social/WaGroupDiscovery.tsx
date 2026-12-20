import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Send, Trash2, Users, X } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { getPersonalWaGroupDetails, getPersonalWaGroups } from '@/lib/personalWhatsAppCampaign.functions';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Suggestion = { id: string; invite_code: string; opened_at: string | null; source_title: string | null; title: string | null; reason: string | null; description: string | null; member_count: number | null; photo_url: string | null; score: number; status: 'suggested' | 'opened' | 'joined' | 'dismissed' };
type SearchQuota = { limit: number | null; remaining: number | null; availableAt: string | null };

/** Scores from Rita: 60 and up fits the request clearly; 30 to 59 may fit. */
const BEST = 60;

const EXAMPLES = ['דירות להשכרה בתל אביב', 'מתווכים וסוכני נדל״ן באזור השרון', 'משקיעי נדל״ן בצפון', 'דירות למכירה בירושלים', 'שיתופי פעולה בין מתווכים'];

/** Placeholder that types an example, erases it and types the next. */
function useTypingExample(active: boolean) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active) return;
    let example = 0, length = 0, deleting = false, timer = 0;
    const tick = () => {
      const word = EXAMPLES[example]!;
      length += deleting ? -1 : 1;
      setText(word.slice(0, length));
      let wait = deleting ? 35 : 75;
      if (!deleting && length >= word.length) { deleting = true; wait = 1600; }
      else if (deleting && length <= 0) { deleting = false; example = (example + 1) % EXAMPLES.length; wait = 400; }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 400);
    return () => window.clearTimeout(timer);
  }, [active]);
  return text;
}

/** Older saved names may still hold HTML character codes; they are shown as the letters themselves. */
function decodeName(value: string | null) {
  if (!value) return value;
  return value.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;|&apos;/g, "'");
}
const sameName = (a: string, b: string) => { const n = (v: string) => v.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase(); return !!n(a) && n(a) === n(b); };
/** How long to look for the group in the user's WhatsApp before asking. */
const JOIN_CHECK_MS = 3 * 60_000;

/** A phone number from the place the group was found (usually its manager's), shown under the name. */
function phoneOf(...values: (string | null)[]) {
  for (const v of values) {
    const m = v?.match(/(?:\+?972[\s-]?|0)5\d(?:[\s-]?\d){7}/);
    if (m) { const digits = m[0].replace(/\D/g, '').replace(/^972/, '0'); return formatPhoneDisplay(digits); }
  }
  return null;
}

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
  const quotaKey = ['wa-group-search-quota', workspace];
  const quota = useQuery({ queryKey: quotaKey, queryFn: () => call<SearchQuota>({ action: 'quota', workspace }), retry: false, refetchInterval: 60_000 });
  useEffect(() => {
    if (!quota.data?.availableAt) return;
    const timer = window.setTimeout(() => { void qc.invalidateQueries({ queryKey: quotaKey }); }, Math.max(0, Date.parse(quota.data.availableAt) - Date.now()) + 1000);
    return () => window.clearTimeout(timer);
  }, [quota.data?.availableAt, workspace, qc]);
  const canSearch = !!quota.data && quota.data.remaining !== 0 && !quota.isError;
  const list = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await (supabase as any).from('wa_group_discoveries').select('id,invite_code,opened_at,source_title,title,reason,description,member_count,photo_url,score,status').eq('workspace_owner_id', workspace).in('status', ['suggested', 'opened', 'joined']).order('score', { ascending: false }).limit(80);
    if (error) throw error;
    return (data ?? []) as Suggestion[];
  } });
  // Suggestions saved without a name or photo get them from their invitation page, once per visit.
  const needsDetails = (list.data ?? []).some(s => !s.photo_url);
  useQuery({ queryKey: ['wa-group-discoveries-enrich', workspace], enabled: needsDetails, staleTime: Infinity, retry: false, queryFn: async () => {
    const r = await call<{ updated: number }>({ action: 'enrich', workspace }).catch(() => ({ updated: 0 }));
    if (r.updated) void qc.invalidateQueries({ queryKey: key });
    return r;
  } });
  // After an invitation opens, the user's own groups are checked every few seconds; once the group shows up it is marked joined.
  const readGroups = useServerFn(getPersonalWaGroups);
  const readDetails = useServerFn(getPersonalWaGroupDetails);
  const [now, setNow] = useState(() => Date.now());
  // Every opened invitation is checked once on arrival; recent ones keep being checked every 10 seconds.
  const checking = (list.data ?? []).filter(s => s.status === 'opened');
  const recent = checking.some(s => s.opened_at && now - Date.parse(s.opened_at) < JOIN_CHECK_MS);
  useQuery({ queryKey: ['wa-group-discoveries-joined', workspace, checking.map(s => s.id).join(',')], enabled: checking.length > 0, refetchInterval: recent ? 10_000 : false, retry: false, queryFn: async () => {
    setNow(Date.now());
    const groups = await readGroups({ data: { workspace } }).catch(() => []);
    for (const s of checking) {
      const name = decodeName(s.title) ?? '';
      const match = groups.find(g => sameName(g.name, name));
      if (!match) continue;
      const details = await readDetails({ data: { workspace, ids: [match.id] } }).catch(() => []);
      const members = details[0]?.members ?? undefined;
      await call({ action: 'mark', workspace, id: s.id, status: 'joined', ...(members ? { member_count: members } : {}) }).catch(() => null);
      toast.success(`הצטרפת לקבוצה ${name}`);
      onJoined?.();
    }
    void qc.invalidateQueries({ queryKey: key });
    return groups.length;
  } });
  useEffect(() => { if (!(list.data ?? []).some(s => s.status === 'opened')) return; const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t); }, [list.data]);
  const [focused, setFocused] = useState(false);
  const example = useTypingExample(!query && !focused);
  const find = useMutation({
    mutationFn: () => call<{ found: number; suggested: number }>({ action: 'search', workspace, query: query.trim() }),
    onSuccess: r => { toast.success(r.suggested ? `נמצאו ${r.suggested} קבוצות` : r.found ? 'נמצאו קבוצות, אבל אף אחת לא מתאימה מספיק. נסו לנסח אחרת' : 'לא נמצאו קבוצות ציבוריות. נסו לנסח אחרת'); void qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => { void qc.invalidateQueries({ queryKey: quotaKey }); },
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
  const holdStart = (id: string) => { press.current = window.setTimeout(() => { setSelecting(true); setPicked(values => values.includes(id) ? values : [...values, id]); press.current = null; }, 500); };
  const holdEnd = () => { if (press.current) { window.clearTimeout(press.current); press.current = null; } };

  const card = (s: Suggestion) => {
    // Older suggestions may carry a phone number as their name, which says nothing about the group.
    const title = decodeName(s.title);
    const name = title && !/^[\d\s+()-]+$/.test(title) ? title : 'קבוצת וואטסאפ';
    const chosen = picked.includes(s.id);
    const phone = phoneOf(s.title, s.source_title);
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
          {phone && <p dir="ltr" className="text-end text-xs tabular-nums text-muted-foreground">{phone}</p>}
          {s.description && <p className="text-xs text-foreground/80">{decodeName(s.description)}</p>}
          {s.score < BEST && s.reason && !s.reason.startsWith('נמצא קישור') && <p className="text-xs text-muted-foreground">{s.reason}</p>}
        </div>
        {!selecting && <div className="flex shrink-0 items-center gap-1">
          {s.member_count ? <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title="חברים בקבוצה"><Users className="h-3.5 w-3.5" aria-hidden /><span className="tabular-nums">{s.member_count.toLocaleString('he-IL')}</span></span> : null}
          <button type="button" className="rounded-full p-1 hover:bg-muted" aria-label={`צפייה בקבוצה ${name} בוואטסאפ`} title="צפייה בקבוצה בוואטסאפ" onClick={e => { e.stopPropagation(); window.open(`https://chat.whatsapp.com/${s.invite_code}`, '_blank', 'noopener,noreferrer'); }}><WhatsAppIcon className="h-[18px] w-[18px] text-[#25D366]" /></button>
          <button type="button" className="rounded-full p-1 text-muted-foreground hover:bg-muted" aria-label="הסרת ההצעה" title="הסרה" onClick={() => mark.mutate({ id: s.id, status: 'dismissed' })}><X className="h-4 w-4" /></button>
        </div>}
      </div>
      {!selecting && <div className="mt-2 flex items-center justify-end gap-2">
        {s.status === 'opened' && s.opened_at && now - Date.parse(s.opened_at) < JOIN_CHECK_MS
          ? <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />בודקת אם ההצטרפות הושלמה…</span>
          : s.status === 'opened'
          ? <><span className="min-w-0 flex-1 text-xs">לא מצאתי את הקבוצה בוואטסאפ שלך. הצטרפת?</span>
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
      <div className="min-w-0 flex-1">
        <Input value={query} maxLength={300} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && query.trim().length >= 2 && !find.isPending && canSearch) find.mutate(); }} placeholder={focused ? 'מה מחפשים?' : `${example}|`} aria-label="תיאור הקבוצות שמחפשים" className="h-12 text-base placeholder:text-muted-foreground/50" />
      </div>
      <button type="button" aria-label={find.isPending ? 'מחפשת' : 'חיפוש קבוצות'} title="חיפוש" disabled={query.trim().length < 2 || find.isPending || !canSearch} onClick={() => find.mutate()}
        className={cn('inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition', query.trim().length >= 2 ? 'bg-[#25D366] hover:bg-[#1ebe5b]' : 'bg-[#25D366]/40')}>
        {find.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5 -scale-x-100" aria-hidden />}
      </button>
    </div>
    <div role="status" className="text-xs text-muted-foreground tabular-nums">
      {quota.isError ? <button type="button" onClick={() => void quota.refetch()}>טעינת המכסה מחדש</button>
        : quota.data ? quota.data.limit === null ? 'ללא הגבלת חיפושים'
          : <>נותרו {quota.data.remaining} מתוך {quota.data.limit} חיפושים ב־24 שעות{quota.data.remaining === 0 && quota.data.availableAt && <> · חיפוש נוסף ב־{new Date(quota.data.availableAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</>}</>
        : 'בודקת מכסת חיפושים…'}
    </div>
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
