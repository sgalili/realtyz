import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Home, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { AnimatedExpansion } from '@/components/ui/animated-expansion';
import ExpandedPropertyDetails from '@/components/public/ExpandedPropertyDetails';

type Listing = { id: string; property_title: string | null; address: string | null; city: string | null; asking_price: number | null; deal_type: string | null; image_url: string | null; media_photos: unknown; source: string | null; extracted_from_lead_id: string | null };
type Linked = { key: string; linkId: string | null; relation: string; listing: Listing };

const photo = (l: Listing) => {
  if (l.image_url) return l.image_url;
  const m = Array.isArray(l.media_photos) ? l.media_photos[0] : null;
  return typeof m === 'string' ? m : (m && typeof m === 'object' && 'url' in m ? String((m as { url: unknown }).url) : null);
};

/** How the client is tied to the property, as the card's title says it. */
export function linkLabel(relation: string, kind: string): string {
  if (relation === 'owner') return kind === 'landlord' ? 'בעלים (משכיר)' : 'בעלים';
  if (relation === 'matched') return kind === 'renter' ? 'הותאם לשוכר' : kind === 'buyer' ? 'הותאם לקונה' : 'הותאם ללקוח';
  if (relation === 'interested') return kind === 'seller' || kind === 'landlord' ? 'בעלים' : 'מתעניין בנכס';
  if (relation === 'broker') return 'מתווך';
  if (relation === 'agent') return 'מזכיר';
  return 'משויך';
}

const COLS = 'id,property_title,address,city,asking_price,deal_type,image_url,media_photos,source,extracted_from_lead_id';
/** Where the property came from, so the card says it was assigned from found properties or the office's own. */
export const listingOrigin = (l: Pick<Listing, 'source' | 'extracted_from_lead_id'>) => (l.source ?? '').toLowerCase().includes('yad2') && !l.extracted_from_lead_id ? 'מנכסים שמצאתי' : 'מנכסי המשרד';

/** Every property tied to this client, each opening in one tap to the same details as the properties page. Nothing is sent to the client. */
export function ClientLinkedProperties({ leadId, kind }: { leadId: string; kind: string }) {
  const queryClient = useQueryClient();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const key = ['client-linked-properties', leadId];
  const { data = [] } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [{ data: links, error }, { data: owned }] = await Promise.all([
        (supabase.from('lead_listings') as any).select(`id, relation, listing:listings(${COLS})`).eq('lead_id', leadId).order('created_at', { ascending: false }),
        (supabase.from('listings') as any).select(COLS).eq('extracted_from_lead_id', leadId),
      ]);
      if (error) throw error;
      const rows: Linked[] = ((links ?? []) as { id: string; relation: string; listing: Listing | null }[]).filter(r => r.listing).map(r => ({ key: r.id, linkId: r.id, relation: r.relation, listing: r.listing! }));
      const seen = new Set(rows.map(r => r.listing.id));
      for (const l of (owned ?? []) as Listing[]) if (!seen.has(l.id)) rows.push({ key: `own:${l.id}`, linkId: null, relation: 'owner', listing: l });
      return rows;
    },
  });
  if (!data.length) return null;
  const unlink = async (linkId: string) => {
    await (supabase.from('lead_listings') as any).delete().eq('id', linkId);
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: ['client-saved-listings', leadId] });
  };
  return (
    <section aria-label="נכסים משויכים" className="space-y-1.5" dir="rtl">
      <p className="flex items-center gap-1.5 text-sm font-bold text-foreground"><Home className="h-4 w-4 text-success" />נכסים משויכים ({data.length.toLocaleString('he-IL')})</p>
      <ul className="space-y-2">
        {data.map(({ key: k, linkId, relation, listing: l }) => {
          const open = openKey === k;
          const img = photo(l);
          const title = l.property_title || [l.address, l.city].filter(Boolean).join(', ') || 'נכס';
          const price = Number(l.asking_price) > 0 ? `₪${Number(l.asking_price).toLocaleString('he-IL')}` : '';
          return (
            <li key={k} className="overflow-hidden rounded-lg border border-border bg-card">
              <div className="flex items-center gap-2 p-2">
                <button type="button" aria-expanded={open} onClick={() => setOpenKey(open ? null : k)} className="flex min-w-0 flex-1 items-center gap-2 text-start">
                  {img ? <img src={img} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-md object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-md bg-muted" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-[hsl(var(--sale))]">{linkLabel(relation, kind)} · {listingOrigin(l)}</span>
                    <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
                    {price && <span className={`block text-sm font-bold ${l.deal_type === 'rent' ? 'text-sale' : 'text-success'}`}>{price}</span>}
                  </span>
                  <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {linkId && <button type="button" aria-label="ביטול השיוך" title="ביטול השיוך (הנכס נשאר במאגר)" onClick={() => void unlink(linkId)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>}
              </div>
              <AnimatedExpansion open={open} natural autoReveal={false}>
                <div className="min-w-0 border-t border-border p-3">{open && <ExpandedPropertyDetails idOrSlug={l.id} isFav={false} onFavorite={() => {}} />}</div>
              </AnimatedExpansion>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
