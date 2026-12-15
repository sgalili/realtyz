import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';

/**
 * Photo sets for the demo workspace: photos only (no addresses, names or ids), picked at random
 * from imported listings, 8 sets of 6, at the owner's request so demo screens never show empty frames.
 */
export const Route = createFileRoute('/api/public/demo-photos')({
  server: {
    handlers: {
      GET: async () => {
        const { data } = await supabaseAdmin.from('listings').select('deal_type, media_photos').not('media_photos', 'is', null).order('created_at', { ascending: false }).limit(300);
        const usable = (data ?? [])
          .map(row => ({ deal: row.deal_type === 'rent' ? 'rent' : 'sale', photos: (Array.isArray(row.media_photos) ? row.media_photos : []).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)) }))
          .filter(row => row.photos.length >= 6)
          .sort(() => Math.random() - 0.5);
        const pick = (deal: string, n: number) => usable.filter(row => row.deal === deal).slice(0, n).map(row => row.photos.slice(0, 6));
        return new Response(JSON.stringify({ sale: pick('sale', 8), rent: pick('rent', 8) }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
      },
    },
  },
});
