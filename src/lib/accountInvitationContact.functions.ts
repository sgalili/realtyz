import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { normalizePhoneForStorage } from './formatPhone';

/** Explicitly saved invitation contact only; never changes Auth or profile login phone. */
export const saveAccountInvitationWhatsApp = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ brokerId: z.string().uuid(), phone: z.string().max(25), confirmed: z.literal(true) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (error || !admin || context.userId === data.brokerId) throw new Error('פעולה לסופר אדמין בחשבון אחר בלבד.');
    const phone = data.phone.trim() ? normalizePhoneForStorage(data.phone) : null;
    if (phone && !/^9725\d{8}$/.test(phone)) throw new Error('יש להזין נייד ישראלי תקין.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [{ data: profile, error: profileError }, { data: demo, error: demoError }, { data: shared, error: sharedError }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id').eq('id', data.brokerId).single(),
      supabaseAdmin.from('demo_view_accounts').select('user_id').eq('user_id', data.brokerId).maybeSingle(),
      phone ? supabaseAdmin.from('broker_whatsapp_shared_numbers').select('whatsapp_phone').eq('whatsapp_phone', phone).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    if (profileError || demoError || sharedError || !profile || demo) throw new Error('לא ניתן לשמור מספר הזמנה לחשבון הזה.');
    if (shared) throw new Error('זהו מספר משותף, לא מספר הוואטסאפ האישי של הנמען.');
    const result = phone
      ? await supabaseAdmin.from('broker_whatsapp_contacts').upsert({ broker_id: data.brokerId, workspace_owner_id: data.brokerId, whatsapp_phone: phone, whatsapp_link: `https://wa.me/${phone}`, source_url: 'manual', discovered_at: new Date().toISOString() })
      : await supabaseAdmin.from('broker_whatsapp_contacts').delete().eq('broker_id', data.brokerId).eq('workspace_owner_id', data.brokerId);
    if (result.error) throw new Error('שמירת מספר הוואטסאפ נכשלה.');
    await supabaseAdmin.from('audit_logs').insert({ actor_id: context.userId, action: phone ? 'super_admin.broker_whatsapp_manual_set' : 'super_admin.broker_whatsapp_manual_clear', target_table: 'broker_whatsapp_contacts', target_id: data.brokerId, details: { manual: true } });
    return { phone };
  });