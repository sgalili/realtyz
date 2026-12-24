import { personalWaAccess, personalWaPartner, notifyPersonalWaTrial, deletionConfirmed } from '../../supabase/functions/_shared/personalWaTrialRuntime';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { personalGreenLinkedPhone } from './personalWhatsAppProvider.server';
import { isPersonalWaTemporaryStateError, personalWaProvisioningExpired, personalWaShouldVerifyLive, type PersonalWaLinkResult } from './personalWhatsAppLinkPolicy';

type Client = SupabaseClient<Database>;
export type PersonalWaStage = 'trial_offer' | 'unpaid' | 'payment_pending' | 'link' | 'connected';
const GREEN = 'https://api.green-api.com';
// Accepts 05X local, 5X without the zero, or an already international 972 number; always returns 9725XXXXXXXX.
const intl = (local: string) => { const d = local.replace(/\D/g, ''); return d.startsWith('972') ? `972${d.slice(3).replace(/^0/, '')}` : `972${d.replace(/^0/, '')}`; };

/** Instance calls go to the instance's own host (first four digits of its id); partner calls use the shared host. */
export function greenHostFor(path: string) {
  const id = /^waInstance(\d{4,})\//.exec(path)?.[1];
  return id ? `https://${id.slice(0, 4)}.api.greenapi.com` : GREEN;
}

export async function green(path: string, init?: { method?: string; body?: unknown; timeoutMs?: number }) {
  const send = (host: string) => fetch(`${host}/${path}`, {
    method: init?.method ?? (init?.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json' },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(init?.timeoutMs ?? 12000),
    redirect: 'manual',
  });
  const host = greenHostFor(path);
  let response: Response;
  try { response = await send(host); }
  catch (error) {
    // Unknown instance host (DNS or connection failure): fall back to the shared host once.
    if (host === GREEN || (error as Error)?.name === 'TimeoutError') throw error;
    console.warn('personal-wa instance host unreachable, using shared host', { action: path.split('/')[1] });
    response = await send(GREEN);
  }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  const providerCode = typeof data?.['code'] === 'number' ? data['code'] : 0;
  if (!response.ok || providerCode >= 400) {
    const error = new Error(`green_http_${providerCode >= 400 ? providerCode : response.status}`) as Error & { detail?: string };
    const detail = data?.['message'] ?? data?.['description'] ?? data?.['error'];
    if (typeof detail === 'string') error.detail = detail.slice(0, 160);
    // Log the exact status and provider message (path without the token) for diagnosis.
    console.warn('personal-wa provider error', { action: path.split('/')[1], instance: /waInstance(\d+)/.exec(path)?.[1], status: response.status, providerCode, message: typeof detail === 'string' ? detail.slice(0, 300) : JSON.stringify(data).slice(0, 300) });
    throw error;
  }
  return data;
}

/** Short Hebrew text with the real provider reason, for errors shown to the user. Never includes tokens. */
export function greenErrorText(error: unknown, action: string) {
  if (!(error instanceof Error)) return `${action} נכשל`;
  if (error.name === 'TimeoutError' || /timeout|aborted/i.test(error.message)) return `${action}: השרת חווה כרגע השהיה זמנית בתגובה. ההתקדמות נשמרה, אפשר לבדוק שוב בעוד רגע`;
  const code = /^green_http_(\d+)$/.exec(error.message)?.[1];
  if (!code) return /[\u0590-\u05FF]/.test(error.message) ? error.message : `${action} נכשל`;
  const known: Record<string, string> = { '400': 'הבקשה נדחתה', '401': 'המופע לא מורשה', '403': 'אין הרשאה למופע', '404': 'המופע לא נמצא', '429': 'יותר מדי בקשות, נסו שוב בעוד דקה', '466': 'חריגה ממכסת המופע', '500': 'תקלה זמנית בשרת', '502': 'השרת חווה השהיה זמנית', '503': 'השרת חווה השהיה זמנית' };
  const detail = (error as Error & { detail?: string }).detail;
  return `${action} נכשל: ${known[code] ?? 'שגיאת תקשורת זמנית'} (קוד ${code})${detail ? `. ${detail}` : ''}`;
}

/** Frees a stuck pairing session on the same instance (logout, then reboot); never creates a new instance. */
export async function releasePairingSession(instance: string, token: string): Promise<'released' | 'missing'> {
  let missing = false;
  await green(`waInstance${instance}/logout/${token}`).catch(error => { if (instanceMissing(error)) missing = true; });
  if (missing) return 'missing';
  await green(`waInstance${instance}/reboot/${token}`).catch(error => { if (instanceMissing(error)) missing = true; });
  if (missing) return 'missing';
  // The reboot starts a moment later; until it is seen the old notAuthorized answer is stale and a code issued now is rejected.
  await waitForRebootStart(instance, token);
  return 'released';
}

async function waitForRebootStart(instance: string, token: string, maxMs = 12000) {
  const until = Date.now() + maxMs;
  while (Date.now() < until) {
    await new Promise(r => setTimeout(r, 3000));
    const state = await green(`waInstance${instance}/getStateInstance/${token}`, { timeoutMs: 8000 }).catch(() => null);
    if (state && state['stateInstance'] !== 'notAuthorized') return;
  }
}

/** True when the instance's saved webhook settings differ from the wanted ones (only then a setSettings call, which restarts it, is needed). */
export function personalWaSettingsDiffer(current: Record<string, unknown> | null | undefined, wanted: Record<string, unknown>) {
  if (!current) return true;
  // Keys the provider does not echo back (such as a hidden token) cannot be compared and never force a restart.
  return Object.entries(wanted).some(([key, value]) => key in current && String(current[key] ?? '') !== String(value ?? ''));
}

/**
 * Readies an instance for a linking code: applies webhook settings only when they changed, because a change restarts the
 * instance and voids any code issued before the restart; then waits for two notAuthorized answers in a row so the code is
 * issued to a settled session that WhatsApp accepts.
 */
export async function readyInstanceForPairing(instance: string, token: string, maxMs = 30000): Promise<string> {
  const { instance: ignored, ...wanted } = webhookSettings(instance, await webhookToken(instance));
  const current = await green(`waInstance${instance}/getSettings/${token}`, { timeoutMs: 8000 }).catch(() => null);
  if (personalWaSettingsDiffer(current, wanted)) {
    await green(`waInstance${instance}/setSettings/${token}`, { body: wanted }).catch(() => null);
    console.info('[personal-wa] webhook settings updated before code', { instance });
    await waitForRebootStart(instance, token, 9000);
  }
  const until = Date.now() + maxMs;
  let settled = 0;
  let state = 'unknown';
  while (Date.now() < until) {
    const read: Record<string, unknown> = await greenStateWithRetry(`waInstance${instance}/getStateInstance/${token}`).catch(() => ({ stateInstance: 'unreachable' }));
    state = String(read['stateInstance'] ?? 'unknown');
    if (state === 'authorized' || state === 'blocked' || state === 'suspended') return state;
    settled = state === 'notAuthorized' ? settled + 1 : 0;
    if (settled >= 2) return state;
    await new Promise(r => setTimeout(r, 3000));
  }
  return settled ? 'notAuthorized' : state;
}

/** State checks wait up to 18 seconds and retry once after a short pause on slowness, 502 or temporary overload. */
export async function greenStateWithRetry(path: string) {
  try { return await green(path, { timeoutMs: 18000 }); }
  catch (error) {
    if (!isPersonalWaTemporaryStateError(error)) throw error;
    await new Promise(r => setTimeout(r, 1500));
    return green(path, { timeoutMs: 18000 });
  }
}

/** Green API answered 404: the saved instance no longer exists at the provider. */
export function instanceMissing(error: unknown) {
  return error instanceof Error && error.message === 'green_http_404';
}

/**
 * Drops a saved instance id the provider no longer has, so nothing keeps calling it and the next step
 * reuses a live instance for the number or creates a fresh one. Only clears the row still holding that exact id.
 */
async function forgetMissingInstance(admin: Client, userId: string, workspace: string, instance: string) {
  await admin.from('workspace_whatsapp_settings').update({ green_api_instance_id: null, green_api_token: null, qr_status: 'disconnected', last_checked_at: new Date().toISOString() }).eq('workspace_owner_id', workspace).eq('green_api_instance_id', instance).neq('qr_status', 'connected');
  await admin.from('personal_whatsapp_trials').update({ instance_id: null }).eq('user_id', userId).eq('instance_id', instance).is('activated_at', null);
}

/** Provisions again after a missing instance: reuses a live unassigned instance for the number, else creates one. */
async function reprovisionPersonalWa(admin: Client, userId: string, workspace: string, phone: string): Promise<PersonalWaPollResult> {
  const conflict = await findPhoneInstanceConflict(admin, workspace, intl(phone));
  if (conflict) throw new Error('המספר כבר משויך למופע קיים');
  const { data: claim, error: claimError } = await admin.rpc('claim_personal_wa_provision', { _owner: userId });
  if (claimError || typeof claim !== 'string') throw new Error('provisioning_unavailable');
  try {
    const connection = await ensureInstance(admin, workspace, claim, intl(phone));
    if (!(await personalWaPaid(admin, userId, workspace))) await admin.from('personal_whatsapp_trials').update({ instance_id: connection.instance }).eq('user_id', userId).eq('status', 'active').is('activated_at', null);
  } finally {
    await admin.rpc('release_personal_wa_provision', { _owner: userId, _claim: claim });
  }
  const now = new Date().toISOString();
  await admin.from('workspace_whatsapp_settings').update({ qr_status: 'pending', qr_phone: intl(phone), connection_type: 'qr_session', last_checked_at: now }).eq('workspace_owner_id', workspace);
  await savePersonalWaProgress(admin, userId, workspace, { phone: intl(phone), pairing_code: null, code_issued_at: null, phase_started_at: now });
  return { connected: false, kind: 'provisioning', value: '' };
}

export async function webhookToken(instance: string) {
  const secret = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`greenapi-webhook:${instance}`));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

export function webhookFlags() {
  return {
    webhookUrl: `${process.env['SUPABASE_URL']}/functions/v1/greenapi-webhook`,
    incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes',
  };
}

export function webhookSettings(instance: string, token: string) {
  return { ...webhookFlags(), webhookUrlToken: token, instance };
}

const PROGRESS_TTL_MS = 30 * 60_000;
const CODE_TTL_MS = 150_000;

/** Server-held progress of the 4-step link flow, so a refresh resumes the same step. */
export async function savePersonalWaProgress(admin: Client, userId: string, workspace: string, patch: { phone: string; otp_sent_at?: string | null; otp_channel?: string | null; pairing_code?: string | null; code_issued_at?: string | null; phase_started_at?: string | null }) {
  try { await admin.from('personal_wa_link_progress').upsert({ user_id: userId, workspace_owner_id: workspace, ...patch, updated_at: new Date().toISOString() }); } catch { /* progress is a convenience; never block linking */ }
}

export async function clearPersonalWaProgress(admin: Client, userId: string, workspace: string) {
  try { await admin.from('personal_wa_link_progress').delete().eq('user_id', userId).eq('workspace_owner_id', workspace); } catch { /* best effort */ }
}

async function readPersonalWaProgress(admin: Client, userId: string, workspace: string) {
  const [{ data: row }, { data: proof }] = await Promise.all([
    admin.from('personal_wa_link_progress').select('*').eq('user_id', userId).eq('workspace_owner_id', workspace).maybeSingle(),
    admin.from('personal_wa_phone_verifications').select('phone,verified_at').eq('user_id', userId).maybeSingle(),
  ]);
  if (!row || Date.now() - Date.parse(row.updated_at) > PROGRESS_TTL_MS) return null;
  const verified = !!proof && proof.phone === row.phone && Date.now() - Date.parse(proof.verified_at) <= PROGRESS_TTL_MS;
  const codeLive = !!row.pairing_code && !!row.code_issued_at && Date.now() - Date.parse(row.code_issued_at) < CODE_TTL_MS;
  return { phone: `0${row.phone.slice(3)}`, otpSentAt: row.otp_sent_at, otpChannel: row.otp_channel, verified, pairingCode: codeLive ? row.pairing_code : null, codeIssuedAt: row.code_issued_at, phaseStartedAt: row.phase_started_at };
}

/** Paid = an active personal WhatsApp subscription for this user in this workspace. */
export async function personalWaPaid(admin: Client, userId: string, workspace: string) {
  const { data, error } = await admin.from('grow_subscription_entitlements').select('order_id').eq('user_id', userId).eq('workspace_owner_id', workspace).eq('plan_code', 'personal_whatsapp_monthly').is('personal_account_id', null).gt('expires_at', new Date().toISOString()).limit(1);
  if (error) throw new Error('בדיקת המנוי נכשלה');
  return (data?.length ?? 0) > 0;
}

export function resolvePersonalWaStage(input: { paid: boolean; pendingPayment: boolean; connected: boolean; trialAvailable?: boolean; trialActive?: boolean }): PersonalWaStage {
  if (!input.paid && !input.trialActive) return input.pendingPayment ? 'payment_pending' : input.trialAvailable ? 'trial_offer' : 'unpaid';
  return input.connected ? 'connected' : 'link';
}

type PersonalWaSetup = { progress: Awaited<ReturnType<typeof readPersonalWaProgress>>; provisioningReady: boolean; stage: PersonalWaStage; connectionPending: boolean; phone: string | null; instanceId: string | null; paid: boolean; trial: { activatedAt: string | null; expiresAt: string; active: boolean; used: number; phone: string } | null };

export async function readPersonalWaSetup(admin: Client, userId: string, workspace: string, verifyLive = true): Promise<PersonalWaSetup> {
  const [paid, settings, request, trialRead, profileRead] = await Promise.all([
    personalWaPaid(admin, userId, workspace),
    admin.from('workspace_whatsapp_settings').select('green_api_instance_id,qr_status,qr_phone,connection_type').eq('workspace_owner_id', workspace).maybeSingle(),
    admin.from('personal_whatsapp_requests').select('status,created_at,phone').eq('user_id', userId).eq('workspace_owner_id', workspace).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('personal_whatsapp_trials').select('phone,expires_at,activated_at,status,messages_used,instance_id').eq('user_id', userId).maybeSingle(),
    admin.from('profiles').select('phone').eq('id', userId).maybeSingle(),
  ]);
  if (settings.error || request.error || trialRead.error || profileRead.error) throw new Error('בדיקת החיבור נכשלה');
  const trial = trialRead.data;
  const trialActive = trial?.status === 'active' && (!trial.activated_at || Date.parse(trial.expires_at) > Date.now());
  const row = settings.data;
  // The provider is the source of truth for a row saved as not connected: when it reports the same number as linked, the
  // saved status is repaired and the screen opens connected. Skipped while a code is still valid (the code step checks itself).
  const entitled = paid || (trialActive && trial?.instance_id === row?.green_api_instance_id && trial?.phone === row?.qr_phone);
  if (verifyLive && row?.green_api_instance_id && row.qr_phone && row.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID'] && personalWaShouldVerifyLive({ status: row.qr_status, hasInstance: true, hasPhone: true, entitled: !!entitled, codeLive: false })) {
    try {
      const { data: shown } = await admin.from('personal_wa_link_progress').select('pairing_code,code_issued_at').eq('user_id', userId).eq('workspace_owner_id', workspace).maybeSingle();
      if (!codeLive(shown)) {
        const live = await checkPersonalWaLink(admin, userId, workspace, `0${row.qr_phone.slice(3)}`);
        // Read again so everything that follows a saved connection (trial activation, cleared progress) is reflected.
        if (live.connected) return readPersonalWaSetup(admin, userId, workspace, false);
      }
    } catch (error) { console.error('[personal-wa] setup recheck failed', error instanceof Error ? error.message : 'unknown'); }
  }
  const connected = !!row?.green_api_instance_id && row.qr_status === 'connected' && row.connection_type === 'qr_session' && row.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID'] && (paid || (trialActive && !!trial?.activated_at && trial?.instance_id === row.green_api_instance_id && trial.phone === row.qr_phone));
  const pendingPayment = request.data?.status === 'awaiting_payment' && Date.now() - Date.parse(request.data.created_at) < 3 * 3600_000;
  const provisioningReady = !!row?.green_api_instance_id || !!(await personalWaPartner(admin, name => process.env[name]));
  const progress = connected ? null : await readPersonalWaProgress(admin, userId, workspace);
  return { progress, provisioningReady, stage: resolvePersonalWaStage({ paid, pendingPayment, connected, trialActive, trialAvailable: !trial }), connectionPending: !connected && (row?.qr_status === 'pending' || row?.qr_status === 'code_pending' || row?.qr_status === 'qr_pending' || !!(trial && !trial.activated_at)), phone: row?.qr_phone ?? trial?.phone ?? profileRead.data?.phone ?? null, instanceId: connected ? row?.green_api_instance_id ?? null : null, paid, trial: trial ? { activatedAt: trial.activated_at, expiresAt: trial.expires_at, active: trialActive && !paid, used: trial.messages_used, phone: trial.phone } : null };
}

/** Reuses the workspace's own instance, or creates one with the required inbound webhook settings. */
async function ensureInstance(admin: Client, workspace: string, claim: string, phoneIntl: string) {
  const { data } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  const existing = data?.green_api_instance_id && data.green_api_token && data.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID'] ? { instance: data.green_api_instance_id, token: data.green_api_token } : null;
  if (existing) {
    const { count, error } = await admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', existing.instance).neq('workspace_owner_id', workspace);
    if (error || count) throw new Error('החיבור אינו ייחודי לחשבון שלך');
    return existing;
  }
  const partner = await personalWaPartner(admin, name => process.env[name]);
  if (!partner) throw new Error('provisioning_unavailable');
  // An instance Green API already holds for this number (including notAuthorized) is reused, never duplicated.
  const reusable = await findReusablePhoneInstance(admin, partner, phoneIntl);
  if (reusable) {
    const { data: saved, error } = await admin.rpc('save_personal_wa_provision', { _owner: workspace, _claim: claim, _instance: reusable.instance, _token: reusable.token });
    if (error || !saved) throw new Error('provisioning_failed');
    return reusable;
  }
  const created = await green(`partner/createInstance/${encodeURIComponent(partner)}`, { body: { name: `TORAFF ${phoneIntl}`, ...webhookFlags() } });
  const instance = String(created['idInstance'] ?? ''); const token = String(created['apiTokenInstance'] ?? '');
  if (!/^\d{1,12}$/.test(instance) || !token) throw new Error('provisioning_failed');
  const { data: saved, error } = await admin.rpc('save_personal_wa_provision', { _owner: workspace, _claim: claim, _instance: instance, _token: token });
  if (error || !saved) {
    await green(`partner/deleteInstanceAccount/${encodeURIComponent(partner)}`, { body: { idInstance: Number(instance) } }).catch(() => null);
    throw new Error('provisioning_failed');
  }
  return { instance, token };
}

/**
 * One instance per phone number: refuses when another account already holds this number in our records,
 * or when Green API already lists a live partner instance named for it that is not this workspace's own.
 * Fails closed when the provider list cannot be read before a new instance would be created.
 */
export async function findPhoneInstanceConflict(admin: Client, workspace: string, phoneIntl: string): Promise<'connected' | 'pending' | null> {
  const { data: rows, error } = await admin.from('workspace_whatsapp_settings').select('workspace_owner_id,green_api_instance_id,qr_status').eq('qr_phone', phoneIntl).not('green_api_instance_id', 'is', null);
  if (error) throw new Error('בדיקת כפילות המספר נכשלה');
  const other = (Array.isArray(rows) ? rows : []).find(row => row.workspace_owner_id !== workspace && row.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID']);
  if (other) return other.qr_status === 'connected' ? 'connected' : 'pending';
  const { data: own } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id').eq('workspace_owner_id', workspace).maybeSingle();
  const partner = await personalWaPartner(admin, name => process.env[name]);
  if (!partner) return null;
  let list: unknown;
  try {
    const response = await fetch(`${GREEN}/partner/getInstances/${encodeURIComponent(partner)}`, { signal: AbortSignal.timeout(20000), redirect: 'manual' });
    if (!response.ok) throw new Error('list');
    list = await response.json();
  } catch {
    if (!own?.green_api_instance_id) throw new Error('provisioning_unavailable');
    return null;
  }
  const instances = Array.isArray(list) ? list as Array<Record<string, unknown>> : [];
  const named = instances.filter(item => item['deleted'] !== true && String(item['name'] ?? '').includes(phoneIntl) && String(item['idInstance'] ?? '') !== String(own?.green_api_instance_id ?? ''));
  for (const item of named) {
    // A live provider instance for this number that no account holds is reusable, not a conflict.
    if (item['isExpired'] !== true && item['apiTokenInstance'] && !(await instanceAssigned(admin, String(item['idInstance'])))) continue;
    return 'pending';
  }
  return null;
}

export async function instanceAssigned(admin: Client, instance: string) {
  const [primary, secondary] = await Promise.all([
    admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', instance),
    admin.from('personal_whatsapp_accounts').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', instance),
  ]);
  if (primary.error || secondary.error) throw new Error('בדיקת כפילות המספר נכשלה');
  return Boolean(primary.count || secondary.count);
}

/** A live, unassigned provider instance already named for this number, so linking reuses it instead of creating another. */
export async function findReusablePhoneInstance(admin: Client, partner: string, phoneIntl: string): Promise<{ instance: string; token: string } | null> {
  let list: unknown;
  try {
    const response = await fetch(`${GREEN}/partner/getInstances/${encodeURIComponent(partner)}`, { signal: AbortSignal.timeout(20000), redirect: 'manual' });
    if (!response.ok) throw new Error('list');
    list = await response.json();
  } catch { throw new Error('provisioning_unavailable'); }
  const scanner = String(process.env['GREEN_SCANNER_INSTANCE_ID'] ?? '');
  for (const item of Array.isArray(list) ? list as Array<Record<string, unknown>> : []) {
    const instance = String(item['idInstance'] ?? ''); const token = String(item['apiTokenInstance'] ?? '');
    if (item['deleted'] === true || item['isExpired'] === true || !String(item['name'] ?? '').includes(phoneIntl) || !/^\d{1,12}$/.test(instance) || !token || instance === scanner) continue;
    if (!(await instanceAssigned(admin, instance))) return { instance, token };
  }
  return null;
}

async function pairingSettings(admin: Client, workspace: string) {
  const { data, error } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token,qr_status,last_checked_at').eq('workspace_owner_id', workspace).maybeSingle();
  if (error) throw new Error('בדיקת החיבור נכשלה');
  if (!data?.green_api_instance_id || !data.green_api_token || data.green_api_instance_id === process.env['GREEN_SCANNER_INSTANCE_ID']) throw new Error('מספר הסריקה אינו חיבור אישי');
  return { instance: data.green_api_instance_id, token: data.green_api_token, status: data.qr_status, checkedAt: data.last_checked_at };
}

async function requestPairing(admin: Client, userId: string, workspace: string, phone: string, configure: boolean): Promise<PersonalWaLinkResult> {
  const { instance, token } = await pairingSettings(admin, workspace);
  if (!(await personalWaAccess(admin, userId, instance))) throw new Error('יש להפעיל מנוי כדי לחבר את הוואטסאפ האישי שלך');
  // A code already shown stays the only valid one for its full 150 seconds; never swap it while the user types it.
  const { data: shown } = await admin.from('personal_wa_link_progress').select('pairing_code,code_issued_at,phone').eq('user_id', userId).eq('workspace_owner_id', workspace).maybeSingle();
  if (shown?.pairing_code && shown.phone === intl(phone) && shown.code_issued_at && Date.now() - Date.parse(shown.code_issued_at) < CODE_TTL_MS) return { kind: 'code', value: shown.pairing_code };
  // Settings only when changed, then a settled notAuthorized session: a restart after the code is issued makes WhatsApp reject it.
  const state = configure ? await readyInstanceForPairing(instance, token) : String((await greenStateWithRetry(`waInstance${instance}/getStateInstance/${token}`).catch(() => ({ stateInstance: 'unreachable' })))['stateInstance']);
  const before = { stateInstance: state };
  console.info('[personal-wa] instance state before code', { instance, state: before['stateInstance'] });
  if (before['stateInstance'] === 'authorized') return { kind: 'linked', value: '' };
  if (before['stateInstance'] === 'blocked' || before['stateInstance'] === 'suspended') throw new Error('המופע אינו זמין לחיבור כרגע');
  if (before['stateInstance'] !== 'notAuthorized') throw new Error('לא התקבל קוד חיבור עדיין, החיבור עדיין עולה');
  let result: Record<string, unknown>;
  try { result = await green(`waInstance${instance}/getAuthorizationCode/${token}`, { body: { phoneNumber: Number(intl(phone)) } }); }
  catch (error) {
    // A stuck pairing session is released on the same instance, so the next try reuses it.
    if (instanceMissing(error) || (await releasePairingSession(instance, token)) === 'missing') {
      await forgetMissingInstance(admin, userId, workspace, instance);
      throw new Error('instance_missing');
    }
    throw new Error(greenErrorText(error, 'קבלת קוד הקישור'));
  }
  if (result['status'] !== true || typeof result['code'] !== 'string' || !result['code'].trim()) {
    console.warn('personal-wa pairing code missing', { instance, phoneLast4: intl(phone).slice(-4), response: JSON.stringify(result).slice(0, 300) });
    throw new Error('לא התקבל קוד חיבור. אפשר לבקש קוד חדש');
  }
  // qr_status only allows disconnected/pending/connected/error, so "code on screen" lives in personal_wa_link_progress.
  const codeSave = await admin.from('workspace_whatsapp_settings').update({ qr_status: 'pending', qr_phone: intl(phone), connection_type: 'qr_session' }).eq('workspace_owner_id', workspace);
  if (codeSave.error) console.error('[personal-wa] saving code state failed', codeSave.error.message);
  console.info('[personal-wa] pairing code issued', { instance, phoneLast4: intl(phone).slice(-4) });
  const issued = new Date().toISOString();
  await savePersonalWaProgress(admin, userId, workspace, { phone: intl(phone), pairing_code: result['code'], code_issued_at: issued, phase_started_at: issued });
  // No extra state call right after issuing: the pairing session must stay untouched while the user types the code.
  return { kind: 'code', value: result['code'] };
}

/** Super Admin diagnostics: live provider answer for the caller's own personal instance, never the token. */
export async function diagnosePersonalWa(admin: Client, workspace: string) {
  const { data, error } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token,qr_status,qr_phone,last_checked_at').eq('workspace_owner_id', workspace).maybeSingle();
  if (error) throw new Error('קריאת המופע נכשלה');
  const { data: progress } = await admin.from('personal_wa_link_progress').select('pairing_code,code_issued_at').eq('workspace_owner_id', workspace).maybeSingle();
  const codeAgeSec = progress?.code_issued_at ? Math.round((Date.now() - Date.parse(progress.code_issued_at)) / 1000) : null;
  let provider: string = 'אין מופע';
  if (data?.green_api_instance_id && data.green_api_token) {
    try { provider = JSON.stringify(await greenStateWithRetry(`waInstance${data.green_api_instance_id}/getStateInstance/${data.green_api_token}`)); }
    catch (e) { provider = `שגיאה: ${e instanceof Error ? e.message : String(e)}`; }
  }
  const state = /"stateInstance":"(\w+)"/.exec(provider)?.[1] ?? null;
  const verdict = state === 'authorized' ? 'מחובר' : state === 'notAuthorized' ? (codeAgeSec !== null && codeAgeSec < 150 ? 'ממתין לקישור עם קוד בתוקף' : 'ממתין לקישור, אין קוד בתוקף') : state === 'starting' ? 'המופע עולה' : state ? `חריג: ${state}` : 'נכשל או לא נגיש';
  const result = { instanceId: data?.green_api_instance_id ?? null, savedStatus: data?.qr_status ?? null, phoneLast4: data?.qr_phone?.slice(-4) ?? null, lastCheckedAt: data?.last_checked_at ?? null, codeAgeSec, provider, state, verdict, checkedAt: new Date().toISOString() };
  console.info('[personal-wa] diagnostic', result);
  return result;
}

export async function startPersonalWaLink(admin: Client, userId: string, workspace: string, phone: string): Promise<PersonalWaLinkResult> {
  const { data: proof } = await admin.from('personal_wa_phone_verifications').select('phone,verified_at').eq('user_id', userId).maybeSingle();
  if (!proof || proof.phone !== intl(phone) || Date.now() - Date.parse(proof.verified_at) > 30 * 60_000) throw new Error('יש לאמת את המספר בקוד שנשלח אליך');
  const conflict = await findPhoneInstanceConflict(admin, workspace, intl(phone));
  if (conflict) return { kind: 'duplicate', value: conflict };
  const { data: accepted, error: trialError } = await admin.rpc('begin_personal_wa_trial', { _owner: userId, _phone: intl(phone) });
  if (trialError) throw new Error('לא ניתן להתחיל ניסיון כרגע');
  if (!accepted) throw new Error('trial_already_used');
  const paid = await personalWaPaid(admin, userId, workspace);
  const { data: claim, error: claimError } = await admin.rpc('claim_personal_wa_provision', { _owner: userId });
  if (claimError || typeof claim !== 'string') throw new Error('provisioning_unavailable');
  let connection: { instance: string; token: string };
  try {
    connection = await ensureInstance(admin, workspace, claim, intl(phone));
    if (!paid) {
      const saved = await admin.from('personal_whatsapp_trials').update({ instance_id: connection.instance }).eq('user_id', userId).eq('status', 'active').or(`activated_at.is.null,expires_at.gt.${new Date().toISOString()}`).select('user_id');
      if (saved.error || !saved.data?.length) throw new Error('הניסיון הסתיים, יש להפעיל מנוי');
    }
  } catch (error) {
    if (!(await personalWaPartner(admin, name => process.env[name]))) await notifyPersonalWaTrial(admin, userId, name => process.env[name]);
    throw error;
  } finally {
    await admin.rpc('release_personal_wa_provision', { _owner: userId, _claim: claim });
  }
  if (!(await personalWaAccess(admin, userId, connection.instance))) throw new Error('יש להפעיל מנוי כדי לחבר את הוואטסאפ האישי שלך');
  const now = new Date().toISOString();
  await admin.from('personal_whatsapp_requests').update({ phone: intl(phone), updated_at: now }).eq('user_id', userId).eq('workspace_owner_id', workspace).in('status', ['paid', 'admin_notified']);
  const pendingSave = await admin.from('workspace_whatsapp_settings').update({ qr_status: 'pending', qr_phone: intl(phone), last_checked_at: now }).eq('workspace_owner_id', workspace);
  if (pendingSave.error) throw new Error('שמירת בקשת החיבור נכשלה');
  // Split on purpose: state checks and the pairing code come from the next polls, so this call never runs long enough to time out.
  await savePersonalWaProgress(admin, userId, workspace, { phone: intl(phone), pairing_code: null, code_issued_at: null, phase_started_at: now });
  return { kind: 'provisioning', value: '' };
}

function codeLive(row: { pairing_code: string | null; code_issued_at: string | null } | null | undefined) {
  return !!row?.pairing_code && !!row.code_issued_at && Date.now() - Date.parse(row.code_issued_at) < CODE_TTL_MS;
}

export type PersonalWaPollResult = { connected: true } | { connected: false; kind: 'code' | 'provisioning'; value: string; state?: string };

export async function pollPersonalWaPairing(admin: Client, userId: string, workspace: string, phone: string): Promise<PersonalWaPollResult> {
  const { data: saved, error: savedError } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  if (savedError) throw new Error('בדיקת החיבור נכשלה');
  // No instance (or one forgotten after a 404): provision a valid one instead of polling a missing id.
  if (!saved?.green_api_instance_id || !saved.green_api_token) return reprovisionPersonalWa(admin, userId, workspace, phone);
  const settings = await pairingSettings(admin, workspace);
  const { data: issued } = await admin.from('personal_wa_link_progress').select('pairing_code,code_issued_at').eq('user_id', userId).eq('workspace_owner_id', workspace).maybeSingle();
  const codeIssued = !!issued?.pairing_code && !!issued.code_issued_at;
  let current: { connected: boolean; state?: string };
  try { current = await checkPersonalWaLink(admin, userId, workspace, phone); }
  catch (error) {
    // While the phone confirms the linked device the provider briefly rejects state checks; keep the code step alive.
    if (codeIssued && error instanceof Error && /קוד (400|500|502|503)|השהיה/.test(error.message)) {
      console.warn('[personal-wa] transient state check while linking', error.message);
      return { connected: false, kind: 'code', value: codeLive(issued) ? issued!.pairing_code ?? '' : '' };
    }
    console.error('[personal-wa] link check failed', error instanceof Error ? error.message : 'unknown');
    throw error;
  }
  if (current.connected) return { connected: true };
  // A saved connection is only dropped by a verified "not authorized" answer; a transient state (starting, sleeping) keeps it.
  if (settings.status === 'connected' && current.state !== 'notAuthorized' && current.state !== 'missing') return { connected: true };
  if (current.state === 'missing') return reprovisionPersonalWa(admin, userId, workspace, phone);
  // A linking code on screen is never cut off by the provisioning deadline; only unfinished provisioning expires.
  if (!codeIssued && personalWaProvisioningExpired(settings.checkedAt)) {
    await admin.from('workspace_whatsapp_settings').update({ qr_status: 'error' }).eq('workspace_owner_id', workspace).neq('qr_status', 'connected');
    throw new Error('הכנת החיבור לא הסתיימה. לחצו על נסו שוב');
  }
  if (current.state === 'notAuthorized') {
    // A code already issued is never replaced by a poll (a new request restarts the instance and the phone shows "לא ניתן להתחבר").
    if (codeIssued) return { connected: false, kind: 'code' as const, value: codeLive(issued) ? issued!.pairing_code ?? '' : '', state: current.state };
    let next: PersonalWaLinkResult;
    try { next = await requestPairing(admin, userId, workspace, phone, true); }
    catch (error) {
      // The instance is ready but has not issued a code yet: keep waiting quietly instead of failing the step.
      if (error instanceof Error && error.message.startsWith('לא התקבל קוד חיבור')) return { connected: false, kind: 'provisioning', value: 'awaiting_code' };
      if (error instanceof Error && error.message === 'instance_missing') return reprovisionPersonalWa(admin, userId, workspace, phone);
      throw error;
    }
    if (next.kind === 'linked') {
      const linked = await checkPersonalWaLink(admin, userId, workspace, phone);
      if (linked.connected) return { connected: true };
      return { connected: false, kind: 'provisioning', value: '' };
    }
    if (next.kind === 'code') return { connected: false, kind: 'code', value: next.value };
    return { connected: false, kind: 'provisioning', value: '' };
  }
  if (current.state === 'blocked' || current.state === 'suspended' || current.state === 'yellowCard') throw new Error('המופע אינו זמין לחיבור כרגע');
  console.info('[personal-wa] waiting for link', { state: current.state ?? 'unknown', codeIssued });
  if (codeIssued) return { connected: false, kind: 'code' as const, value: codeLive(issued) ? issued!.pairing_code ?? '' : '', state: current.state };
  return { connected: false, kind: 'provisioning' as const, value: '', state: current.state };
}

/** One-click clean restart of the pairing only: logs out the stuck session and drops the old code, keeping the verified number. */
export async function restartPersonalWaPairing(admin: Client, userId: string, workspace: string, phone: string) {
  const { data: own, error } = await admin.from('workspace_whatsapp_settings').select('qr_status,green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  if (error) throw new Error('איפוס הקוד נכשל');
  if (own?.qr_status === 'connected') return { restarted: false };
  if (own?.green_api_instance_id && own.green_api_token && own.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID']) {
    const released = await releasePairingSession(own.green_api_instance_id, own.green_api_token).catch(() => 'released' as const);
    if (released === 'missing') await forgetMissingInstance(admin, userId, workspace, own.green_api_instance_id);
  }
  const now = new Date().toISOString();
  await savePersonalWaProgress(admin, userId, workspace, { phone: intl(phone), pairing_code: null, code_issued_at: null, phase_started_at: now });
  if (own) {
    const idle = await admin.from('workspace_whatsapp_settings').update({ qr_status: 'pending', last_checked_at: now }).eq('workspace_owner_id', workspace).neq('qr_status', 'connected');
    if (idle.error) throw new Error('איפוס הקוד נכשל');
  }
  console.info('[personal-wa] pairing restarted cleanly');
  return { restarted: true };
}

export async function checkPersonalWaLink(admin: Client, userId: string, workspace: string, phone: string): Promise<{ connected: boolean; state?: string }> {
  if (!(await personalWaAccess(admin, userId))) throw new Error('הניסיון הסתיים או שנדרש מנוי מאושר');
  const { data: trial, error: trialError } = await admin.from('personal_whatsapp_trials').select('phone').eq('user_id', userId).eq('status', 'active').maybeSingle();
  if (trialError) throw new Error('בדיקת המספר לניסיון נכשלה');
  if (trial && !(await personalWaPaid(admin, userId, workspace)) && trial.phone !== intl(phone)) throw new Error('יש לחבר רק את המספר שנרשם לניסיון');
  const { data, error: settingsError } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  if (settingsError) throw new Error('בדיקת החיבור נכשלה');
  if (!data?.green_api_instance_id || !data.green_api_token) return { connected: false };
  if (data.green_api_instance_id === process.env['GREEN_SCANNER_INSTANCE_ID']) throw new Error('מספר הסריקה אינו חיבור אישי');
  const { count, error: duplicateError } = await admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', data.green_api_instance_id).neq('workspace_owner_id', workspace);
  if (duplicateError || count || !(await personalWaAccess(admin, userId, data.green_api_instance_id))) throw new Error('החיבור אינו ייחודי לחשבון שלך');
  const base = `waInstance${data.green_api_instance_id}`;
  let state: Record<string, unknown>;
  try { state = await greenStateWithRetry(`${base}/getStateInstance/${data.green_api_token}`); }
  catch (error) {
    if (instanceMissing(error)) { await forgetMissingInstance(admin, userId, workspace, data.green_api_instance_id); return { connected: false, state: 'missing' }; }
    throw new Error(greenErrorText(error, 'בדיקת מצב המופע'));
  }
  const stateInstance = typeof state['stateInstance'] === 'string' ? state['stateInstance'] : 'starting';
  if (stateInstance !== 'authorized') return { connected: false, state: stateInstance };
  let settings: Record<string, unknown>;
  try { settings = await green(`${base}/getWaSettings/${data.green_api_token}`); }
  catch (error) { throw new Error(greenErrorText(error, 'אימות המספר המחובר')); }
  const linked = personalGreenLinkedPhone(settings);
  if (linked !== intl(phone)) {
    await green(`${base}/logout/${data.green_api_token}`).catch(() => null);
    throw new Error('המספר שחובר שונה מהמספר שהזנת. החיבור בוטל, אפשר לנסות שוב');
  }
  const now = new Date().toISOString();
  const { error } = await admin.from('workspace_whatsapp_settings').update({ connection_type: 'qr_session', qr_status: 'connected', qr_phone: linked, last_checked_at: now }).eq('workspace_owner_id', workspace);
  if (error) throw new Error('שמירת החיבור נכשלה');
  await admin.from('personal_whatsapp_requests').update({ status: 'linked', phone: linked, updated_at: now }).eq('user_id', userId).eq('workspace_owner_id', workspace).in('status', ['paid', 'admin_notified']);
  await clearPersonalWaProgress(admin, userId, workspace);
  return { connected: true };
}

/**
 * Full start over for this account, as if it never tried to link: drops saved step progress and the phone proof,
 * idles a stuck never-connected instance (kept for reuse, number cleared) and removes a trial that never activated,
 * so any number can be entered again. A connected instance is never touched.
 */
export async function resetPersonalWaLink(admin: Client, userId: string, workspace: string) {
  const { data: row, error: readError } = await admin.from('workspace_whatsapp_settings').select('qr_status').eq('workspace_owner_id', workspace).maybeSingle();
  if (readError) throw new Error('איפוס התהליך נכשל');
  if (row?.qr_status === 'connected') return { reset: false };
  const { data: own } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  if (own?.green_api_instance_id && own.green_api_token && own.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID']) {
    // A provider 404 never fails the reset: the broken id is dropped so the restart provisions a valid instance.
    const released = await releasePairingSession(own.green_api_instance_id, own.green_api_token).catch(() => 'released' as const);
    if (released === 'missing') await forgetMissingInstance(admin, userId, workspace, own.green_api_instance_id);
  }
  await clearPersonalWaProgress(admin, userId, workspace);
  const proof = await admin.from('personal_wa_phone_verifications').delete().eq('user_id', userId);
  if (proof.error) throw new Error('איפוס התהליך נכשל');
  if (row) {
    const idle = await admin.from('workspace_whatsapp_settings').update({ qr_status: 'disconnected', qr_phone: null, last_checked_at: new Date().toISOString() }).eq('workspace_owner_id', workspace).neq('qr_status', 'connected');
    if (idle.error) throw new Error('איפוס התהליך נכשל');
  }
  // A trial that never activated has used nothing; dropping it frees the number lock for a clean restart.
  const trial = await admin.from('personal_whatsapp_trials').delete().eq('user_id', userId).eq('status', 'active').is('activated_at', null);
  if (trial.error) throw new Error('איפוס התהליך נכשל');
  return { reset: true };
}

/** Explicit user disconnect: remove only this account's own partner instance and cancel its unsent jobs. */
export async function disconnectPersonalWa(admin: Client, userId: string, workspace: string) {
  await clearPersonalWaProgress(admin, userId, workspace);
  const settings = await pairingSettings(admin, workspace);
  const { count, error: duplicateError } = await admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', settings.instance).neq('workspace_owner_id', workspace);
  if (duplicateError || count) throw new Error('החיבור אינו ייחודי לחשבון שלך');
  const partner = await personalWaPartner(admin, name => process.env[name]);
  if (!partner) throw new Error('provisioning_unavailable');
  await green(`waInstance${settings.instance}/logout/${settings.token}`).catch(() => null);
  let deleted = false;
  try {
    const response = await green(`partner/deleteInstanceAccount/${encodeURIComponent(partner)}`, { body: { idInstance: Number(settings.instance) } });
    deleted = deletionConfirmed(response);
  } catch (error) { deleted = error instanceof Error && error.message === 'green_http_404'; }
  if (!deleted) throw new Error('מחיקת החיבור לא אושרה. החיבור לא הוסר');
  const now = new Date().toISOString();
  const cleared = await admin.from('workspace_whatsapp_settings').update({ green_api_instance_id: null, green_api_token: null, qr_status: 'disconnected', qr_phone: null, last_checked_at: now }).eq('workspace_owner_id', workspace).eq('green_api_instance_id', settings.instance);
  if (cleared.error) throw new Error('המופע נמחק אצל הספק, אך ניקוי החיבור במערכת נכשל');
  await admin.from('campaign_activity_queue').update({ status: 'cancelled', last_error: 'personal_instance_deleted' }).eq('workspace_owner_id', workspace).eq('wa_instance_id', settings.instance).eq('status', 'pending');
  await admin.from('personal_whatsapp_trials').update({ status: 'deleted', provider_deleted_at: now, cleanup_error: null }).eq('user_id', userId).in('status', ['active', 'deleting']);
  await admin.from('personal_whatsapp_requests').update({ status: 'cancelled', updated_at: now }).eq('user_id', userId).eq('workspace_owner_id', workspace).neq('status', 'linked');
  return { disconnected: true };
}
