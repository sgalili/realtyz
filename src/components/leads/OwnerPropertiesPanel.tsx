import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Input } from '@/components/ui/input';
import { useLeadTimelineCounts } from '@/hooks/useLeadTimelineCounts';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { PublicListingPublisher } from '@/components/public/PublicListingPublisher';
import StandardPropertyCard from '@/components/public/StandardPropertyCard';
import ExpandedPropertyDetails from '@/components/public/ExpandedPropertyDetails';
import PropertyContactActions from '@/components/public/PropertyContactActions';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import { ritaPropertyPremsg } from '@/lib/ritaPremsg';
import type { PublicCard } from '@/pages/PublicListingsBoard';
import { matchesSearch } from '@/lib/searchMatch';

type Deal = 'sale' | 'rent';
type Row = { id: string; slug?: string | null; neighborhood?: string | null; sqm?: number | null; floor?: number | null; description?: string | null; deal_type?: string | null; features?: Record<string, unknown> | null; contact_options?: unknown; property_title: string | null; address: string | null; city: string | null; rooms: number | null; asking_price: number | null; source: string | null; status: string | null; image_url: string | null; media_photos: unknown; source_metadata: Record<string, unknown> | null; extracted_from_lead_id: string | null };
type Owner = { id: string; full_name: string | null; phone: string | null };

// The gallery wins over the stored cover, so a photo removed in editing disappears here too.
const photoList = (r: Row) => (Array.isArray(r.media_photos) ? (r.media_photos as Array<string | { url?: string }>).map(p => typeof p === 'string' ? p : p?.url).filter((u): u is string => !!u) : []);
const toCard = (r: Row): PublicCard => {
  const photos = photoList(r);
  return { id: r.id, slug: r.slug ?? null, title: r.property_title, city: r.city, neighborhood: r.neighborhood ?? null, street: r.address ?? '', deal_type: r.deal_type ?? null,
    rooms: r.rooms, sqm: r.sqm ?? null, floor: r.floor ?? null, total_floors: null, price: r.asking_price, description: r.description ?? null,
    photos: photos.length ? photos : r.image_url ? [r.image_url] : [], contact_options: (r.contact_options ?? null) as PublicCard['contact_options'],
    property_type: (r.features?.property_type as string | undefined) ?? null, features: r.features ?? undefined };
};
const fmt = (n: number | null) => n ? `₪${Math.round(n).toLocaleString('he-IL')}` : 'ללא מחיר';
const displayPhone = (p: string | null) => { const d = String(p ?? '').replace(/\D/g, ''); const l = d.startsWith('972') ? `0${d.slice(3)}` : d; return l.length === 10 ? `${l.slice(0, 3)}-${l.slice(3)}` : (p ?? ''); };

/** Workspace properties of one deal type; owner names open the owner's CRM card. */
export function useOwnerProperties(deal: Deal) {
  const ws = useActiveWorkspaceOwnerId();
  return useQuery({
    queryKey: ['owner-properties', ws ?? 'none', deal],
    enabled: !!ws,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 20_000,
    queryFn: async () => {
      const rows = await fetchAllPages<Row>((from, to) => (supabase.from('listings') as any)
        .select('id,slug,property_title,address,city,neighborhood,rooms,sqm,floor,description,deal_type,features,contact_options,asking_price,source,status,image_url,media_photos,source_metadata,extracted_from_lead_id')
        .eq('workspace_owner_id', ws).eq('deal_type', deal).neq('status', 'discarded')
        .order('created_at', { ascending: false }).range(from, to));
      const ids = rows.map(r => r.id);
      const links: Array<{ listing_id: string; lead_id: string }> = [];
      for (let i = 0; i < ids.length; i += 200) {
        const { data: l } = await (supabase.from('lead_listings') as any).select('listing_id,lead_id').in('listing_id', ids.slice(i, i + 200)).neq('relation', 'matched');
        links.push(...(l ?? []));
      }
      const ownerByListing = new Map<string, string>();
      rows.forEach(r => { if (r.extracted_from_lead_id) ownerByListing.set(r.id, r.extracted_from_lead_id); });
      links.forEach(l => { if (!ownerByListing.has(l.listing_id)) ownerByListing.set(l.listing_id, l.lead_id); });
      const leadIds = [...new Set(ownerByListing.values())];
      const owners = new Map<string, Owner>();
      for (let i = 0; i < leadIds.length; i += 200) {
        const { data: o } = await (supabase.from('leads') as any).select('id,full_name,phone').eq('workspace_owner_id', ws).in('id', leadIds.slice(i, i + 200));
        (o ?? []).forEach((x: Owner) => owners.set(x.id, x));
      }
      return rows.map(r => ({ ...r, owner: owners.get(ownerByListing.get(r.id) ?? '') ?? null }));
    },
  });
}

export function OwnerPropertiesPanel({ deal, onOpenOwner, onOpenTimeline }: { deal: Deal; onOpenOwner: (leadId: string) => void; onOpenTimeline: (leadId: string) => void }) {
  const { data = [], isLoading, isError } = useOwnerProperties(deal);
  const { data: counts } = useLeadTimelineCounts(data.flatMap(r => r.owner ? [r.owner.id] : []));
  const [q, setQ] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const searchExpanded = searchFocused || q.trim().length > 0;
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return data;
    return data.filter(r => matchesSearch(t, [r.property_title, r.address, r.city, r.owner?.full_name, r.owner?.phone], [r.owner?.phone]));
  }, [data, q]);
  const label = deal === 'sale' ? 'נכסים למכירה' : 'נכסים להשכרה';
  return (
    <section dir="rtl" aria-label={label} className="mb-3 rounded-lg border border-border/60 bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/50 p-2">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{label} ({rows.length})</h2>
        <div className={`relative min-w-0 transition-[width,padding] duration-200 ${searchExpanded ? 'w-full' : 'w-44 shrink-0 sm:ms-auto sm:w-64'}`}>
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="חיפוש נכס או בעלים"
            aria-label={`חיפוש ${label}`}
            className={`w-full pe-10 text-sm transition-[height,padding] duration-200 ${searchExpanded ? 'h-11 px-4 py-3' : 'h-8 px-3'}`}
          />
        </div>
      </div>
      {isLoading ? <p className="p-4 text-sm text-muted-foreground">טוען נכסים…</p>
        : isError ? <p className="p-4 text-sm text-muted-foreground">לא ניתן לטעון את הנכסים כרגע</p>
        : !rows.length ? <div className="flex flex-wrap items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
          <span>{q ? 'לא נמצאו נכסים תואמים' : `אין עדיין ${label} במשרד`}</span>
          {!q.trim() && deal === 'sale' && <PublicListingPublisher label="הוסף נכס" triggerClassName="!h-9 !px-4 !text-[15px]" />}
        </div>
        : <div className="property-card-grid p-2">
          {/* Same card and in place expansion as the properties page: details, map and the three action buttons. */}
          {rows.map(r => { const card = toCard(r); const open = expandedId === r.id; return (
            <Fragment key={r.id}>
              <div className="min-w-0">
                <StandardPropertyCard card={card} signedIn isMine onFavorite={() => {}} expanded={open} onOpen={() => setExpandedId(id => id === r.id ? null : r.id)} showContact showOwnerMenu />
                {r.owner ? <span className="mt-1 flex min-w-0 items-center gap-3 px-1"><button type="button" data-lead-row={r.owner.id} onClick={() => onOpenOwner(r.owner!.id)} className="inline-flex min-w-0 items-center gap-1 text-sm text-primary hover:underline">
                  <UserRound className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{r.owner.full_name || 'בעל הנכס'}{r.owner.phone ? ` · ${displayPhone(r.owner.phone)}` : ''}</span>
                </button><button type="button" onClick={() => onOpenTimeline(r.owner!.id)} title="פתיחת ציר הזמן" aria-label={`ציר זמן: ${counts?.[r.owner.id] ?? 0} אירועים`} className="shrink-0 text-xs text-muted-foreground hover:text-primary hover:underline">ציר זמן ({counts?.[r.owner.id] ?? '…'})</button></span>
                  : <span className="mt-1 block px-1 text-xs text-muted-foreground">בעל הנכס לא משויך</span>}
              </div>
              <div className="col-span-full min-w-0">
                <AnimatedExpansion natural open={open}>
                  {open && <div className="space-y-3 rounded-lg border bg-card p-3 lg:p-5">
                    <ExpandedPropertyDetails idOrSlug={r.id} isFav={false} onFavorite={() => {}} onClose={() => setExpandedId(null)} />
                    <PropertyContactActions listingId={r.id} title={card.title || 'נכס'} dealType={card.deal_type} premsg={ritaPropertyPremsg(card)} options={card.contact_options} defaultAllActions compact showShare={false} formAsButton className="sticky bottom-0 z-20 -mx-3 -mb-3 border-t border-border bg-card px-3 pb-3 pt-2 lg:-mx-5 lg:-mb-5 lg:px-5 lg:pb-5" />
                  </div>}
                </AnimatedExpansion>
              </div>
            </Fragment>); })}
        </div>}
    </section>
  );
}
