import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';

/**
 * Photo sets for the demo workspace: photos only (no addresses, names or ids), picked at random
 * from imported listings, 8 sets of 6, at the owner's request so demo screens never show empty frames.
 */
/** Only photos saved in our own storage: imported source links expire or block embedding and showed broken frames. */
const OWN_STORAGE = /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//;

/** Imported sets sometimes hold the broker's own portrait: a file outside the set's naming, or from another year than the rest. */
function propertyPhotosOnly(photos: string[]): string[] {
  const name = (url: string) => url.split('/').pop() ?? '';
  const year = (url: string) => name(url).match(/_(20\d\d)\d{4}/)?.[1] ?? null;
  const named = photos.filter(url => name(url).startsWith('y2_'));
  const base = named.length >= 3 ? named : photos;
  const years = base.map(year).filter(Boolean) as string[];
  const common = years.sort((a, b) => years.filter(y => y === b).length - years.filter(y => y === a).length)[0];
  return common ? base.filter(url => { const y = year(url); return !y || Math.abs(Number(y) - Number(common)) <= 1; }) : base;
}

export const Route = createFileRoute('/api/public/demo-photos')({
  server: {
    handlers: {
      GET: async () => {
        const { data } = await supabaseAdmin.from('listings').select('deal_type, media_photos').not('media_photos', 'is', null).order('created_at', { ascending: false }).limit(1000);
        const usable = (data ?? [])
          .map(row => ({ deal: row.deal_type === 'rent' ? 'rent' : 'sale', photos: (Array.isArray(row.media_photos) ? row.media_photos : []).filter((u): u is string => typeof u === 'string' && OWN_STORAGE.test(u)) }))
          .map(row => ({ ...row, photos: propertyPhotosOnly(row.photos) }))
          .filter(row => row.photos.length >= 3)
          .sort(() => Math.random() - 0.5);
        const pick = (deal: string, n: number) => usable.filter(row => row.deal === deal).slice(0, n).map(row => row.photos.slice(0, 10));
        return new Response(JSON.stringify({ sale: pick('sale', 14), rent: pick('rent', 10) }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
      },
    },
  },
});
