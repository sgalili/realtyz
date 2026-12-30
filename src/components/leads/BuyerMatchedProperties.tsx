import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getBuyerSearchMatches, requestBuyerSearch, startBuyerSearch } from '@/lib/buyerSearch.functions';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Loader2, BedDouble, Ruler, MapPin, ChevronDown, Download, Send, Check, ExternalLink } from 'lucide-react';
import yad2Symbol from '@/assets/yad2-source-symbol.png.asset.json';
import { supabase } from '@/integrations/supabase/client';
import { autoImportResult } from '@/lib/propertyAutoImport';
import type { UnifiedResult } from '@/lib/propertySearch';
import { useNavigate } from '@/lib/router-compat';
import { buildClientChatNavigation } from '@/lib/clientChatNavigation';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import { buyerPropertyScore, type BuyerProperty } from '@/lib/buyerMatching';
import { BUYER_MATCH_PAGE_SIZE } from '@/lib/buyerSearchPagination';
import { mergeBuyerSearchHistory } from '@/lib/buyerSearchHistory';
import { Button } from '@/components/ui/button';
import { SendPropertyToClient } from '@/components/leads/SendPropertyToClient';
import { DailyScanControl } from '@/components/leads/DailyScanControl';
import { SentPropertiesHistory, useLeadPropertySends } from '@/components/leads/SentPropertiesHistory';
import { findSend, significantChange } from '@/lib/propertySendHistory';

const sourceName = (source:string) => ({ yad2:'יד2',crm:'נכסי המשרד',madlan:'מדלן',facebook:'פייסבוק',network:'נכסי מתווכים',additional:'מקורות נוספים' }[source] ?? source);
const price = (value:number | null) => value === null ? '' : `₪${value.toLocaleString('he-IL')}`;
const IGNORED = new Set(['rita_last_call','homely_raw','extra_fields']);
/** Scrolls an element up to just under the sticky client toolbar, never behind it. */
function scrollBelowToolbar(el: HTMLElement | null) {
  if (!el) return;
  const main = el.closest('main') as HTMLElement | null;
  const bar = document.querySelector('[role=toolbar][aria-label="פעולות לקוח"]');
  const limit = (bar?.getBoundingClientRect().bottom ?? 0) + 12;
  const delta = el.getBoundingClientRect().top - limit;
  if (delta > 0 && el.getBoundingClientRect().top < window.innerHeight - 120) return;
  (main ?? window).scrollBy({ top: delta, behavior: 'smooth' });
}
const propertyKey = (property:BuyerProperty) => `${property.source}:${property.id}`;

/** How many matched properties the client's "איתור נכסים" button counts: the saved matches of every search. */
export function useBuyerMatchCount(leadId: string): number {
  const { data: all } = useBuyerSearch(leadId || undefined);
  const data = leadId ? (all ?? []).filter(j => (j as { lead_id?: string }).lead_id === leadId) : [];
  const job = data[0];
  const first = (Array.isArray(job?.matches) ? job.matches : []) as unknown as BuyerProperty[];
  const earlier = data.slice(1).filter(j => j.status === 'complete' || j.status === 'partial');
  const merged = mergeBuyerSearchHistory(first, earlier.map(j => (Array.isArray(j.matches) ? j.matches : []) as unknown as BuyerProperty[]));
  return merged.length + Math.max(0, (job?.matched_count ?? 0) - first.length);
}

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
  const navigate = useNavigate();
  const [busy,setBusy] = useState<string | null>(null);
  const [imported,setImported] = useState<Record<string,string>>({});
  // Office properties are already in the office; any other source is imported in full (text, photos, details) first.
  // Every property imported or sent from here is kept on the client card ("נכסים ששמרתי ללקוח").
  const keepForClient = async (listingId:string) => {
    await (supabase.from('lead_listings') as any).upsert({ lead_id:leadId,listing_id:listingId,relation:'matched' },{ onConflict:'lead_id,listing_id',ignoreDuplicates:true });
    void queryClient.invalidateQueries({ queryKey:['client-saved-listings',leadId] });
  };
  const ensureListing = async (property:BuyerProperty) => {
    const key = propertyKey(property);
    if (property.source === 'crm') { void keepForClient(property.id).catch(() => {}); return property.id; }
    if (imported[key]) return imported[key];
    const id = await autoImportResult({ source: property.source, url: property.url ?? null, title: property.title, raw: {} } as unknown as UnifiedResult);
    setImported(current => ({ ...current,[key]:id }));
    void queryClient.invalidateQueries({ queryKey:['listings'] });
    await keepForClient(id).catch(() => {});
    return id;
  };
  const importOnly = async (property:BuyerProperty) => {
    setBusy(`import:${propertyKey(property)}`);
    try { await ensureListing(property); toast.success('הנכס יובא למאגר הנכסים שלך עם כל הפרטים והתמונות'); }
    catch (error) { toast.error(error instanceof Error && /[\u0590-\u05ff]/.test(error.message) ? error.message : 'ייבוא הנכס נכשל. נסו שוב'); }
    finally { setBusy(null); }
  };
  // Sending starts with a full preview; nothing is imported or sent before the broker confirms there.
  const [composing,setComposing] = useState<string | null>(null);
  const openChat = async () => {
    const { data: lead } = await supabase.from('leads').select('full_name, profile_picture_url').eq('id', leadId).maybeSingle();
    navigate(`/inbox?lead=${encodeURIComponent(leadId)}&channel=whatsapp`, { state: buildClientChatNavigation({ leadId, name: (lead as { full_name?: string } | null)?.full_name || 'ללא שם', avatarUrl: (lead as { profile_picture_url?: string | null } | null)?.profile_picture_url ?? null, returnTo: `${window.location.pathname}${window.location.search}` }) });
  };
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
    const onRun = (event: Event) => { if ((event as CustomEvent<string>).detail !== leadId) return; scrollBelowToolbar(document.getElementById(`buyer-matching-${leadId}`)); if (!active && workspaceId) trigger.mutate(); };
    window.addEventListener('client-match:run',onRun);
    return () => window.removeEventListener('client-match:run',onRun);
  },[leadId,active,workspaceId,trigger]);
  // A buyer or renter with no search yet is searched once at once; the daily scan is offered after it.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || isLoading || !data || data.length > 0 || !workspaceId || trigger.isPending) return;
    autoStarted.current = true;
    trigger.mutate();
  }, [isLoading, data, workspaceId, trigger]);
  useEffect(() => { setExtraMatches([]);setExpanded(null); }, [job?.id]);
  const latestMatches = [...firstMatches,...extraMatches];
  // Matches kept from earlier searches pass today's requirements again (a safe room added later hides those without one).
  // The card's current details win over the ones the search ran with (ממ״ד made required after the search hides listings without one).
  const current = { ...criteria, ...Object.fromEntries(Object.entries(preferences ?? {}).filter(([k, v]) => typeof v === 'boolean' || ['rooms_min','rooms_max','budget_max','budget_min','sqm_min','sqm_max'].includes(k))) };
  const stillFits = (p: BuyerProperty) => { try { return !p.attributes || buyerPropertyScore(current, p).eligible; } catch { return true; } };
  const { data: sends = [] } = useLeadPropertySends(leadId);
  const [showSent,setShowSent] = useState(false);
  const allMatches = mergeBuyerSearchHistory(latestMatches.filter(stillFits), earlier.map(savedJob => ((Array.isArray(savedJob.matches) ? savedJob.matches : []) as unknown as BuyerProperty[]).filter(stillFits)));
  // Already sent to this client (same ad or the same property details): hidden, unless the price dropped since; a property the client ruled out stays hidden the same way.
  const sentInfo = new Map(allMatches.map(p => { const send = findSend(p, sends, imported[propertyKey(p)]); return [propertyKey(p), send ? { send, change: significantChange(p, send) } : null] as const; }));
  const hiddenSent = allMatches.filter(p => { const info = sentInfo.get(propertyKey(p)); return !!info && !info.change; });
  const matches = showSent ? allMatches : allMatches.filter(p => !hiddenSent.includes(p));
  // Earlier imports from these matches (before they were kept on the client): link them once, so they show in "נכסים ששמרתי ללקוח".
  const matchUrls = [...new Set(matches.filter(p => p.source === 'yad2' && p.url).map(p => p.url as string))].sort().join('|');
  useEffect(() => {
    if (!matchUrls || !workspaceId) return;
    let cancelled = false;
    void (async () => {
      const urls = matchUrls.split('|');
      const found: { id: string; source_url: string }[] = [];
      for (let i = 0; i < urls.length; i += 100) {
        const { data: rows } = await (supabase.from('listings') as any).select('id,source_url')
          .eq('workspace_owner_id', workspaceId).in('source_url', urls.slice(i, i + 100))
          .is('extracted_from_lead_id', null).is('canonical_duplicate_of', null);
        found.push(...((rows ?? []) as { id: string; source_url: string }[]));
      }
      if (cancelled || !found.length) return;
      if (cancelled) return;
      // Only marks which results are already in the office. Assigning to the client happens only by the broker's own action
      // (import, send or the assign button): merely opening the matches once linked every known result to the client.
      const byUrl = new Map(found.map(f => [f.source_url, f.id]));
      setImported(current => { const next = { ...current }; matches.forEach(p => { const id = p.url ? byUrl.get(p.url) : undefined; if (id) next[propertyKey(p)] = id; }); return next; });
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [matchUrls, workspaceId, leadId]); // eslint-disable-line react-hooks/exhaustive-deps
  const latestTotal = Math.max(job?.matched_count ?? 0,latestMatches.length);
  const lastChecked = job && !active ? new Date(String((job as Record<string, unknown>)['updated_at'] ?? job.created_at)) : null;
  const loadMore = async () => {
    if (!job || active || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await readMatches({ data:{ jobId:job.id,offset:latestMatches.length,limit:BUYER_MATCH_PAGE_SIZE } });
      setExtraMatches(current => [...current,...(page.matches as unknown as BuyerProperty[])]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'טעינת ההתאמות נכשלה');
    } finally { setLoadingMore(false); }
  };
  const missingStep = !active && job?.status === 'failed' && job?.step === 'חסרים נתונים קריטיים' ? String(job?.error ?? '') : '';
  useEffect(() => { if (missingStep) window.dispatchEvent(new CustomEvent('client-match:missing', { detail: { leadId, error: missingStep } })); }, [missingStep, leadId]);
  return <section id={`buyer-matching-${leadId}`} className="space-y-2 scroll-mt-4" aria-label="איתור נכסים להתאמה">
    {active && <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-md border border-primary bg-primary/10 p-2 text-lg text-primary"><Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" /><span className="min-w-0 break-words">{`${job?.step || 'איתור נכסים'} · ${duration}`}</span></p>}
    {lastChecked && <p className="text-sm text-muted-foreground">נבדק לאחרונה: {lastChecked.toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'})}{earlier.length > 0 ? ` · ${matches.filter(p => isNew(p) && !sentInfo.get(propertyKey(p))).length.toLocaleString('he-IL')} חדשים מאז הבדיקה הקודמת` : ''}</p>}
    {lastChecked && <DailyScanControl leadId={leadId} kind={kind} />}
    <SentPropertiesHistory leadId={leadId} />
    {hiddenSent.length > 0 && <button type="button" className="text-sm text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowSent(v => !v)}>{showSent ? 'הסתרת נכסים שכבר נשלחו' : `${hiddenSent.length.toLocaleString('he-IL')} נכסים שכבר נשלחו ללקוח הוסתרו · הצגה`}</button>}
    {/* Missing city or budget is not an error: the requirements box above asks for them, then searches. */}
    {!active && job?.status === 'failed' && job?.step !== 'חסרים נתונים קריטיים' && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-base text-destructive"><span className="min-w-0 break-words">{job.error || 'החיפוש נכשל'}</span><Button type="button" size="sm" variant="ghost" className="shrink-0 text-base text-destructive" onClick={() => trigger.mutate()}>ניסיון חוזר</Button></div>}
    {!active && job && (job.status === 'complete' || job.status === 'partial') && !matches.length && <p role="status" className="pb-16 text-base leading-7 text-muted-foreground">לא נמצאו נכסים מתאימים ביד2 או במאגר שלך לפי הדרישות בכרטיס.</p>}
    {matches.length > 0 && <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">נכסים מותאמים ({Math.max(latestTotal - latestMatches.length, 0) + matches.length})</p>}
    {matches.length > 0 && <p className="text-sm text-muted-foreground">מוצגות {matches.length.toLocaleString('he-IL')} התאמות שמורות. תוצאות האיתור האחרון מופיעות ראשונות.</p>}
    <div className="space-y-2">
      {matches.map(property => {
        const key = propertyKey(property);
        const isExpanded = expanded === key;
        const toggle = () => setExpanded(current => current === key ? null : key);
        const iconButton = 'inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50';
        return <article key={key} className="overflow-clip rounded-lg border border-border bg-card px-2 text-card-foreground">
          <div role="button" tabIndex={0} aria-expanded={isExpanded} className="flex min-h-16 w-full cursor-pointer items-start gap-3 py-3 text-start hover:bg-muted/30" onClick={toggle} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); } }}>
            <span className="flex shrink-0 flex-col items-center gap-0.5 self-start">
              {property.photos[0] ? <img src={property.photos[0]} alt="" className="h-16 w-20 rounded-sm object-cover" loading="lazy" /> : <span className="h-16 w-20 rounded-sm bg-muted" />}
              <ChevronDown aria-hidden="true" className={`h-4 w-4 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none ${isExpanded ? 'rotate-180' : ''}`} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1.5">{isNew(property) && !sentInfo.get(key) && <span className="shrink-0 rounded-full bg-success px-2 py-0.5 text-[13px] font-semibold text-success-foreground">חדש</span>}<span className="block truncate text-base font-medium">{property.title || property.address}</span></span>
              <span className="mt-1 block text-sm text-muted-foreground">{[property.city,property.rooms ? `${property.rooms} חדרים` : '',sourceName(property.source)].filter(Boolean).join(' · ')}</span>
              {(() => { const info = sentInfo.get(key); if (!info) return null; const d = new Date(info.send.sent_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
                return <span className={`mt-1 block text-sm font-semibold ${info.change ? 'text-[#c2410c]' : 'text-muted-foreground'}`}>{info.send.response === 'rejected' ? `נפסל ע״י הלקוח (נשלח ${d})` : `כבר נשלח ב־${d}`}{info.change ? ` · ${info.change}` : ''}</span>; })()}
              {!!property.match_mismatches?.length && <span className="mt-1 line-clamp-2 text-sm font-medium leading-6 text-foreground">התאמה חלקית: {property.match_mismatches.join(' · ')}</span>}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {/* Send and import sit on the folded card's top corner; the clicks never fold or unfold it. */}
              <span className="flex items-center gap-0.5" onClick={event => event.stopPropagation()}>
                {property.source === 'yad2' && property.url && <button type="button" className={iconButton} aria-label={imported[key] ? 'יובא למאגר' : 'ייבוא למאגר הנכסים'} title={imported[key] ? 'יובא למאגר' : 'ייבוא למאגר הנכסים'} disabled={!!busy || !!imported[key]} onClick={() => void importOnly(property)}>{busy === `import:${key}` ? <Loader2 className="h-4 w-4 animate-spin" /> : imported[key] ? <Check className="h-4 w-4 text-success" /> : <Download className="h-4 w-4" />}</button>}
                <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#16a34a] text-white hover:bg-[#15803d] disabled:opacity-50" aria-label="שליחה ללקוח" title="שליחה ללקוח" aria-expanded={composing === key} disabled={!!busy} onClick={() => setComposing(current => current === key ? null : key)}><Send className="h-4 w-4 text-white" /></button>
              </span>
              {price(property.price) && <span className="text-base font-semibold">{price(property.price)}</span>}
            </span>
          </div>
          {/* Opens downward with a soft elastic ease. */}
          <div className={`grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] motion-reduce:transition-none ${isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`} aria-hidden={!isExpanded}>
            <div className="min-h-0 overflow-hidden">
              <div className="space-y-3 rounded-b-lg bg-muted/30 px-3 pb-4 pt-1 text-base text-foreground">
                {!!property.match_reasons?.length && <p className="leading-7 text-muted-foreground">התאמה: {property.match_reasons.join(' · ')}</p>}
                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                  {property.url && property.source === 'yad2' && <a href={property.url} target="_blank" rel="noopener noreferrer" aria-label="המודעה ביד 2" title="המודעה ביד 2" tabIndex={isExpanded ? 0 : -1} className="inline-flex shrink-0"><img src={yad2Symbol.url} alt="יד 2" className="h-7 w-7 rounded-md" /></a>}
                  {property.url && property.source !== 'yad2' && <a href={property.url} target="_blank" rel="noopener noreferrer" aria-label="למודעה המקורית" title="למודעה המקורית" tabIndex={isExpanded ? 0 : -1} className="inline-flex shrink-0 text-primary"><ExternalLink className="h-5 w-5" /></a>}
                  {[property.city,property.neighborhood,property.address].some(Boolean) && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{[property.city,property.neighborhood,property.address].filter(Boolean).join(' · ')}</span>}
                  {property.rooms !== null && <span className="flex items-center gap-1"><BedDouble className="h-4 w-4" />{property.rooms} חדרים</span>}
                  {property.sqm !== null && <span className="flex items-center gap-1"><Ruler className="h-4 w-4" />{property.sqm.toLocaleString('he-IL')} מ״ר</span>}
                </div>
                {property.description && <p className="whitespace-pre-wrap leading-7">{property.description}</p>}
              </div>
            </div>
          </div>
          {composing === key && <SendPropertyToClient leadId={leadId} property={property} ensureListing={ensureListing} onClose={() => setComposing(null)} onOpenChat={() => void openChat()} />}
        </article>;
      })}
    </div>
    {latestTotal > latestMatches.length && <Button type="button" variant="outline" className="w-full text-base" disabled={active || loadingMore} onClick={() => void loadMore()}>{loadingMore && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}טען 10 נוספות</Button>}
  </section>;
}
