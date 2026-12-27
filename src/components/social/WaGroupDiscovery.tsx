import { DictationStopButton } from '@/components/ui/dictation-stop';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mic, Plus, RefreshCw, Search, Send, Square, Trash2, Users, X } from 'lucide-react';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { useServerFn } from '@tanstack/react-start';
import { getPersonalWaGroupDetails, getPersonalWaGroups } from '@/lib/personalWhatsAppCampaign.functions';
import { formatPhoneDisplay } from '@/lib/formatPhone';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

type Suggestion = { id: string; invite_code: string; opened_at: string | null; source_title: string | null; title: string | null; reason: string | null; description: string | null; member_count: number | null; photo_url: string | null; score: number; keywords: string[] | null; keyword_fit: Record<string, number> | null; search_query: string | null; status: 'suggested' | 'opened' | 'joined' | 'dismissed' };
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

/** Saved names may still hold HTML character codes (even encoded twice); they are shown as the letters, and a code cut off at the end is dropped. */
export function decodeName(value: string | null) {
  if (!value) return value;
  let v = value;
  for (let i = 0; i < 3; i++) {
    const next = v.replace(/&amp;/g, '&').replace(/&#x([0-9a-f]+);?/gi, (_, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/&#(\d+);?/g, (_, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'");
    if (next === v) break;
    v = next;
  }
  return v.replace(/&#?x?[0-9a-f]*$/i, '').replace(/#&\s*$/, '').trim();
}
const STOP = new Set(['של', 'עם', 'על', 'את', 'או', 'גם', 'כל', 'בכל', 'לכל', 'אני', 'מחפש', 'מחפשים', 'קבוצה', 'קבוצות', 'קבוצת', 'וואטסאפ', 'הארץ', 'בארץ', 'ישראל', 'בישראל', 'רק', 'אזור', 'באזור']);
/** Older results saved the whole request as one keyword; it is shown as separate words. */
const splitTerm = (term: string) => term.split(' ').length <= 3 ? [term] : term.replace(/[,.;:!?()׳']/g, ' ').replace(/(?<![א-ת])["״]|["״](?![א-ת])/g, ' ').split(/\s+/).map(w => (w.length > 3 && /^ו[א-ת]/.test(w) && !STOP.has(w) ? w.slice(1) : w)).filter(w => w.length >= 2 && !STOP.has(w));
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

/** Keyword tags of one result: how much the group fits each keyword, removable, with a plus to add more for the next search. */
function KeywordTags({ words, fit, onChange }: { words: string[]; fit: Record<string, number>; onChange: (words: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const add = () => { const w = text.trim().slice(0, 60); if (w.length >= 2 && !words.includes(w)) onChange([...words, w].slice(0, 8)); setText(''); setAdding(false); };
  return <div className="flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
    {words.map(w => <span key={w} className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-0.5 pe-1 ps-2 text-xs">
      <span>{w}</span>{fit[w] !== undefined && <span className="font-semibold tabular-nums text-success">{fit[w]}%</span>}
      {words.length > 1 && <button type="button" aria-label={`הסרת מילת המפתח ${w}`} className="!border-0 !bg-transparent p-0 text-muted-foreground !shadow-none" onClick={() => onChange(words.filter(x => x !== w))}><X className="h-3 w-3" /></button>}
    </span>)}
    {adding
      ? <input autoFocus value={text} maxLength={60} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { setText(''); setAdding(false); } }} onBlur={add} placeholder="מילת מפתח או תיאור" aria-label="הוספת מילת מפתח" className="h-6 w-36 rounded-full border border-success/50 bg-background px-2 text-xs outline-none" />
      : <button type="button" aria-label="הוספת מילת מפתח" title="הוספת מילת מפתח" className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-success/60 text-success" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" /></button>}
  </div>;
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
    const { data, error } = await (supabase as any).from('wa_group_discoveries').select('id,invite_code,opened_at,source_title,title,reason,description,member_count,photo_url,score,keywords,keyword_fit,search_query,status').eq('workspace_owner_id', workspace).in('status', ['suggested', 'opened', 'joined']).order('score', { ascending: false }).limit(300);
    if (error) throw error;
    return (data ?? []) as Suggestion[];
  } });
  // Suggestions saved without a name or photo get them from their invitation page, once per visit.
  const needsDetails = (list.data ?? []).some(s => !s.photo_url || (s.title ?? '').includes('&#'));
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
  const checking = (list.data ?? []).filter(s => s.status === 'opened' || (s.status === 'joined' && !s.member_count));
  const recent = checking.some(s => s.status === 'opened' && s.opened_at && now - Date.parse(s.opened_at) < JOIN_CHECK_MS);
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
      if (s.status === 'opened') { toast.success(`הצטרפת לקבוצה ${name}`); onJoined?.(); }
    }
    void qc.invalidateQueries({ queryKey: key });
    return groups.length;
  } });
  useEffect(() => { if (!(list.data ?? []).some(s => s.status === 'opened')) return; const t = window.setInterval(() => setNow(Date.now()), 15_000); return () => window.clearInterval(t); }, [list.data]);
  const [focused, setFocused] = useState(false);
  // The field grows with its text so every line shows.
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = fieldRef.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; }, [query]);
  const voice = useVoiceRecorder({ onTranscript: text => setQuery(q => (q.trim() ? `${q.trim()} ${text}` : text).slice(0, 300)), onError: m => toast.error(m) });
  const example = useTypingExample(!query && !focused);
  // Keywords edited on a result card, per card, until the next search.
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  // What the last search did, shown in the panel itself (a toast alone is easy to miss).
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string; keywords?: string[] } | null>(null);
  const find = useMutation({
    mutationFn: (again?: { query: string; keywords: string[] }) => call<{ found: number; known?: number; suggested: number; keywords?: string[]; area?: string }>({ action: 'search', workspace, ...(again ?? { query: query.trim() }) }),
    onMutate: () => setOutcome(null),
    onSuccess: r => { setDrafts({});
      const words = [...(r.keywords ?? [])];
      setOutcome(r.suggested
        ? { ok: true, text: `נמצאו ${r.suggested} קבוצות מתאימות. הן מופיעות למטה.`, keywords: words }
        : r.found
          ? { ok: false, text: r.known && r.known >= r.found ? 'נמצאו רק קבוצות שכבר טיפלת בהן. נסו לנסח אחרת או להוסיף מילות מפתח.' : `נמצאו ${r.found} קישורים, אבל אף קבוצה לא מתאימה מספיק. נסו לנסח אחרת.`, keywords: words }
          : { ok: false, text: 'לא נמצאו קבוצות ציבוריות לחיפוש הזה. נסו לנסח אחרת או מילות מפתח אחרות.', keywords: words }); toast.success(r.suggested ? `נמצאו ${r.suggested} קבוצות` : r.found ? 'נמצאו קבוצות, אבל אף אחת לא מתאימה מספיק. נסו לנסח אחרת' : 'לא נמצאו קבוצות ציבוריות. נסו לנסח אחרת'); void qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => { setOutcome({ ok: false, text: e.message === 'הפעולה נכשלה' ? 'החיפוש לא הושלם. נסו שוב בעוד רגע.' : e.message }); toast.error(e.message); },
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
  // Ten at first; scrolling near the end shows ten more (up to 300).
  const [shown, setShown] = useState(10);
  const visible = open.slice(0, shown);
  const best = visible.filter(s => s.score >= BEST);
  const maybe = visible.filter(s => s.score < BEST);
  const bestTotal = open.filter(s => s.score >= BEST).length;
  const holdStart = (id: string) => { press.current = window.setTimeout(() => { setSelecting(true); setPicked(values => values.includes(id) ? values : [...values, id]); press.current = null; }, 500); };
  const holdEnd = () => { if (press.current) { window.clearTimeout(press.current); press.current = null; } };

  const viewGroup = (s: Suggestion) => window.open(`https://chat.whatsapp.com/${s.invite_code}`, '_blank', 'noopener,noreferrer');
  const card = (s: Suggestion) => {
    // Older suggestions may carry a phone number as their name, which says nothing about the group.
    const title = decodeName(s.title);
    const name = title && !/^[\d\s+()-]+$/.test(title) ? title : 'קבוצת וואטסאפ';
    const chosen = picked.includes(s.id);
    const phone = phoneOf(s.title, s.source_title);
    const saved = [...new Set((s.keywords ?? []).flatMap(splitTerm))];
    const words = drafts[s.id] ?? saved;
    const edited = !!drafts[s.id] && (words.length !== saved.length || words.some(w => !saved.includes(w)));
    const checkingJoin = s.status === 'opened' && !!s.opened_at && now - Date.parse(s.opened_at) < JOIN_CHECK_MS;
    // Tapping the photo, the name or the text opens the group in WhatsApp (outside selection).
    const view = (e: React.MouseEvent) => { if (selecting) return; e.stopPropagation(); viewGroup(s); };
    return <li key={s.id}
      className={cn('select-none rounded-xl bg-muted/50 p-3 text-sm', chosen && 'ring-2 ring-success/60')}
      onPointerDown={() => holdStart(s.id)} onPointerUp={holdEnd} onPointerLeave={holdEnd} onPointerCancel={holdEnd}
      onContextMenu={e => e.preventDefault()}
      onClick={() => { if (selecting) toggle(s.id); }}>
      <div className="flex items-start gap-3">
        {selecting && <Checkbox className="mt-3" checked={chosen} aria-label={`בחירת ${name}`} onClick={e => e.stopPropagation()} onCheckedChange={() => toggle(s.id)} />}
        <button type="button" className="flex shrink-0 flex-col items-center gap-0.5" aria-label={`פתיחת הקבוצה ${name} בוואטסאפ`} onClick={view}>
          <GroupPhoto src={s.photo_url} name={name} />
          {s.member_count ? <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground" title="חברים בקבוצה"><Users className="h-3 w-3" aria-hidden /><span className="tabular-nums">{s.member_count.toLocaleString('he-IL')}</span></span> : null}
        </button>
        <button type="button" className="min-w-0 flex-1 text-right" onClick={view}>
          <span className="block font-semibold leading-snug">{name}</span>
          {phone && <span dir="ltr" className="block text-end text-xs tabular-nums text-muted-foreground">{phone}</span>}
        </button>
        {!selecting && <button type="button" className="shrink-0 !border-0 !bg-transparent p-0.5 text-muted-foreground !shadow-none" aria-label="הסרת ההצעה" title="הסרה" onClick={e => { e.stopPropagation(); mark.mutate({ id: s.id, status: 'dismissed' }); }}><X className="h-4 w-4" /></button>}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tabular-nums text-success">{s.score}% התאמה</span>
        {!selecting && s.status !== 'opened' && <button type="button" className="h-7 shrink-0 rounded-full !border-0 px-3 text-xs font-semibold" style={{ background: '#25D366', color: '#fff' }} onClick={e => { e.stopPropagation(); void join(s); }}>הצטרפות לקבוצה</button>}
      </div>
      {(s.description || (s.score < BEST && s.reason && !s.reason.startsWith('נמצא קישור'))) && <button type="button" className="mt-1.5 block w-full text-right" onClick={view}>
        {s.description && <span className="block text-xs text-foreground/80">{decodeName(s.description)}</span>}
        {s.score < BEST && s.reason && !s.reason.startsWith('נמצא קישור') && <span className="block text-xs text-muted-foreground">{s.reason}</span>}
      </button>}
      {!selecting && words.length > 0 && <div className="mt-2 space-y-2">
        <KeywordTags words={words} fit={s.keyword_fit ?? {}} onChange={list => setDrafts(d => ({ ...d, [s.id]: list }))} />
        {edited && <Button size="sm" className="h-7 gap-1 !bg-success px-2.5 text-xs !text-white hover:!bg-success/90" disabled={find.isPending || !canSearch} onClick={e => { e.stopPropagation(); find.mutate({ query: s.search_query || words.join(' '), keywords: words }); }}>{find.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}חיפוש מחדש</Button>}
      </div>}
      {!selecting && s.status === 'opened' && <div className="mt-2 flex items-center justify-end gap-2" onClick={e => e.stopPropagation()}>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground">{checkingJoin ? <><Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />בודקת אם ההצטרפות הושלמה…</> : 'לא מצאתי את הקבוצה בוואטסאפ שלך. הצטרפת?'}</span>
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => mark.mutate({ id: s.id, status: 'suggested' })}>לא הצטרפתי</Button>
        <Button size="sm" className="h-7 !bg-success px-2.5 text-xs !text-white hover:!bg-success/90" onClick={() => mark.mutate({ id: s.id, status: 'joined' })}>הצטרפתי</Button>
      </div>}
    </li>;
  };
  // The results fill the screen down to its bottom and scroll on their own; where they were is kept between visits.
  const resultsRef = useRef<HTMLDivElement>(null);
  const scrollKey = `wa-discover-scroll:${workspace}`;
  useLayoutEffect(() => {
    const el = resultsRef.current;
    if (!el || !inline) return;
    const fit = () => { const top = el.getBoundingClientRect().top + (el.closest('main')?.scrollTop ?? window.scrollY); const view = window.visualViewport?.height ?? window.innerHeight; el.style.height = `${Math.max(320, view - Math.min(top, view * 0.55) - 8)}px`; };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [inline]);
  const restored = useRef(false);
  useEffect(() => {
    const el = resultsRef.current;
    if (!el || restored.current || !list.data) return;
    restored.current = true;
    const y = Number(window.localStorage.getItem(scrollKey) ?? 0);
    if (y > 0) el.scrollTop = y;
  }, [list.data, scrollKey]);
  const saveScroll = (e: React.UIEvent<HTMLDivElement>) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight > t.scrollHeight - 200) setShown(n => Math.min(open.length, n + 10)); try { window.localStorage.setItem(scrollKey, String(Math.round(e.currentTarget.scrollTop))); } catch { /* private mode */ } };
  const next = joinQueue[0];

  return <section dir="rtl" aria-label="מציאת קבוצות חדשות" className={inline ? 'space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3' : 'space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm'}>
    {!inline && <div className="flex items-center gap-2"><Search className="h-5 w-5 text-emerald-700" aria-hidden /><h2 className="text-lg font-semibold">מציאת קבוצות וואטסאפ חדשות</h2></div>}

    <div className="flex items-end gap-2">
      <div className="relative min-w-0 flex-1">
        <textarea ref={fieldRef} rows={1} value={query} maxLength={300} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (query.trim().length >= 2 && !find.isPending && canSearch) find.mutate(undefined); } }}
          placeholder={focused ? 'מה מחפשים?' : `${example}|`} aria-label="תיאור הקבוצות שמחפשים"
          className="block min-h-12 w-full resize-none overflow-hidden rounded-md border border-input bg-background py-3 pe-11 ps-3 text-base leading-6 outline-none placeholder:text-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring" />
        {voice.isRecording ? <DictationStopButton className="absolute bottom-2 end-2 h-8 w-8 !border-0 !bg-transparent !shadow-none" onStop={() => void voice.stop()} /> : <button type="button" aria-label={voice.isRecording ? 'עצירת ההקלטה' : 'הקלטה לטקסט'} title={voice.isRecording ? 'עצירה' : 'דיבור לטקסט'} disabled={voice.isTranscribing || voice.isStarting}
          onClick={() => void voice.toggle()} className={cn('absolute bottom-2 end-2 inline-flex h-8 w-8 items-center justify-center !border-0 !bg-transparent !shadow-none', voice.isRecording ? 'text-destructive' : 'text-slate-600')}>
          {voice.isTranscribing || voice.isStarting ? <Loader2 className="h-5 w-5 animate-spin" /> : voice.isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
        </button>}
      </div>
      <button type="button" aria-label={find.isPending ? 'מחפשת' : 'חיפוש קבוצות'} title="חיפוש" disabled={query.trim().length < 2 || find.isPending || !canSearch} onClick={() => find.mutate(undefined)}
        className={cn('inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition', query.trim().length >= 2 ? '!bg-success !text-white hover:!bg-success/90' : '!bg-muted !text-muted-foreground')}>
        {find.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5 -scale-x-100" aria-hidden />}
      </button>
    </div>
    <div role="status" className="text-xs text-muted-foreground tabular-nums">
      {quota.isError ? <button type="button" onClick={() => void quota.refetch()}>טעינת המכסה מחדש</button>
        : quota.data ? quota.data.limit === null ? 'ללא הגבלת חיפושים (סופר אדמין)'
          : <>אפשר {quota.data.limit} חיפושים ביום · נותרו <b className="text-foreground">{quota.data.remaining}</b>{quota.data.remaining === 0 && quota.data.availableAt && <> · חיפוש נוסף ב {new Date(quota.data.availableAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</>}</>
        : 'בודקת מכסת חיפושים…'}
    </div>
    {find.isPending && <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />ריטה מזקקת מילות מפתח ומחפשת קבוצות. זה לוקח עד דקה…</p>}
    {!find.isPending && outcome && <div role="status" className={cn('space-y-1.5 rounded-lg border px-3 py-2 text-sm', outcome.ok ? 'border-success/40 bg-success/5' : 'border-amber-300 bg-amber-50 text-amber-900')}>
      <div className="flex items-start gap-2"><span className="min-w-0 flex-1">{outcome.text}</span><button type="button" aria-label="סגירה" className="!border-0 !bg-transparent p-0 text-muted-foreground !shadow-none" onClick={() => setOutcome(null)}><X className="h-3.5 w-3.5" /></button></div>
      {outcome.keywords && outcome.keywords.length > 0 && <p className="text-xs text-muted-foreground">מילות המפתח שחיפשתי: {outcome.keywords.join(' · ')}</p>}
    </div>}
    {next && <div className="flex items-center gap-2 rounded-xl border border-success/40 bg-background p-2 text-sm">
      <span className="min-w-0 flex-1 truncate">הצטרפות {joinQueue.length > 1 ? `(נותרו ${joinQueue.length})` : ''}: {next.title || 'קבוצת וואטסאפ'}</span>
      <Button size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => setJoinQueue([])}>הפסקה</Button>
      <Button size="sm" className="h-8 px-3 text-xs" style={{ background: '#25D366', color: '#fff' }} onClick={() => void join(next).then(ok => { if (ok) setJoinQueue(q => q.slice(1)); else setJoinQueue([]); })}>פתיחה</Button>
    </div>}
    <div ref={resultsRef} onScroll={saveScroll} className={cn('space-y-3', inline && 'overflow-y-auto overscroll-contain')}>
    {!selecting && open.length > 1 && <button type="button" className="text-sm font-semibold text-success" onClick={() => setSelecting(true)}>בחירת כמה קבוצות להצטרפות</button>}
    {selecting && <div className="sticky top-0 z-10 flex items-center gap-2 rounded-xl border bg-background p-2 shadow-sm">
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="יציאה מבחירה" onClick={stopSelecting}><X className="h-4 w-4" /></Button>
      <Checkbox aria-label="בחירת כל הקבוצות" checked={picked.length > 0 && picked.length === open.length} onCheckedChange={v => setPicked(v === true ? open.map(s => s.id) : [])} />
      <span className="min-w-0 flex-1 text-sm">נבחרו: <b className="text-success">{picked.length}</b></span>
      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="מחיקת הנבחרות" title="מחיקה" disabled={!picked.length} onClick={() => void removePicked()}><Trash2 className="h-4 w-4 !text-slate-500" /></Button>
      <Button size="sm" className="h-8 px-3 text-xs" style={{ background: '#25D366', color: '#fff' }} disabled={!picked.length} onClick={() => { setJoinQueue(open.filter(s => picked.includes(s.id))); stopSelecting(); }}>הצטרפות ({picked.length})</Button>
    </div>}
    {best.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold">הכי מתאימות ({bestTotal})</h3><ul className="space-y-2">{best.map(card)}</ul></div>}
    {maybe.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold text-muted-foreground">אולי יתאימו ({open.length - bestTotal})</h3><ul className="space-y-2">{maybe.map(card)}</ul></div>}
    {shown < open.length && <button type="button" className="w-full py-2 text-sm font-semibold text-success" onClick={() => setShown(n => Math.min(open.length, n + 10))}>עוד {Math.min(10, open.length - shown)} קבוצות</button>}
    </div>
  </section>;
}
