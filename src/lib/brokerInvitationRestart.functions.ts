import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const restartBrokerInvitation = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ brokerId: z.string().uuid(), requestId: z.string().uuid(), confirmed: z.literal(true) }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !admin) throw new Error('פעולה למנהל בלבד');
    const { data: result, error } = await context.supabase.rpc('restart_broker_invitation', { _broker: data.brokerId, _request: data.requestId });
    if (error) {
      if (error.message.includes('recipient_opted_out')) throw new Error('הנמען ביקש הסרה. לא ניתן להפעיל מחדש פנייה ללא הסכמה חדשה ממנו.');
      if (error.message.includes('outgoing_work_requires_review')) throw new Error('שליחה או שיחה קודמת עדיין פעילה או דורשת בדיקה. יש לבדוק את מצבה לפני איפוס.');
      if (error.message.includes('saved_personal_whatsapp_required')) throw new Error('נדרש מספר וואטסאפ אישי שמור וחד־משמעי.');
      throw new Error('לא ניתן לאפס את ההזמנה. נדרש חשבון מתווך מורשה במצב מתווכים.');
    }
    return result;
  });