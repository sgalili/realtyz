import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { deletionConfirmed, personalWaPartner } from '../../supabase/functions/_shared/personalWaTrialRuntime';
import { findReusablePhoneInstance, green, greenStateWithRetry, readyInstanceForPairing, releasePairingSession, webhookFlags } from './personalWhatsAppSetup.server';
import { personalGreenLinkedPhone } from './personalWhatsAppProvider.server';
import { personalWaShouldVerifyLive } from './personalWhatsAppLinkPolicy';

type Client = SupabaseClient<Database>;
type Progress = { phone: string; otp_sent_at?: string | null; otp_channel?: string | null; pairing_code?: string | null; code_issued_at?: string | null; phase_started_at?: string | null; updated_at: string };
const intl = (local: string) => { const d = local.replace(/\D/g, ''); return d.startsWith('972') ? `972${d.slice(3).replace(/^0/, '')}` : `972${d.replace(/^0/, '')}`; };
const CODE_TTL_MS = 150_000;
const PROGRESS_TTL_MS = 30 * 60_000;

async function accountRow(admin: Client, owner: string, accountId: string) {
  const { data, error } = await admin.from('personal_whatsapp_accounts').select('*').eq('id', accountId).eq('workspace_owner_id', owner).maybeSingle();
  if (error || !data) throw new Error('חשבון הוואטסאפ הנוסף לא נמצא');
  return data;
}

function progressValue(value: unknown): Progress | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.phone !== 'string' || typeof row.updated_at !== 'string' || Date.now() - Date.parse(row.updated_at) > PROGRESS_TTL_MS) return null;
  return value as Progress;
}

async function saveProgress(admin: Client, owner: string, accountId: string, progress: Progress | null) {
  const { error } = await admin.from('personal_whatsapp_accounts').update({ link_progress: progress, updated_at: new Date().toISOString() }).eq('id', accountId).eq('workspace_owner_id', owner);
  if (error) throw new Error('שמירת התקדמות החיבור נכשלה');
}

export async function saveAdditionalPersonalWaProgress(admin: Client, owner: string, accountId: string, patch: Partial<Progress> & { phone: string }) {
  const account = await accountRow(admin, owner, accountId);
  const current = progressValue(account.link_progress);
  await saveProgress(admin, owner, accountId, { ...current, ...patch, updated_at: new Date().toISOString() });
}

export async function clearAdditionalPersonalWaProgress(admin: Client, owner: string, accountId: string) {
  await saveProgress(admin, owner, accountId, null);
}

async function paidEntitlement(admin: Client, owner: string, accountId: string) {
  const { data, error } = await admin.from('grow_subscription_entitlements').select('order_id,expires_at,auto_renew,cancelled_at').eq('user_id', owner).eq('workspace_owner_id', owner).eq('personal_account_id', accountId).eq('plan_code', 'personal_whatsapp_monthly').order('expires_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error('בדיקת המנוי נכשלה');
  return data;
}

/** Asks the provider for the live state; an authorized instance holding the expected number is saved as connected. */
async function confirmAdditionalLinked(admin: Client, owner: string, accountId: string, instance: string, token: string, phone: string) {
  const state = await greenStateWithRetry(`waInstance${instance}/getStateInstance/${token}`);
  if (state['stateInstance'] !== 'authorized') return state;
  const settings = await green(`waInstance${instance}/getWaSettings/${token}`);
  const linked = personalGreenLinkedPhone(settings);
  if (linked !== phone) {
    await green(`waInstance${instance}/logout/${token}`).catch(() => null);
    throw new Error('המספר שחובר שונה מהמספר שהזנת. החיבור בוטל, אפשר לנסות שוב');
  }
  const now = new Date().toISOString();
  const { error } = await admin.from('personal_whatsapp_accounts').update({ qr_status: 'connected', qr_phone: linked, last_checked_at: now, link_progress: null, updated_at: now }).eq('id', accountId).eq('workspace_owner_id', owner);
  if (error) throw new Error('שמירת החיבור נכשלה');
  await admin.from('personal_whatsapp_requests').update({ status: 'linked', phone: linked, updated_at: now }).eq('personal_account_id', accountId).in('status', ['paid', 'admin_notified']);
  return state;
}

export async function readAdditionalPersonalWaSetup(admin: Client, owner: string, accountId: string) {
  const [account, entitlement, request, partner, proofRead] = await Promise.all([
    accountRow(admin, owner, accountId),
    paidEntitlement(admin, owner, accountId),
    admin.from('personal_whatsapp_requests').select('status,created_at').eq('personal_account_id', accountId).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    personalWaPartner(admin, name => process.env[name]),
    admin.from('personal_wa_phone_verifications').select('phone,verified_at').eq('user_id', owner).maybeSingle(),
  ]);
  if (request.error || proofRead.error) throw new Error('בדיקת התשלום נכשלה');
  const paid = Boolean(entitlement && Date.parse(entitlement.expires_at) > Date.now());
  const shown = progressValue(account.link_progress);
  const codeShown = Boolean(shown?.pairing_code && shown.code_issued_at && Date.now() - Date.parse(shown.code_issued_at) < CODE_TTL_MS);
  // Same rule as the main account: a row saved as not connected is checked live, except while a code is still valid.
  if (account.green_api_instance_id && account.green_api_token && account.qr_phone && personalWaShouldVerifyLive({ status: account.qr_status, hasInstance: true, hasPhone: true, entitled: paid, codeLive: codeShown })) {
    try {
      const state = await confirmAdditionalLinked(admin, owner, accountId, account.green_api_instance_id, account.green_api_token, account.qr_phone);
      if (state['stateInstance'] === 'authorized') { account.qr_status = 'connected'; account.link_progress = null; }
    } catch (error) { console.error('[personal-wa] additional setup recheck failed', error instanceof Error ? error.message : 'unknown'); }
  }
  const connected = paid && account.qr_status === 'connected' && Boolean(account.green_api_instance_id && account.qr_phone);
  const pendingPayment = request.data?.status === 'awaiting_payment' && Date.now() - Date.parse(request.data.created_at) < 3 * 3600_000;
  const savedProgress = progressValue(account.link_progress);
  return {
    stage: connected ? 'connected' as const : paid ? 'link' as const : pendingPayment ? 'payment_pending' as const : 'unpaid' as const,
    paid,
    trial: null,
    phone: account.qr_phone ?? savedProgress?.phone ?? null,
    instanceId: connected ? account.green_api_instance_id : null,
    connectionPending: !connected && account.qr_status === 'pending',
    provisioningReady: Boolean(account.green_api_instance_id || partner),
    accountId,
    secondary: true,
    paidUntil: entitlement?.expires_at ?? null,
    renewalCancelled: Boolean(account.billing_cancelled_at || entitlement?.cancelled_at || entitlement?.auto_renew === false),
    progress: savedProgress ? {
      phone: `0${savedProgress.phone.slice(3)}`,
      otpSentAt: savedProgress.otp_sent_at ?? null,
      otpChannel: savedProgress.otp_channel ?? null,
      verified: Boolean(proofRead.data && proofRead.data.phone === savedProgress.phone && Date.now() - Date.parse(proofRead.data.verified_at) <= PROGRESS_TTL_MS),
      pairingCode: savedProgress.pairing_code && savedProgress.code_issued_at && Date.now() - Date.parse(savedProgress.code_issued_at) < CODE_TTL_MS ? savedProgress.pairing_code : null,
      codeIssuedAt: savedProgress.code_issued_at ?? null,
      phaseStartedAt: savedProgress.phase_started_at ?? null,
    } : null,
  };
}

async function rejectDuplicatePhone(admin: Client, accountId: string, phone: string) {
  const [primary, secondary] = await Promise.all([
    admin.from('workspace_whatsapp_settings').select('id').eq('qr_phone', phone).not('green_api_instance_id', 'is', null).limit(1),
    admin.from('personal_whatsapp_accounts').select('id').eq('qr_phone', phone).neq('id', accountId).not('green_api_instance_id', 'is', null).limit(1),
  ]);
  if (primary.error || secondary.error) throw new Error('בדיקת כפילות המספר נכשלה');
  if (primary.data?.length || secondary.data?.length) throw new Error('המספר כבר משויך לחיבור אחר');
}

async function provision(admin: Client, owner: string, accountId: string, phone: string) {
  const account = await accountRow(admin, owner, accountId);
  if (account.green_api_instance_id && account.green_api_token) return { instance: account.green_api_instance_id, token: account.green_api_token };
  const { data: claim, error: claimError } = await admin.rpc('claim_personal_wa_additional_provision', { _owner: owner, _account: accountId });
  if (claimError || typeof claim !== 'string') throw new Error('provisioning_unavailable');
  try {
    const partner = await personalWaPartner(admin, name => process.env[name]);
    if (!partner) throw new Error('provisioning_unavailable');
    const reusable = await findReusablePhoneInstance(admin, partner, phone);
    if (reusable) {
      const { data: saved, error } = await admin.rpc('save_personal_wa_additional_provision', { _owner: owner, _account: accountId, _claim: claim, _instance: reusable.instance, _token: reusable.token });
      if (error || !saved) throw new Error('provisioning_failed');
      return reusable;
    }
    const created = await green(`partner/createInstance/${encodeURIComponent(partner)}`, { body: { name: `TORAFF ${phone}`, ...webhookFlags() } });
    const instance = String(created['idInstance'] ?? '');
    const token = String(created['apiTokenInstance'] ?? '');
    if (!/^\d{1,12}$/.test(instance) || !token) throw new Error('provisioning_failed');
    const { data: saved, error } = await admin.rpc('save_personal_wa_additional_provision', { _owner: owner, _account: accountId, _claim: claim, _instance: instance, _token: token });
    if (error || !saved) {
      await green(`partner/deleteInstanceAccount/${encodeURIComponent(partner)}`, { body: { idInstance: Number(instance) } }).catch(() => null);
      throw new Error('provisioning_failed');
    }
    return { instance, token };
  } finally {
    await admin.rpc('release_personal_wa_additional_provision', { _owner: owner, _account: accountId, _claim: claim });
  }
}

export async function startAdditionalPersonalWaLink(admin: Client, owner: string, accountId: string, localPhone: string) {
  const phone = intl(localPhone);
  const [{ data: proof }, entitlement] = await Promise.all([
    admin.from('personal_wa_phone_verifications').select('phone,verified_at').eq('user_id', owner).maybeSingle(),
    paidEntitlement(admin, owner, accountId),
  ]);
  if (!entitlement || Date.parse(entitlement.expires_at) <= Date.now()) throw new Error('trial_already_used');
  if (!proof || proof.phone !== phone || Date.now() - Date.parse(proof.verified_at) > PROGRESS_TTL_MS) throw new Error('יש לאמת את המספר בקוד שנשלח אליך');
  await rejectDuplicatePhone(admin, accountId, phone);
  await provision(admin, owner, accountId, phone);
  const now = new Date().toISOString();
  const { error } = await admin.from('personal_whatsapp_accounts').update({ qr_status: 'pending', qr_phone: phone, last_checked_at: now, link_progress: { phone, pairing_code: null, code_issued_at: null, phase_started_at: now, updated_at: now }, updated_at: now }).eq('id', accountId).eq('workspace_owner_id', owner);
  if (error) throw new Error('שמירת בקשת החיבור נכשלה');
  return { kind: 'provisioning' as const, value: '' };
}

async function requestAdditionalCode(admin: Client, owner: string, accountId: string, phone: string) {
  const account = await accountRow(admin, owner, accountId);
  if (!account.green_api_instance_id || !account.green_api_token) throw new Error('provisioning_unavailable');
  const instance = account.green_api_instance_id;
  const token = account.green_api_token;
  // Settings only when changed, then a settled notAuthorized session, so WhatsApp accepts the code shown.
  const state = { stateInstance: await readyInstanceForPairing(instance, token) };
  if (state['stateInstance'] === 'authorized') return { kind: 'linked' as const, value: '' };
  if (state['stateInstance'] === 'blocked' || state['stateInstance'] === 'suspended') throw new Error('המופע אינו זמין לחיבור כרגע');
  if (state['stateInstance'] !== 'notAuthorized') throw new Error('לא התקבל קוד חיבור עדיין, החיבור עדיין עולה');
  const result = await green(`waInstance${instance}/getAuthorizationCode/${token}`, { body: { phoneNumber: Number(phone) } });
  if (result['status'] !== true || typeof result['code'] !== 'string' || !result['code'].trim()) throw new Error('לא התקבל קוד חיבור. אפשר לבקש קוד חדש');
  const now = new Date().toISOString();
  await saveProgress(admin, owner, accountId, { phone, pairing_code: result['code'], code_issued_at: now, phase_started_at: now, updated_at: now });
  return { kind: 'code' as const, value: result['code'] };
}

export async function pollAdditionalPersonalWaLink(admin: Client, owner: string, accountId: string, localPhone: string) {
  const phone = intl(localPhone);
  const account = await accountRow(admin, owner, accountId);
  if (!account.green_api_instance_id || !account.green_api_token) {
    await provision(admin, owner, accountId, phone);
    return { connected: false as const, kind: 'provisioning' as const, value: '' };
  }
  const instance = account.green_api_instance_id;
  const token = account.green_api_token;
  const state = await confirmAdditionalLinked(admin, owner, accountId, instance, token, phone);
  if (state['stateInstance'] === 'authorized') return { connected: true as const };
  if (state['stateInstance'] === 'blocked' || state['stateInstance'] === 'suspended' || state['stateInstance'] === 'yellowCard') throw new Error('המופע אינו זמין לחיבור כרגע');
  const saved = progressValue(account.link_progress);
  if (saved?.pairing_code && saved.code_issued_at && Date.now() - Date.parse(saved.code_issued_at) < CODE_TTL_MS) return { connected: false as const, kind: 'code' as const, value: saved.pairing_code, state: String(state['stateInstance'] ?? '') };
  if (saved?.pairing_code) return { connected: false as const, kind: 'code' as const, value: '', state: String(state['stateInstance'] ?? '') };
  let next: Awaited<ReturnType<typeof requestAdditionalCode>>;
  try { next = await requestAdditionalCode(admin, owner, accountId, phone); }
  catch (error) {
    // The instance is still settling: keep waiting quietly instead of failing the step.
    if (error instanceof Error && error.message.startsWith('לא התקבל קוד חיבור עדיין')) return { connected: false as const, kind: 'provisioning' as const, value: 'awaiting_code' };
    throw error;
  }
  return next.kind === 'code' ? { connected: false as const, kind: 'code' as const, value: next.value } : { connected: false as const, kind: 'provisioning' as const, value: '' };
}

export async function restartAdditionalPersonalWaPairing(admin: Client, owner: string, accountId: string, localPhone: string) {
  const account = await accountRow(admin, owner, accountId);
  if (account.qr_status === 'connected') return { restarted: false };
  if (account.green_api_instance_id && account.green_api_token) await releasePairingSession(account.green_api_instance_id, account.green_api_token).catch(() => 'released');
  const now = new Date().toISOString();
  await saveProgress(admin, owner, accountId, { phone: intl(localPhone), pairing_code: null, code_issued_at: null, phase_started_at: now, updated_at: now });
  await admin.from('personal_whatsapp_accounts').update({ qr_status: 'pending', last_checked_at: now, updated_at: now }).eq('id', accountId).eq('workspace_owner_id', owner).neq('qr_status', 'connected');
  return { restarted: true };
}

export async function resetAdditionalPersonalWaLink(admin: Client, owner: string, accountId: string) {
  const account = await accountRow(admin, owner, accountId);
  if (account.qr_status === 'connected') return { reset: false };
  if (account.green_api_instance_id && account.green_api_token) await releasePairingSession(account.green_api_instance_id, account.green_api_token).catch(() => 'released');
  await admin.from('personal_whatsapp_accounts').update({ qr_status: 'disconnected', qr_phone: null, link_progress: null, last_checked_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', accountId).eq('workspace_owner_id', owner);
  await admin.from('personal_wa_phone_verifications').delete().eq('user_id', owner);
  return { reset: true };
}

export async function disconnectAdditionalPersonalWa(admin: Client, owner: string, accountId: string) {
  const [account, entitlement] = await Promise.all([accountRow(admin, owner, accountId), paidEntitlement(admin, owner, accountId)]);
  if (entitlement && Date.parse(entitlement.expires_at) > Date.now() && entitlement.auto_renew && !entitlement.cancelled_at && !account.billing_cancelled_at) throw new Error('יש לבטל קודם את החיוב המתחדש של החשבון הנוסף');
  if (!account.green_api_instance_id || !account.green_api_token) {
    await admin.from('personal_whatsapp_accounts').update({ qr_status: 'disconnected', qr_phone: null, link_progress: null, billing_cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', accountId).eq('workspace_owner_id', owner);
    return { disconnected: true };
  }
  const instance = account.green_api_instance_id;
  const partner = await personalWaPartner(admin, name => process.env[name]);
  if (!partner) throw new Error('provisioning_unavailable');
  await green(`waInstance${instance}/logout/${account.green_api_token}`).catch(() => null);
  let deleted = false;
  try {
    const response = await green(`partner/deleteInstanceAccount/${encodeURIComponent(partner)}`, { body: { idInstance: Number(instance) } });
    deleted = deletionConfirmed(response);
  } catch (error) { deleted = error instanceof Error && error.message === 'green_http_404'; }
  if (!deleted) throw new Error('מחיקת החיבור לא אושרה. החיבור לא הוסר');
  const { data: finalized, error } = await admin.rpc('finalize_personal_wa_additional_disconnect', { _owner: owner, _account: accountId, _instance: instance });
  if (error || !finalized) throw new Error('המופע נמחק אצל הספק, אך ניקוי החיבור במערכת נכשל');
  await admin.from('personal_whatsapp_requests').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('personal_account_id', accountId).neq('status', 'linked');
  return { disconnected: true };
}
