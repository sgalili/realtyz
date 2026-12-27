import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { personalWaAvatar } from './personalWaAvatar';
import { personalWaLookupAllowed } from './personalWaProfileScope';

const ws = z.object({ workspace: z.string().uuid() });
const phone = z.string().regex(/^05\d{8}$/);
const accountId = z.string().uuid().optional();

export const getPersonalWaSetup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { readAdditionalPersonalWaSetup } = await import('./personalWhatsAppAdditional.server');
    return readAdditionalPersonalWaSetup(supabaseAdmin, context.userId, data.accountId);
  }
  const { readPersonalWaSetup } = await import('./personalWhatsAppSetup.server');
  return readPersonalWaSetup(supabaseAdmin, context.userId, data.workspace);
});

export const beginPersonalWaLink = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone, accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { startPersonalWaLink } = await import('./personalWhatsAppSetup.server');
  const { startAdditionalPersonalWaLink } = await import('./personalWhatsAppAdditional.server');
  try { return await (data.accountId ? startAdditionalPersonalWaLink(supabaseAdmin, context.userId, data.accountId, data.phone) : startPersonalWaLink(supabaseAdmin, context.userId, data.workspace, data.phone)); }
  catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (reason === 'יש לאמת את המספר בקוד שנשלח אליך') return { kind: 'verify' as const, value: '' };
    if (reason === 'trial_already_used') return { kind: 'payment_required' as const, value: '' };
    if (reason === 'provisioning_unavailable' || reason === 'provisioning_failed' || reason.startsWith('green_http_')) {
      console.error('[personal-wa] link start failed', reason);
      return { kind: 'unavailable' as const, value: '' };
    }
    throw error;
  }
});

export const pollPersonalWaLink = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone, accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { pollAdditionalPersonalWaLink } = await import('./personalWhatsAppAdditional.server');
    return pollAdditionalPersonalWaLink(supabaseAdmin, context.userId, data.accountId, data.phone);
  }
  const { pollPersonalWaPairing } = await import('./personalWhatsAppSetup.server');
  return pollPersonalWaPairing(supabaseAdmin, context.userId, data.workspace, data.phone);
});

export const recordPersonalWaOtpSent = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone: phone.nullable(), channel: z.enum(['sms', 'whatsapp']).optional(), accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { saveAdditionalPersonalWaProgress, clearAdditionalPersonalWaProgress } = await import('./personalWhatsAppAdditional.server');
    if (!data.phone) await clearAdditionalPersonalWaProgress(supabaseAdmin, context.userId, data.accountId);
    else await saveAdditionalPersonalWaProgress(supabaseAdmin, context.userId, data.accountId, { phone: `972${data.phone.slice(1)}`, otp_sent_at: new Date().toISOString(), otp_channel: data.channel ?? 'whatsapp', pairing_code: null, code_issued_at: null, phase_started_at: null });
    return { ok: true };
  }
  const { savePersonalWaProgress, clearPersonalWaProgress } = await import('./personalWhatsAppSetup.server');
  if (!data.phone) { await clearPersonalWaProgress(supabaseAdmin, context.userId, data.workspace); return { ok: true }; }
  await savePersonalWaProgress(supabaseAdmin, context.userId, data.workspace, { phone: `972${data.phone.slice(1)}`, otp_sent_at: new Date().toISOString(), otp_channel: data.channel ?? 'whatsapp', pairing_code: null, code_issued_at: null, phase_started_at: null });
  return { ok: true };
});

export const resetPersonalWaLinkFn = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { resetAdditionalPersonalWaLink } = await import('./personalWhatsAppAdditional.server');
    return resetAdditionalPersonalWaLink(supabaseAdmin, context.userId, data.accountId);
  }
  const { resetPersonalWaLink } = await import('./personalWhatsAppSetup.server');
  return resetPersonalWaLink(supabaseAdmin, context.userId, data.workspace);
});

export const restartPersonalWaPairingFn = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ workspace: z.string().uuid(), phone: z.string().regex(/^05\d{8}$/), accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { restartAdditionalPersonalWaPairing } = await import('./personalWhatsAppAdditional.server');
    return restartAdditionalPersonalWaPairing(supabaseAdmin, context.userId, data.accountId, data.phone);
  }
  const { restartPersonalWaPairing } = await import('./personalWhatsAppSetup.server');
  return restartPersonalWaPairing(supabaseAdmin, context.userId, data.workspace, data.phone);
});

export const diagnosePersonalWaFn = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.parse(input)).handler(async ({ data, context }) => {
  const { data: isAdmin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
  if (error || !isAdmin) throw new Error('אין הרשאה');
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { diagnosePersonalWa } = await import('./personalWhatsAppSetup.server');
  return diagnosePersonalWa(supabaseAdmin, data.workspace);
});

export const disconnectPersonalWa = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizeOwnPersonalWa } = await import('./personalWhatsAppCampaign.server');
  authorizeOwnPersonalWa(context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.accountId) {
    const { disconnectAdditionalPersonalWa } = await import('./personalWhatsAppAdditional.server');
    return disconnectAdditionalPersonalWa(supabaseAdmin, context.userId, data.accountId);
  }
  const { disconnectPersonalWa: disconnect } = await import('./personalWhatsAppSetup.server');
  return disconnect(supabaseAdmin, context.userId, data.workspace);
});

export const getPersonalWaProfile = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ phone: phone.optional(), accountId }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const { data: profile, error } = await context.supabase.from('profiles').select('full_name,avatar_url,phone').eq('id', context.userId).maybeSingle();
  if (error) throw new Error('לא ניתן לטעון את פרטי הפרופיל');
  const fullName = String(profile?.full_name ?? '').trim();
  {
    // The connected account reports its own photo and number, so no saved phone is needed.
    try {
      const { loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
      const { personalGreenRequest } = await import('./personalWhatsAppProvider.server');
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
      const settings = await personalGreenRequest(connection, 'getWaSettings') as Record<string, unknown> | null;
      const url = personalWaAvatar(settings?.['avatar']);
      if (url) return { fullName, phone: connection.phone, avatarUrl: url, photoStatus: 'available' as const };
      const avatar = await personalGreenRequest(connection, 'getAvatar', { chatId: `${connection.phone}@c.us` }) as Record<string, unknown> | null;
      const fallback = personalWaAvatar(avatar?.['urlAvatar']);
      if (fallback) return { fullName, phone: connection.phone, avatarUrl: fallback, photoStatus: 'available' as const };
    } catch { /* fall back to the saved profile photo */ }
  }
  if (!data.phone || data.accountId) return { fullName, phone: data.phone ? `972${data.phone.slice(1)}` : null, avatarUrl: profile?.avatar_url ?? null, photoStatus: profile?.avatar_url ? 'available' as const : 'unavailable' as const };

  const normalized = `972${data.phone.slice(1)}`;
  const savedPhoto = { fullName, phone: normalized, avatarUrl: profile?.avatar_url ?? null, photoStatus: profile?.avatar_url ? 'available' as const : 'unavailable' as const };
  {
    // Only the caller's own saved numbers or a client of the caller's workspace may be looked up.
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const [settings, trial, progress, proof, lead] = await Promise.all([
      supabaseAdmin.from('workspace_whatsapp_settings').select('qr_phone').eq('workspace_owner_id', context.userId).maybeSingle(),
      supabaseAdmin.from('personal_whatsapp_trials').select('phone').eq('user_id', context.userId).maybeSingle(),
      supabaseAdmin.from('personal_wa_link_progress').select('phone').eq('user_id', context.userId).eq('workspace_owner_id', context.userId).maybeSingle(),
      supabaseAdmin.from('personal_wa_phone_verifications').select('phone').eq('user_id', context.userId).maybeSingle(),
      context.supabase.from('leads').select('id').eq('workspace_owner_id', data.workspace).eq('phone_number', normalized).limit(1),
    ]);
    const own = [profile?.phone, settings.data?.qr_phone, trial.data?.phone, progress.data?.phone, proof.data?.phone];
    if (!personalWaLookupAllowed(data.phone, own, !lead.error && !!lead.data?.length)) return savedPhoto;
  }
  const instance = process.env['GREEN_SCANNER_INSTANCE_ID'] ?? '';
  const token = process.env['GREEN_SCANNER_API_TOKEN'] ?? '';
  // The scanner instance may live on its own Green server (for example 7107.api.greenapi.com).
  const scannerBase = (() => { try { const u = new URL(process.env['GREEN_SCANNER_API_BASE'] ?? ''); return u.protocol === 'https:' && /^(?:\d{4}\.)?api\d*\.(?:green-api|greenapi)\.com$/.test(u.hostname) ? u.origin : 'https://api.green-api.com'; } catch { return 'https://api.green-api.com'; } })();
  if (!instance || !token) return { fullName, phone: normalized, avatarUrl: profile?.avatar_url ?? null, photoStatus: 'unavailable' as const };
  const call = async (method: 'getAvatar' | 'getContactInfo') => {
    const response = await fetch(`${scannerBase}/waInstance${encodeURIComponent(instance)}/${method}/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: `${normalized}@c.us` }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    return await response.json().catch(() => null) as Record<string, unknown> | null;
  };
  try {
    const { loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
    const { personalGreenRequest } = await import('./personalWhatsAppProvider.server');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const own = await loadPersonalConnection(supabaseAdmin, data.workspace).then(connection => personalGreenRequest(connection, 'getAvatar', { chatId: `${normalized}@c.us` })).catch(() => null) as Record<string, unknown> | null;
    const ownUrl = personalWaAvatar(own?.['urlAvatar']);
    if (ownUrl) return { fullName, phone: normalized, avatarUrl: ownUrl, photoStatus: 'available' as const };
  } catch { /* fall back below */ }
  try {
    const avatar = await call('getAvatar');
    let url = avatar?.['available'] === false ? '' : String(avatar?.['urlAvatar'] ?? '').trim();
    if (!url) {
      const info = await call('getContactInfo');
      url = String(info?.['avatar'] ?? info?.['urlAvatar'] ?? '').trim();
    }
    if (url && !/^https:\/\//i.test(url)) url = '';
    return { fullName, phone: normalized, avatarUrl: url || null, photoStatus: url ? 'available' as const : 'unavailable' as const };
  } catch {
    return { fullName, phone: normalized, avatarUrl: null, photoStatus: 'unavailable' as const };
  }
});

/** Public-facing official identity only; never returns credentials or personal account data. */
export const getOfficialWaCampaignAvatar = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async () => {
  const id = process.env['META_WA_PHONE_NUMBER_ID'];
  const token = process.env['META_WA_ACCESS_TOKEN'];
  if (!id || !token || !/^\d+$/.test(id)) return { avatarUrl: null };
  try {
    const response = await fetch(`https://graph.facebook.com/v25.0/${id}/whatsapp_business_profile?fields=profile_picture_url`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    if (!response.ok) { console.error('[official-wa-avatar] profile read failed', response.status); return { avatarUrl: null }; }
    const body = await response.json() as { data?: { profile_picture_url?: string }[] };
    const url = body.data?.[0]?.profile_picture_url;
    return { avatarUrl: url && /^https:\/\//i.test(url) ? url : null };
  } catch { return { avatarUrl: null }; }
});
