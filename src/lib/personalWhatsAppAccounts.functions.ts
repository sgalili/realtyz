import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const getPersonalWaAccounts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { listPersonalWaAccounts } = await import('./personalWhatsAppAccounts.server');
  return listPersonalWaAccounts(supabaseAdmin, context.userId);
});

export const preparePersonalWaAdditionalAccount = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('prepare_personal_wa_additional_account', { _owner: context.userId });
  if (error || !data) {
    if (error?.message.includes('active_primary_required')) throw new Error('יש לחבר ולאמת קודם את חשבון הוואטסאפ האישי הראשי');
    throw new Error('לא ניתן לפתוח חשבון נוסף כרגע');
  }
  return { accountId: data };
});
