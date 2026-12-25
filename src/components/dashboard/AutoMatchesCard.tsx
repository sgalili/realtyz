import { useQuery } from '@tanstack/react-query';
import { Loader2, Home } from 'lucide-react';
import { useBuyerSearch } from '@/hooks/useBuyerSearch';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { useNavigate } from '@/lib/router-compat';
import { supabase } from '@/integrations/supabase/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { BuyerProperty } from '@/lib/buyerMatching';

const price = (value: number | null | undefined) => (value ? `₪${Number(value).toLocaleString('he-IL')}` : '');

/**
 * One card for every automatic match: each row is the client (round photo), a spark, and the property
 * found for them (square photo). Up to two best properties per client, newest searches first, then
 * properties still waiting for approval. A tap opens the client's page on the matched properties.
 */
export function AutoMatchesCard() {
  const navigate = useNavigate();
  const workspace = useActiveWorkspaceOwnerId();
  const { data = [], isLoading } = useBuyerSearch();
  const latest = data.filter((job, index) => data.findIndex((other) => other.lead_id === job.lead_id) === index);
  // Only clients whose search really found properties.
  const entries = latest.filter((job) => Array.isArray(job.matches) && job.matches.length > 0).flatMap((job) => ((Array.isArray(job.matches) ? job.matches : []) as unknown as BuyerProperty[]).slice(0, 2).map((property) => ({ job, property }))).slice(0, 8);
  const leadIds = [...new Set(entries.map((e) => e.job.lead_id).filter(Boolean))] as string[];
  const leads = useQuery({
    queryKey: ['auto-matches-leads', workspace, leadIds.join(',')],
    enabled: leadIds.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase.from('leads') as any).select('id, full_name, profile_picture_url').in('id', leadIds);
      return new Map(((data ?? []) as { id: string; full_name: string | null; profile_picture_url: string | null }[]).map((l) => [l.id, l]));
    },
  });
  const pending = useQuery({
    queryKey: ['auto-matches-pending', workspace],
    enabled: !!workspace,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase.from('listings').select('id, property_title, city, image_url').eq('workspace_owner_id', workspace!).eq('status', 'pending').order('created_at', { ascending: false }).limit(4);
      return (data ?? []) as { id: string; property_title: string | null; city: string | null; image_url: string | null }[];
    },
  });

  if (isLoading || pending.isLoading) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!entries.length && !pending.data?.length) return <p className="py-6 text-center text-sm text-muted-foreground">עדיין אין התאמות. כשנמצא נכס שמתאים ללקוח, הוא יופיע כאן.</p>;

  return (
    <div dir="rtl" className="divide-y divide-border/60">
      {entries.map(({ job, property }, index) => {
        const lead = leads.data?.get(String(job.lead_id));
        const name = lead?.full_name?.trim() || job.buyer_name || 'לקוח';
        const photo = property.photos?.[0];
        return (
          <button key={`${job.id}:${index}`} type="button" onClick={() => navigate(`/lead-crm/${job.lead_id}`)} className="flex w-full items-center gap-2.5 py-2.5 text-start">
            <Avatar className="h-11 w-11 shrink-0"><AvatarImage src={lead?.profile_picture_url ?? undefined} alt="" /><AvatarFallback>{name.slice(0, 1)}</AvatarFallback></Avatar>
            {photo ? <img src={photo} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg object-cover" /> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted"><Home className="h-5 w-5 text-muted-foreground" /></span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{name}</span>
              <span className="block truncate text-xs text-muted-foreground">{[property.title || property.address, property.city].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="shrink-0 text-xs font-bold tabular-nums">{price(property.price)}</span>
          </button>
        );
      })}
      {pending.data?.map((listing) => (
        <button key={listing.id} type="button" onClick={() => navigate(`/properties/${listing.id}`)} className="flex w-full items-center gap-2.5 py-2.5 text-start">
          {listing.image_url ? <img src={listing.image_url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg object-cover" /> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted"><Home className="h-5 w-5 text-muted-foreground" /></span>}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{listing.property_title || 'נכס חדש'}</span>
            <span className="block truncate text-xs text-muted-foreground">{listing.city ? `${listing.city} · ` : ''}ממתין לאישור</span>
          </span>
        </button>
      ))}
    </div>
  );
}
