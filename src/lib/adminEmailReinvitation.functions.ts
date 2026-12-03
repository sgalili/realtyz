import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const reinviteAccountByEmail = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ brokerId: z.string().uuid(), requestId: z.string().uuid(), confirmed: z.literal(true) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (error || !admin || context.userId === data.brokerId) throw new Error('פעולה לסופר אדמין בחשבון אחר בלבד.');
    const { emailReinvitationDetails, sendAdminEmailReinvitation } = await import('./adminEmailReinvitation.server');
    // Preflight the saved recipient/service before reset. Prior Auth login never disqualifies an explicit resend.
    await emailReinvitationDetails(data.brokerId);
    const { error: resetError } = await context.supabase.rpc('restart_broker_invitation', { _broker: data.brokerId, _request: data.requestId });
    if (resetError) throw new Error(resetError.message.includes('recipient_opted_out') ? 'הנמען ביקש הסרה. לא ניתן לשלוח הזמנה.' : 'לא ניתן לאפס: שליחה או שיחה קודמת עשויה לדרוש בדיקה.');
    return sendAdminEmailReinvitation(data.brokerId, data.requestId, context.userId);
  });