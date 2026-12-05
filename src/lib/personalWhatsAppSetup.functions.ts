import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

const ws = z.object({ workspace: z.string().uuid() });
const phone = z.string().regex(/^05\d{8}$/);

export const getPersonalWaSetup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { readPersonalWaSetup } = await import('./personalWhatsAppSetup.server');
  return readPersonalWaSetup(supabaseAdmin, context.userId, data.workspace);
});

export const beginPersonalWaLink = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone, method: z.enum(['code', 'qr']) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { startPersonalWaLink } = await import('./personalWhatsAppSetup.server');
  try { return await startPersonalWaLink(supabaseAdmin, context.userId, data.workspace, data.phone, data.method); }
  catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (reason === 'trial_already_used') return { kind: 'payment_required' as const, value: '' };
    if (reason === 'provisioning_unavailable' || reason === 'provisioning_failed' || reason.startsWith('green_http_')) {
      console.error('[personal-wa] link start failed', reason);
      return { kind: 'unavailable' as const, value: '' };
    }
    throw error;
  }
});

export const pollPersonalWaLink = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { checkPersonalWaLink } = await import('./personalWhatsAppSetup.server');
  return checkPersonalWaLink(supabaseAdmin, context.userId, data.workspace, data.phone);
});
