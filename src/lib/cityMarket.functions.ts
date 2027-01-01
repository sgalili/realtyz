import { createServerFn } from '@tanstack/react-start';
import { cityBySlug } from './site/cityPages';

export type CityMarketListing = { id: string; title: string; price: number | null; image: string | null; rooms: number | null; sqm: number | null; neighborhood: string | null; deal_type: string | null };
export type CityMarket = { listings: number; offices: number; published: CityMarketListing[] };

/** A city page's market numbers: totals only, never a broker's name or a draft. The listings shown are only
 *  those their brokers published themselves. */
export const getCityMarket = createServerFn({ method: 'GET' })
  .inputValidator((input: { slug: string }) => ({ slug: String(input?.slug ?? '').slice(0, 40) }))
  .handler(async ({ data }): Promise<CityMarket | null> => {
    const city = cityBySlug(data.slug);
    if (!city) return null;
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
    const [{ count }, { data: owners }, { data: pub }] = await Promise.all([
      admin.from('listings').select('id', { count: 'exact', head: true }).eq('city', city.name).neq('status', 'discarded'),
      admin.from('listings').select('workspace_owner_id').eq('city', city.name).neq('status', 'discarded').limit(5000),
      admin.from('listings').select('id,property_title,asking_price,image_url,rooms,sqm,neighborhood,deal_type').eq('city', city.name).eq('is_published', true).eq('status', 'live').is('canonical_duplicate_of', null).order('created_at', { ascending: false }).limit(6),
    ]);
    const offices = new Set((owners ?? []).map(o => o.workspace_owner_id as string).filter(Boolean)).size;
    const published = (pub ?? []).map(l => ({
      id: l.id as string,
      title: String(l.property_title ?? '').trim() || `נכס ב${city.short ?? city.name}`,
      price: typeof l.asking_price === 'number' ? l.asking_price : Number(l.asking_price) || null,
      image: typeof l.image_url === 'string' && l.image_url.startsWith('https://') ? l.image_url : null,
      rooms: l.rooms == null ? null : Number(l.rooms) || null,
      sqm: l.sqm == null ? null : Number(l.sqm) || null,
      neighborhood: (l.neighborhood as string | null) ?? null,
      deal_type: (l.deal_type as string | null) ?? null,
    }));
    return { listings: count ?? 0, offices, published };
  });
