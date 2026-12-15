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
    const { count } = await supabaseAdmin.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', owner).eq('is_demo', true);
    if (count) throw new Error('החשבון כבר מכיל את נתוני ההדגמה.');
    const seed = buildRecordingSeed(owner, data.origin.replace(/\/$/, ''));
    await supabaseAdmin.from('profiles').update(seed.profile as never).eq('id', owner);
    const listings = await supabaseAdmin.from('listings').insert(seed.listings as never);
    if (listings.error) throw new Error(`הוספת הנכסים נכשלה: ${listings.error.message}`);
    const leads = await supabaseAdmin.from('leads').insert(seed.leads as never);
    if (leads.error) throw new Error(`הוספת הלקוחות נכשלה: ${leads.error.message}`);
    for (const [id, leadId] of seed.owners) await supabaseAdmin.from('listings').update({ extracted_from_lead_id: leadId } as never).eq('id', id);
    const links = await supabaseAdmin.from('lead_listings').insert(seed.leadListings as never);
    if (links.error) throw new Error(`קישור הלקוחות לנכסים נכשל: ${links.error.message}`);
    await supabaseAdmin.from('audit_logs').insert({ actor_id: context.userId, action: 'super_admin.recording_workspace_seed', target_table: 'profiles', target_id: owner, details: { listings: seed.listings.length, leads: seed.leads.length } } as never);
    return { listings: seed.listings.length, leads: seed.leads.length };
  });
