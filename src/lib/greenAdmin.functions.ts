import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

async function assertSuperAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
  if (error || !data) throw new Error('גישה לסופר אדמין בלבד');
}

/** Platform Green API account status. Never returns the token itself. */
export const getGreenAdminStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertSuperAdmin(context);
  const { readGreenAdmin, greenState } = await import('./greenAdmin.server');
  const cfg = await readGreenAdmin();
  const state = cfg.instanceId && cfg.hasToken ? await greenState(cfg) : null;
  return { instanceId: cfg.instanceId, hasToken: cfg.hasToken, apiUrl: cfg.apiUrl, mediaUrl: cfg.mediaUrl, state };
});

export const saveGreenAdminConfig = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ instanceId: z.string().regex(/^\d{6,20}$/), token: z.string().max(200).optional(), apiUrl: z.string().max(200) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { saveGreenAdmin } = await import('./greenAdmin.server');
    return saveGreenAdmin(data);
  });

export const testGreenAvatar = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone: z.string().min(6).max(30) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { testAvatar } = await import('./greenAdmin.server');
    return testAvatar(data.phone);
  });

export const checkGreenPartnerStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertSuperAdmin(context);
  const { checkGreenPartner } = await import('./greenAdmin.server');
  return checkGreenPartner();
});
