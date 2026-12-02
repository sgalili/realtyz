import { Link } from '@/lib/router-compat';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Loader2, ArrowLeft, MapPin } from 'lucide-react';
import type { BuyerProperty } from '@/lib/buyerMatching';

/** Both dashboard summaries read the same persisted, workspace-scoped search jobs. */
export function BuyerMatchingSummary({ discovered = false }: { discovered?: boolean }) {
  const { data = [], isLoading, isError } = useBuyerSearch();
  const workspace = useActiveWorkspaceOwnerId();
  const pending = useQuery({
    queryKey: ['pending-listings-summary', workspace], enabled: discovered && !!workspace,
    queryFn: async () => {
      if (!workspace) return [];
      const result = await supabase.from('listings').select('id,property_title,city').eq('workspace_owner_id',workspace).eq('status','pending').order('created_at',{ascending:false}).limit(5);
      if (result.error) throw result.error;
      return result.data ?? [];
    }, refetchInterval: 10000,
  });
  const latest = data.filter((job,index) => data.findIndex(other => other.lead_id === job.lead_id) === index);
  const entries = latest.flatMap<{ job: (typeof data)[number]; property: BuyerProperty | null }>(job => {
    const matches = (Array.isArray(job.matches) ? job.matches : []) as unknown as BuyerProperty[];
    return discovered ? matches.filter(property => property.source !== 'crm' && property.source !== 'network').map(property => ({ job, property })) : [{job,property:null}];
  }).slice(0,5);
  return <div dir="rtl" className="space-y-2">
    {(isLoading || pending.isLoading) && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
    {(isError || pending.isError) && <p className="text-sm text-muted-foreground">הטעינה נכשלה</p>}
    {!isLoading && !isError && !entries.length && !(pending.data?.length) && <p className="text-sm text-muted-foreground">{discovered ? 'אין נכסים חדשים' : 'טרם בוצעו התאמות'}</p>}
    {pending.data?.map(property => <Button key={property.id} asChild variant="ghost" className="h-auto w-full justify-start gap-3 whitespace-normal py-2"><Link to={`/properties/${property.id}`}><MapPin className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 text-start"><span className="block truncate">{property.property_title || property.city}</span><span className="text-xs text-muted-foreground">ממתין לבדיקה</span></span><ArrowLeft className="h-4 w-4" /></Link></Button>)}
    {entries.map(({job,property},index) => <Button key={`${job.id}:${index}`} variant="ghost" asChild className="h-auto w-full justify-start gap-3 whitespace-normal py-2"><Link to={`/lead-crm/${job.lead_id}`}>
      {['queued','searching'].includes(job.status) ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" /> : <MapPin className="h-4 w-4 shrink-0 text-primary" />}
      <span className="min-w-0 flex-1 text-start"><span className="block truncate font-medium">{property?.title || job.buyer_name}</span><span className="block text-xs text-muted-foreground">{property ? `${property.city} · ${job.buyer_name}` : `${job.matched_count} התאמות · ${job.step}`}</span></span><ArrowLeft className="h-4 w-4 shrink-0" />
    </Link></Button>)}
  </div>;
}