import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { manualPendingOfficeSchema } from './manualPendingOfficeSchema';
import { manualOfficeError } from './manualOfficeError';

export const addManualPendingOffice = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => manualPendingOfficeSchema.parse(input))
  .handler(async ({ data: input, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !allowed) throw new Error('הפעולה זמינה לסופר אדמין בלבד');
    let data = input;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: existing, error: readError } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('manual_request_id', data.requestId).maybeSingle();
    if (readError) throw new Error('לא ניתן לבדוק את הרשומה כרגע');
    if (existing) return { userId: existing.user_id, licenseSkipped: false };
    const name = data.name || data.office;
    let licenseSkipped = false;
    if (data.license) {
      const results = await Promise.all([
        supabaseAdmin.from('profiles').select('id').eq('broker_license_number', data.license).limit(1),
        supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('imported_license_number', data.license).limit(1),
      ]);
      if (results.some(result => result.error)) throw new Error('בדיקת הרישיון נכשלה');
      // A license already held by another live account never blocks the card; it is saved without one.
      if (results.some(result => result.data?.length)) { data = { ...data, license: '' }; licenseSkipped = true; }
    }
    // Unverified identity: saved outreach contacts never grant roles or send messages.
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({ email: `manual-office-${data.requestId}@broker.invalid`, email_confirm: false, user_metadata: { full_name: name } });
    if (createError || !created.user) throw new Error(createError ? manualOfficeError({ message: createError.message, code: createError.code ?? 'auth_error' }, 'יצירת החשבון') : 'יצירת החשבון לא החזירה מזהה');
    const userId = created.user.id;
    const { error: saveError } = await supabaseAdmin.rpc('finalize_manual_pending_office_contacts', { _actor: context.userId, _user: userId, _request: data.requestId, _name: name, _office: data.office, _city: data.city, _license: data.license, _phone: data.phone, _whatsapp: data.whatsapp, _email: data.email, _gender: data.gender });
    if (saveError) {
      console.error('manual_pending_office_save_failed', manualOfficeError(saveError));
      // A simultaneous identical request may already have completed.
      const { data: completed } = await supabaseAdmin.from('admin_broker_onboarding').select('user_id').eq('manual_request_id', data.requestId).maybeSingle();
      if (completed?.user_id === userId) return { userId, licenseSkipped };
      const { error: cleanupError } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (cleanupError) throw new Error(`${manualOfficeError(saveError)}; ניקוי החשבון הזמני נכשל`);
      if (completed) return { userId: completed.user_id, licenseSkipped };
      throw new Error(manualOfficeError(saveError));
    }
    return { userId, licenseSkipped };
  });