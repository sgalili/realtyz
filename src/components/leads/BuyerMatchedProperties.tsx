import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getBuyerSearchMatches, requestBuyerSearch, startBuyerSearch } from '@/lib/buyerSearch.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Search, Loader2, ExternalLink, BedDouble, Ruler, MapPin, ChevronDown } from 'lucide-react';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import type { BuyerProperty } from '@/lib/buyerMatching';
import { BUYER_MATCH_PAGE_SIZE } from '@/lib/buyerSearchPagination';
import { Button } from '@/components/ui/button';

const sourceName = (source:string) => ({ yad2:'יד2',crm:'נכסי המשרד',madlan:'מדלן',facebook:'פייסבוק',network:'נכסי מתווכים',additional:'מקורות נוספים' }[source] ?? source);
const price = (value:number | null) => value === null ? 'מחיר לא צוין' : `₪${value.toLocaleString('he-IL')}`;
const IGNORED = new Set(['rita_last_call','homely_raw','extra_fields']);
const propertyKey = (property:BuyerProperty) => `${property.source}:${property.id}`;

export function BuyerMatchedProperties({ leadId,preferences,kind }: { leadId:string;preferences?:Record<string,unknown>;kind:'buyer' | 'renter' }) {
  const { data,isLoading } = useBuyerSearch(leadId);
  const [expanded,setExpanded] = useState<string | null>(null);
  const [extraMatches,setExtraMatches] = useState<BuyerProperty[]>([]);
  const [loadingMore,setLoadingMore] = useState(false);
  const workspaceId = useActiveWorkspaceOwnerId();
  const queryClient = useQueryClient();
  const request = useServerFn(requestBuyerSearch);
  const run = useServerFn(startBuyerSearch);
  const readMatches = useServerFn(getBuyerSearchMatches);
  const [now,setNow] = useState(Date.now());
  const trigger = useMutation({
    mutationFn:() => request({ data:{ leadId,workspaceId:workspaceId ?? '',kind } }),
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
  const firstMatches = (Array.isArray(job?.matches) ? job.matches : []) as unknown as BuyerProperty[];
  // Earlier manual scans for this client: their saved listing IDs/URLs mark what is already known.
  const earlier = (data ?? []).slice(1).filter(j => j.status === 'complete' || j.status === 'partial');
  const known = new Set(earlier.flatMap(j => (Array.isArray(j.matches) ? j.matches : []) as unknown as BuyerProperty[]).flatMap(p => [propertyKey(p), p.url].filter(Boolean) as string[]));
  const isNew = (p: BuyerProperty) => earlier.length > 0 && !known.has(propertyKey(p)) && !(p.url && known.has(p.url));
  // The card's action-row icon scrolls here and starts the same explicit manual search.
  useEffect(() => {
    const onRun = (event: Event) => { if ((event as CustomEvent<string>).detail !== leadId) return; document.getElementById(`buyer-matching-${leadId}`)?.scrollIntoView({ behavior:'smooth',block:'start' }); if (!active && workspaceId) trigger.mutate(); };
    window.addEventListener('client-match:run',onRun);
    return () => window.removeEventListener('client-match:run',onRun);
  },[leadId,active,workspaceId,trigger]);
  useEffect(() => { setExtraMatches([]);setExpanded(null); }, [job?.id]);
  const matches = [...firstMatches,...extraMatches].filter((property,index,all) => all.findIndex(other => propertyKey(other) === propertyKey(property)) === index);
  const total = Math.max(job?.matched_count ?? 0,matches.length);
  const lastChecked = job && !active ? new Date(String((job as Record<string, unknown>)['updated_at'] ?? job.created_at)) : null;
  const loadMore = async () => {
    if (!job || active || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await readMatches({ data:{ jobId:job.id,offset:matches.length,limit:BUYER_MATCH_PAGE_SIZE } });
      setExtraMatches(current => [...current,...(page.matches as unknown as BuyerProperty[])]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'טעינת ההתאמות נכשלה');
    } finally { setLoadingMore(false); }
  };
  return <section id={`buyer-matching-${leadId}`} className="space-y-2 scroll-mt-4 border-t border-border pt-4" aria-label="איתור נכסים להתאמה">
    <div className="flex items-center gap-2"><Search className="h-4 w-4 text-primary" /><h3 className="text-base font-semibold flex-1">איתור נכסים להתאמה</h3></div>
    <Button type="button" variant="outline" className={`relative w-full h-11 overflow-hidden gap-2 tabular-nums disabled:opacity-100 ${active ? 'border-primary bg-primary/15 text-primary' : stale ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground' : job?.status === 'complete' && matches.length ? 'border-success bg-success/10 text-foreground' : ''}`} disabled={!workspaceId || active || isLoading} onClick={() => trigger.mutate()} aria-live="polite" aria-busy={active}>
      {active && <span aria-hidden className="absolute inset-0 bg-primary/10 animate-pulse motion-reduce:animate-none" />}
      <span className="relative flex items-center justify-center gap-2 min-w-0">
        {active ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none shrink-0" /> : <Search className="h-4 w-4 shrink-0" />}
        {active ? `${job?.step || 'איתור נכסים'} · ${duration}` : stale ? 'הפרטים עודכנו · עדכון התאמות' : !job ? 'איתור נכסים מותאמים' : job.status === 'failed' ? 'החיפוש לא הושלם · ניסיון נוסף' : job.status === 'partial' ? `${total.toLocaleString('he-IL')} התאמות · השלמת חיפוש` : `${total.toLocaleString('he-IL')} התאמות · איתור מחדש`}
      </span>
    </Button>
    {lastChecked && <p className="text-sm text-muted-foreground">נבדק לאחרונה: {lastChecked.toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})}{earlier.length > 0 ? ` · ${matches.filter(isNew).length.toLocaleString('he-IL')} חדשים מאז הבדיקה הקודמת` : ''}</p>}
    {!active && job?.status === 'failed' && job.error && <p role="status" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-base text-destructive">{job.error}</p>}
    {!active && job && (job.status === 'complete' || job.status === 'partial') && !total && <p role="status" className="text-base text-muted-foreground">לא נמצאו נכסים באותה עיר, סוג עסקה ותקציב ביד2 או במאגר הפנימי לפי הדרישות בכרטיס ובשיחות.</p>}
    {total > 0 && <p className="text-sm text-muted-foreground">מוצגות {matches.length.toLocaleString('he-IL')} ההתאמות המדורגות ביותר מתוך {total.toLocaleString('he-IL')}.</p>}
    <div className="divide-y divide-border">
      {matches.map(property => {
        const key = propertyKey(property);
        const isExpanded = expanded === key;
        return <article key={key} className="bg-card text-card-foreground">
          <Button type="button" variant="ghost" aria-expanded={isExpanded} className="h-auto min-h-16 w-full items-start justify-start gap-3 whitespace-normal rounded-none px-0 py-3 text-start hover:bg-muted/30" onClick={() => setExpanded(current => current === key ? null : key)}>
            {property.photos[0] && <img src={property.photos[0]} alt="" className="h-16 w-20 shrink-0 self-start rounded-sm object-cover" loading="lazy" />}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 min-w-0">{isNew(property) && <span className="shrink-0 rounded-full bg-success px-2 py-0.5 text-[13px] font-semibold text-success-foreground">חדש</span>}<span className="block truncate text-base font-medium">{property.title || property.address}</span></span>
              <span className="mt-1 block text-sm text-muted-foreground">{[property.city,property.rooms ? `${property.rooms} חדרים` : '',sourceName(property.source)].filter(Boolean).join(' · ')}</span>
              {!!property.match_mismatches?.length && <span className="mt-1 block text-sm font-medium leading-6 text-foreground">התאמה חלקית: {property.match_mismatches.join(' · ')}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-base font-semibold"><span>{price(property.price)}</span><ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${isExpanded ? 'rotate-180' : ''}`} /></span>
          </Button>
          {isExpanded && <div className="space-y-3 rounded-b-lg bg-muted/30 px-3 pb-4 pt-1 text-base text-foreground">
            {!!property.match_reasons?.length && <p className="leading-7 text-muted-foreground">התאמה: {property.match_reasons.join(' · ')}</p>}
            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground"><span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{[property.city,property.neighborhood,property.address].filter(Boolean).join(' · ')}</span>{property.rooms !== null && <span className="flex items-center gap-1"><BedDouble className="h-4 w-4" />{property.rooms} חדרים</span>}{property.sqm !== null && <span className="flex items-center gap-1"><Ruler className="h-4 w-4" />{property.sqm.toLocaleString('he-IL')} מ״ר</span>}</div>
            {property.description && <p className="whitespace-pre-wrap leading-7">{property.description}</p>}
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span>{sourceName(property.source)}{property.last_seen_at ? ` · ${new Date(property.last_seen_at).toLocaleDateString('he-IL')}` : ''}</span>{property.url && <Button variant="outline" size="sm" asChild><a href={property.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />למודעה המקורית</a></Button>}</div>
          </div>}
        </article>;
      })}
    </div>
    {total > matches.length && <Button type="button" variant="outline" className="w-full text-base" disabled={active || loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}טען 10 נוספות</Button>}
  </section>;
}
