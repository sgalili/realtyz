import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { requestBuyerSearch, startBuyerSearch } from '@/lib/buyerSearch.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Search, Loader2, ExternalLink, BedDouble, Ruler, MapPin } from 'lucide-react';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import type { BuyerProperty } from '@/lib/buyerMatching';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { refineMatches } from '@/lib/matchRefinement';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
const sourceName = (source:string) => ({ yad2:'יד2',crm:'נכסי המשרד',madlan:'מדלן',facebook:'פייסבוק',network:'נכסי מתווכים',additional:'מקורות נוספים' }[source] ?? source);
const price = (value:number | null) => value === null ? 'מחיר לא צוין' : `₪${value.toLocaleString('he-IL')}`;
const IGNORED = new Set(['rita_last_call','homely_raw','extra_fields']);
export function BuyerMatchedProperties({ leadId,preferences }: { leadId:string;preferences?:Record<string,unknown> }) {
  const { data,isLoading } = useBuyerSearch(leadId);
  const [selected,setSelected] = useState<BuyerProperty | null>(null);
  const workspaceId = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const request = useServerFn(requestBuyerSearch);
  const run = useServerFn(startBuyerSearch);
  const [now,setNow] = useState(Date.now());
  const [keywords,setKeywords] = useState('');
  const [visible,setVisible] = useState(10);
  const trigger = useMutation({
    mutationFn:() => request({ data:{ leadId,workspaceId:workspaceId ?? '' } }),
    onSuccess:({jobId}) => { void queryClient.invalidateQueries({ queryKey:['buyer-search'] }); void run({data:{jobId}}).catch(() => {}).finally(() => { void queryClient.invalidateQueries({queryKey:['buyer-search']}); }); },
    onError:(error) => { toast.error(error instanceof Error ? error.message : 'לא ניתן להתחיל חיפוש'); },
  });
  const job = data?.[0];
  const active = trigger.isPending || job?.status === 'searching' || job?.status === 'queued';
  useEffect(() => { if (!active) return; const timer = window.setInterval(() => setNow(Date.now()),1000); return () => window.clearInterval(timer); },[active]);
  const seconds = job ? Math.max(0,Math.floor((now-Date.parse(job.created_at))/1000)) : 0;
  const duration = `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
  const criteria = (job?.criteria && typeof job.criteria === 'object' && !Array.isArray(job.criteria) ? job.criteria : {}) as Record<string,unknown>;
  // Details changed since the last search: matching waits for an explicit click.
  const stale = !!job && !active && !!preferences && Object.entries(preferences).some(([k,v]) => !IGNORED.has(k) && JSON.stringify(v ?? null) !== JSON.stringify(criteria[k] ?? null));
  const matches = (Array.isArray(job?.matches) ? job.matches : []) as unknown as BuyerProperty[];
  // Earlier manual scans for this client: their saved listing IDs/URLs mark what is already known.
  const earlier = (data ?? []).slice(1).filter(j => j.status === 'complete' || j.status === 'partial');
  const known = new Set(earlier.flatMap(j => (Array.isArray(j.matches) ? j.matches : []) as unknown as BuyerProperty[]).flatMap(p => [`${p.source}:${p.id}`, p.url].filter(Boolean) as string[]));
  const isNew = (p: BuyerProperty) => earlier.length > 0 && !known.has(`${p.source}:${p.id}`) && !(p.url && known.has(p.url));
  // The card's action-row icon asks this section to run the exact two-stage match.
  useEffect(() => {
    const onRun = (event: Event) => { if ((event as CustomEvent<string>).detail !== leadId) return; document.getElementById(`buyer-matching-${leadId}`)?.scrollIntoView({ behavior:'smooth',block:'start' }); if (!active && workspaceId) trigger.mutate(); };
    window.addEventListener('client-match:run',onRun);
    return () => window.removeEventListener('client-match:run',onRun);
  },[leadId,active,workspaceId,trigger]);
  const refined = refineMatches(matches, keywords);
  const ordered = [...refined.filter(isNew), ...refined.filter(p => !isNew(p))];
  const shown = ordered.slice(0, visible);
  useEffect(() => { setVisible(10); }, [keywords, job?.id]);
  const lastChecked = job && !active ? new Date(String((job as Record<string, unknown>)['updated_at'] ?? job.created_at)) : null;
  return <section id={`buyer-matching-${leadId}`} className="space-y-2 scroll-mt-4 border-t border-border pt-4" aria-label="התאמת נכסים">
    <div className="flex items-center gap-2"><Search className="h-4 w-4 text-primary" /><h3 className="text-base font-semibold flex-1">התאמת נכסים</h3></div>
    <Button type="button" variant="outline" className={`relative w-full h-11 overflow-hidden gap-2 tabular-nums disabled:opacity-100 ${active ? 'border-primary bg-primary/15 text-primary' : stale ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground' : job?.status === 'complete' && matches.length ? 'border-success bg-success/10 text-foreground' : ''}`} disabled={!workspaceId || active || isLoading} onClick={() => trigger.mutate()} aria-live="polite" aria-busy={active}>
      {active && <span aria-hidden className="absolute inset-0 bg-primary/10 animate-pulse motion-reduce:animate-none" />}
      <span className="relative flex items-center justify-center gap-2 min-w-0">
        {active ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none shrink-0" /> : <Search className="h-4 w-4 shrink-0" />}
        {active ? `${job?.step || 'איתור נכסים'} · ${duration}` : stale ? 'הפרטים עודכנו · עדכון התאמות' : !job ? 'איתור נכסים מותאמים' : job.status === 'failed' ? 'החיפוש לא הושלם · ניסיון נוסף' : job.status === 'partial' ? `${matches.length.toLocaleString('en-US')} התאמות · השלמת חיפוש` : `${matches.length.toLocaleString('en-US')} התאמות · איתור מחדש`}
      </span>
    </Button>
    {lastChecked && <p className="text-xs text-muted-foreground">נבדק לאחרונה: {lastChecked.toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})}{earlier.length > 0 ? ` · ${matches.filter(isNew).length.toLocaleString('en-US')} חדשים מאז הבדיקה הקודמת` : ''}</p>}
    {!active && job?.error && <p role="status" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">{job.error}</p>}
    {!active && job && (job.status === 'complete' || job.status === 'partial') && !matches.length && <p role="status" className="text-sm text-muted-foreground">לא נמצאו נכסים באותה עיר וסוג עסקה ביד2 או במאגר הפנימי לפי הדרישות בכרטיס ובשיחות.</p>}
    <label className="block space-y-1"><span className="text-xs text-muted-foreground">מילות מפתח לדיוק ההתאמות (למשל: מרפסת, חניה, משופצת)</span><Input value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="הוספת מילות מפתח…" dir="rtl" /></label>
    {matches.length > 0 && <p className="text-xs text-muted-foreground">מוצגות {shown.length.toLocaleString('en-US')} ההתאמות המובילות מתוך {refined.length.toLocaleString('en-US')}{keywords.trim() ? ' התואמות למילות המפתח' : ''}.</p>}
    <div className="divide-y divide-border">
      {shown.map(property => <Button key={`${property.source}:${property.id}`} variant="ghost" className="w-full h-auto min-h-16 rounded-none px-0 py-2 text-start justify-start gap-3 whitespace-normal" onClick={() => setSelected(property)}>
        {property.photos[0] && <img src={property.photos[0]} alt="" className="w-16 h-12 rounded-sm object-cover shrink-0" loading="lazy" />}
        <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 min-w-0">{isNew(property) && <span className="shrink-0 rounded-full bg-success px-2 py-0.5 text-[11px] font-semibold text-success-foreground">חדש</span>}<span className="block text-sm font-medium truncate">{property.title || property.address}</span></span><span className="block text-xs text-muted-foreground">{[property.city,property.rooms ? `${property.rooms} חדרים` : '',sourceName(property.source)].filter(Boolean).join(' · ')}</span>{!!property.match_reasons?.length && <span className="block text-xs text-success">התאמה: {property.match_reasons.join(' · ')}</span>}{!!property.match_mismatches?.length && <span className="mt-1 block text-xs font-medium text-warning">התאמה חלקית: {property.match_mismatches.join(' · ')}</span>}</span><span className="text-sm shrink-0">{price(property.price)}</span>
      </Button>)}
    </div>
    {ordered.length > shown.length && <Button type="button" variant="outline" className="w-full" onClick={() => setVisible(v => v + 10)}>טען 10 נוספות</Button>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent dir="rtl" className="max-w-2xl max-h-[85vh] overflow-y-auto">
      {selected && <><DialogHeader><DialogTitle>{selected.title || selected.address}</DialogTitle></DialogHeader>
        {selected.photos[0] && <img src={selected.photos[0]} alt={selected.title} className="w-full aspect-[4/3] object-cover rounded-md" />}
        <p className="text-xl font-semibold">{price(selected.price)}</p>
        <div className="flex flex-wrap gap-4 text-sm text-muted-foreground"><span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{[selected.city,selected.neighborhood,selected.address].filter(Boolean).join(' · ')}</span>{selected.rooms !== null && <span className="flex items-center gap-1"><BedDouble className="h-4 w-4" />{selected.rooms} חדרים</span>}{selected.sqm !== null && <span className="flex items-center gap-1"><Ruler className="h-4 w-4" />{selected.sqm.toLocaleString('en-US')} מ״ר</span>}</div>
        {!!selected.match_mismatches?.length && <div className="rounded-md border border-warning/30 bg-warning/5 p-3"><p className="text-sm font-semibold text-warning">מה לא תואם בנכס הדומה</p><ul className="mt-1 list-disc space-y-1 pe-5 text-sm text-foreground">{selected.match_mismatches.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
        <p className="text-sm whitespace-pre-wrap">{selected.description}</p><div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{sourceName(selected.source)}{selected.last_seen_at ? ` · ${new Date(selected.last_seen_at).toLocaleDateString('he-IL')}` : ''}</span>{selected.url && <Button variant="outline" size="sm" asChild><a href={selected.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />למודעה המקורית</a></Button>}</div>
      </>}
    </DialogContent></Dialog>
  </section>;
}