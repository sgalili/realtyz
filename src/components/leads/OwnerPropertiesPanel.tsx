import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Home, Search, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useActiveWorkspaceOwnerId } from '@/hooks/useWorkspace';
import { Input } from '@/components/ui/input';
import { Link } from '@/lib/router-compat';
import { useLeadTimelineCounts } from '@/hooks/useLeadTimelineCounts';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { PublicListingPublisher } from '@/components/public/PublicListingPublisher';

type Deal = 'sale' | 'rent';
type Row = { id: string; property_title: string | null; address: string | null; city: string | null; rooms: number | null; asking_price: number | null; source: string | null; status: string | null; image_url: string | null; media_photos: unknown; source_metadata: Record<string, unknown> | null; extracted_from_lead_id: string | null };
type Owner = { id: string; full_name: string | null; phone: string | null };

const firstPhoto = (r: Row) => r.image_url || (Array.isArray(r.media_photos) ? (r.media_photos as Array<string | { url?: string }>).map(p => typeof p === 'string' ? p : p?.url).find(Boolean) : null) || null;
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
        .select('id,property_title,address,city,rooms,asking_price,source,status,image_url,media_photos,source_metadata,extracted_from_lead_id')
        .eq('workspace_owner_id', ws).eq('deal_type', deal).neq('status', 'discarded')
        .order('created_at', { ascending: false }).range(from, to));
      const ids = rows.map(r => r.id);
      const links: Array<{ listing_id: string; lead_id: string }> = [];
      for (let i = 0; i < ids.length; i += 200) {
        const { data: l } = await (supabase.from('lead_listings') as any).select('listing_id,lead_id').in('listing_id', ids.slice(i, i + 200));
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
  const searchExpanded = searchFocused || q.trim().length > 0;
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return data;
    return data.filter(r => [r.property_title, r.address, r.city, r.owner?.full_name, r.owner?.phone].some(v => String(v ?? '').toLowerCase().includes(t)));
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
        : <ul className="max-h-[60vh] divide-y divide-border/50 overflow-y-auto">
          {rows.map(r => { const photo = firstPhoto(r); return (
            <li key={r.id} className="grid grid-cols-[56px_minmax(0,1fr)] items-start gap-3 p-2">
              {photo ? <img src={photo} alt="" loading="lazy" className="h-14 w-14 rounded-md object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-md bg-muted"><Home className="h-5 w-5 text-muted-foreground" /></div>}
              <div className="min-w-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Link to={`/properties/${r.id}`} className="truncate font-medium hover:underline">{r.address || r.property_title || 'נכס'}</Link>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{fmt(r.asking_price)}{deal === 'rent' && r.asking_price ? ' / לחודש' : ''}</span>
                </div>
                <div className="truncate text-xs text-muted-foreground">{[r.city, r.rooms ? `${r.rooms} חד׳` : null, r.source === 'yad2' ? 'יובא מיד2' : 'במאגר המשרד'].filter(Boolean).join(' · ')}</div>
                {r.owner ? <span className="mt-1 flex min-w-0 items-center gap-3"><button type="button" data-lead-row={r.owner.id} onClick={() => onOpenOwner(r.owner!.id)} className="inline-flex min-w-0 items-center gap-1 text-sm text-primary hover:underline">
                  <UserRound className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{r.owner.full_name || 'בעל הנכס'}{r.owner.phone ? ` · ${displayPhone(r.owner.phone)}` : ''}</span>
                </button><button type="button" onClick={() => onOpenTimeline(r.owner!.id)} title="פתיחת ציר הזמן" aria-label={`ציר זמן: ${counts?.[r.owner.id] ?? 0} אירועים`} className="shrink-0 text-xs text-muted-foreground hover:text-primary hover:underline">ציר זמן ({counts?.[r.owner.id] ?? '…'})</button></span> : <span className="mt-1 block text-xs text-muted-foreground">בעל הנכס לא משויך</span>}
              </div>
            </li>); })}
        </ul>}
    </section>
  );
}
