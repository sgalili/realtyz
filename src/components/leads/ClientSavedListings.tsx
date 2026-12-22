import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

type Saved = { id: string; listing: { id: string; slug: string | null; property_title: string | null; address: string | null; city: string | null; rooms: number | null; asking_price: number | null; image_url: string | null; media_photos: unknown } | null };

const photo = (l: NonNullable<Saved['listing']>) => {
  if (l.image_url) return l.image_url;
  const m = Array.isArray(l.media_photos) ? l.media_photos[0] : null;
  return typeof m === 'string' ? m : (m && typeof m === 'object' && 'url' in m ? String((m as { url: unknown }).url) : null);
};

/** Properties the broker imported or sent from this client's matches, kept on the client card. */
export function ClientSavedListings({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ['client-saved-listings', leadId],
    queryFn: async () => {
      const { data: rows, error } = await (supabase.from('lead_listings') as any)
        .select('id, listing:listings(id,slug,property_title,address,city,rooms,asking_price,image_url,media_photos)')
        .eq('lead_id', leadId).eq('relation', 'matched').order('created_at', { ascending: false });
      if (error) throw error;
      return ((rows ?? []) as Saved[]).filter(r => r.listing);
    },
  });
  if (!data.length) return null;
  const remove = async (id: string) => {
    await (supabase.from('lead_listings') as any).delete().eq('id', id);
    void queryClient.invalidateQueries({ queryKey: ['client-saved-listings', leadId] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-found-listings'] });
  };
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-bold text-foreground"><Bookmark className="h-4 w-4 text-primary" />נכסים ששמרתי ללקוח ({data.length.toLocaleString('he-IL')})</p>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {data.map(({ id, listing: l }) => {
          const img = photo(l!);
          const title = [l!.address, l!.city].filter(Boolean).join(', ') || l!.property_title || 'נכס';
          return (
            <li key={id} className="relative w-36 shrink-0 overflow-hidden rounded-lg border border-border bg-card">
              <a href={l!.slug ? `/p/${l!.slug}` : '/properties'} target="_blank" rel="noopener noreferrer" className="block">
                {img ? <img src={img} alt="" loading="lazy" className="h-20 w-full object-cover" /> : <span className="block h-20 w-full bg-muted" />}
                <span className="block truncate px-2 pt-1 text-xs font-semibold">{title}</span>
                <span className="block px-2 pb-1.5 text-xs text-muted-foreground">{[l!.rooms ? `${l!.rooms} חד׳` : '', l!.asking_price ? `₪${Number(l!.asking_price).toLocaleString('he-IL')}` : ''].filter(Boolean).join(' · ')}</span>
              </a>
              <button type="button" aria-label="הסרה מהלקוח" title="הסרה מהלקוח (הנכס נשאר במאגר)" onClick={() => void remove(id)} className="absolute end-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
