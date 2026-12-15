import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buildRecordingSeed } from './demoRecordingSeed';

/**
 * Super admin only: fills a real recording workspace (for tutorial videos) with the fictional demo
 * properties and clients. Runs once per workspace; Rita autopilot stays off on every seeded client.
 */
export const seedRecordingWorkspace = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone: z.string().max(25), origin: z.string().url().startsWith('https://') }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (error || !admin) throw new Error('פעולה לסופר אדמין בלבד.');
    const digits = data.phone.replace(/\D/g, '');
    const local = /^9725\d{8}$/.test(digits) ? `0${digits.slice(3)}` : digits;
    if (!/^05\d{8}$/.test(local)) throw new Error('יש להזין נייד ישראלי תקין.');
    const intl = `972${local.slice(1)}`;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Accounts created silently by a super admin carry the number in the phone field or in a placeholder email (972…@…).
    const { data: profiles, error: profileError } = await supabaseAdmin.from('profiles').select('id').or(`phone.eq.${local},phone.eq.${intl},phone.eq.+${intl},email.ilike.${intl}@*`).limit(2);
    if (profileError) throw new Error('חיפוש החשבון נכשל.');
    if (!profiles?.length) throw new Error('לא נמצא חשבון עם המספר הזה. יש ליצור אותו קודם.');
    if (profiles.length > 1) throw new Error('נמצא יותר מחשבון אחד עם המספר הזה.');
    const owner = profiles[0].id;
    if (owner === context.userId) throw new Error('יש לבחור חשבון צילום נפרד, לא את החשבון שלך.');
    const seed = buildRecordingSeed(owner, data.origin.replace(/\/$/, ''));
    // Photos: each recording property takes all the photos of one imported Yad2 listing of the same deal type.
    const { data: pool } = await supabaseAdmin.from('listings').select('deal_type, media_photos').eq('source', 'yad2').neq('workspace_owner_id', owner).not('media_photos', 'is', null).order('created_at', { ascending: false }).limit(300);
    const photoSets = (deal: string) => (pool ?? []).filter(r => r.deal_type === deal && Array.isArray(r.media_photos) && (r.media_photos as unknown[]).filter(u => typeof u === 'string').length >= 4)
      .map(r => (r.media_photos as string[]).filter(u => typeof u === 'string').slice(0, 8)).sort(() => Math.random() - 0.5);
    const sets = { sale: photoSets('sale'), rent: photoSets('rent') } as Record<string, string[][]>;
    for (const listing of seed.listings) {
      const set = sets[listing.deal_type]?.shift();
      if (set) Object.assign(listing, { media_photos: set, image_url: set[0] });
    }
    await supabaseAdmin.from('profiles').update(seed.profile as never).eq('id', owner);
    // Each step runs only if it is missing, so a repeated click finishes a partly filled account without duplicates.
    const { data: existing } = await supabaseAdmin.from('listings').select('id, slug').eq('workspace_owner_id', owner).like('slug', 'demo-rec-%');
    if (existing?.length) {
      const idBySlug = new Map(existing.map(row => [row.slug as string, row.id as string]));
      for (const listing of seed.listings) {
        const id = idBySlug.get(listing.slug);
        if (!id) continue;
        await supabaseAdmin.from('listings').update({ media_photos: listing.media_photos, image_url: listing.image_url } as never).eq('id', id);
        for (const lead of seed.leads) if (lead.linked_listing_id === listing.id) lead.linked_listing_id = id;
        for (const link of seed.leadListings) if (link.listing_id === listing.id) link.listing_id = id;
        for (const pair of seed.owners) if (pair[0] === listing.id) pair[0] = id;
        listing.id = id;
      }
    } else {
      const listings = await supabaseAdmin.from('listings').insert(seed.listings as never);
      if (listings.error) throw new Error(`הוספת הנכסים נכשלה: ${listings.error.message}`);
    }
    const { count } = await supabaseAdmin.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).eq('is_demo', true);
    if (count) return { listings: seed.listings.length, leads: 0, photosOnly: true };
    const leads = await supabaseAdmin.from('leads').insert(seed.leads as never);
    if (leads.error) throw new Error(`הוספת הלקוחות נכשלה: ${leads.error.message}`);
    for (const [id, leadId] of seed.owners) await supabaseAdmin.from('listings').update({ extracted_from_lead_id: leadId } as never).eq('id', id);
    const links = await supabaseAdmin.from('lead_listings').insert(seed.leadListings as never);
    if (links.error) throw new Error(`קישור הלקוחות לנכסים נכשל: ${links.error.message}`);
    await supabaseAdmin.from('audit_logs').insert({ actor_id: context.userId, action: 'super_admin.recording_workspace_seed', target_table: 'profiles', target_id: owner, details: { listings: seed.listings.length, leads: seed.leads.length } } as never);
    return { listings: seed.listings.length, leads: seed.leads.length, photosOnly: false };
  });
