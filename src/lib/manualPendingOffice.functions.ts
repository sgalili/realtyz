import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const addManualPendingOffice = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ requestId: z.string().uuid(), office: z.string().trim().min(2).max(120), name: z.string().trim().max(120), city: z.string().trim().max(100), license: z.string().trim().regex(/^$|^[1-9]\d{3,9}$/) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !allowed) throw new Error('הפעולה זמינה לסופר אדמין בלבד');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: existing, error: readError } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('manual_request_id', data.requestId).maybeSingle();
    if (readError) throw new Error('לא ניתן לבדוק את הרשומה כרגע');
    if (existing) return { userId: existing.user_id };
    const name = data.name || data.office;
    const { data: duplicate, error: duplicateError } = await supabaseAdmin.from('profiles').select('id').eq('full_name', name).limit(1);
    if (duplicateError) throw new Error('בדיקת הכפילויות נכשלה');
    if (duplicate?.length) throw new Error('כבר קיים חשבון בשם זה; יש לערוך את הרשומה הקיימת');
    // Contactless, unverified identity: no email/SMS sends and no broker-role grant.
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({ email: `manual-office-${data.requestId}@broker.invalid`, email_confirm: false, user_metadata: { full_name: name } });
    if (createError || !created.user) throw new Error('הוספת המשרד נכשלה; אפשר לנסות שוב');
    const userId = created.user.id;
    const { error: saveError } = await supabaseAdmin.rpc('finalize_manual_pending_office', { _actor: context.userId, _user: userId, _request: data.requestId, _name: name, _office: data.office, _city: data.city, _license: data.license });
    if (saveError) {
      console.error('manual_pending_office_save_failed', saveError.code, saveError.message);
      // A simultaneous identical request may already have completed.
      const { data: completed } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('manual_request_id', data.requestId).maybeSingle();
      if (completed?.user_id === userId) return { userId };
      await supabaseAdmin.auth.admin.deleteUser(userId);
      if (completed) return { userId: completed.user_id };
      throw new Error('שמירת המשרד נכשלה; לא נוספה רשומה חלקית');
    }
    return { userId };
  });