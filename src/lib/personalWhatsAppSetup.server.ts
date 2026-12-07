import { personalWaAccess, personalWaPartner, notifyPersonalWaTrial } from '../../supabase/functions/_shared/personalWaTrialRuntime';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { personalGreenLinkedPhone } from './personalWhatsAppProvider.server';

type Client = SupabaseClient<Database>;
export type PersonalWaStage = 'trial_offer' | 'unpaid' | 'payment_pending' | 'link' | 'connected';
const GREEN = 'https://api.green-api.com';
const intl = (local: string) => `972${local.replace(/\D/g, '').slice(1)}`;

async function green(path: string, init?: { method?: string; body?: unknown }) {
  const response = await fetch(`${GREEN}/${path}`, {
    method: init?.method ?? (init?.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json' },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(`green_http_${response.status}`);
  return data;
}

async function webhookToken(instance: string) {
  const secret = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`greenapi-webhook:${instance}`));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

function webhookSettings(instance: string, token: string) {
  return { webhookUrl: `${process.env['SUPABASE_URL']}/functions/v1/greenapi-webhook`, webhookUrlToken: token, incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes', instance };
}

/** Paid = an active personal WhatsApp subscription for this user in this workspace. */
export async function personalWaPaid(admin: Client, userId: string, workspace: string) {
  const { data, error } = await admin.from('grow_subscription_entitlements').select('order_id').eq('user_id', userId).eq('workspace_owner_id', workspace).eq('plan_code', 'personal_whatsapp_monthly').gt('expires_at', new Date().toISOString()).limit(1);
  if (error) throw new Error('בדיקת המנוי נכשלה');
  return (data?.length ?? 0) > 0;
}

export function resolvePersonalWaStage(input: { paid: boolean; pendingPayment: boolean; connected: boolean; trialAvailable?: boolean; trialActive?: boolean }): PersonalWaStage {
  if (!input.paid && !input.trialActive) return input.pendingPayment ? 'payment_pending' : input.trialAvailable ? 'trial_offer' : 'unpaid';
  return input.connected ? 'connected' : 'link';
}

export async function readPersonalWaSetup(admin: Client, userId: string, workspace: string) {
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
  const connected = !!row?.green_api_instance_id && row.qr_status === 'connected' && row.connection_type === 'qr_session' && row.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID'] && (paid || (trialActive && !!trial?.activated_at && trial?.instance_id === row.green_api_instance_id && trial.phone === row.qr_phone));
  const pendingPayment = request.data?.status === 'awaiting_payment' && Date.now() - Date.parse(request.data.created_at) < 3 * 3600_000;
  const provisioningReady = !!row?.green_api_instance_id || !!(await personalWaPartner(admin, name => process.env[name]));
  return { provisioningReady, stage: resolvePersonalWaStage({ paid, pendingPayment, connected, trialActive, trialAvailable: !trial }), connectionPending: !connected && (row?.qr_status === 'pending' || !!(trial && !trial.activated_at)), phone: row?.qr_phone ?? trial?.phone ?? profileRead.data?.phone ?? null, instanceId: connected ? row?.green_api_instance_id ?? null : null, paid, trial: trial ? { activatedAt: trial.activated_at, expiresAt: trial.expires_at, active: trialActive && !paid, used: trial.messages_used, phone: trial.phone } : null };
}

/** Reuses the workspace's own instance, or quietly creates one through the Green API partner account. */
async function ensureInstance(admin: Client, workspace: string, claim: string) {
  const { data } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  const existing = data?.green_api_instance_id && data.green_api_token && data.green_api_instance_id !== process.env['GREEN_SCANNER_INSTANCE_ID'] ? { instance: data.green_api_instance_id, token: data.green_api_token } : null;
  if (existing) {
    const { count, error } = await admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', existing.instance).neq('workspace_owner_id', workspace);
    if (error || count) throw new Error('החיבור אינו ייחודי לחשבון שלך');
    return existing;
  }
  // Partner key is entered later by a Super Admin; until then setup waits quietly.
  const partner = await personalWaPartner(admin, name => process.env[name]);
  if (!partner) throw new Error('provisioning_unavailable');
  const created = await green(`partner/createInstance/${encodeURIComponent(partner)}`, { body: { name: `TORAFF ${workspace.slice(0, 8)}` } });
  const instance = String(created['idInstance'] ?? ''); const token = String(created['apiTokenInstance'] ?? '');
  if (!/^\d+$/.test(instance) || !token) throw new Error('provisioning_failed');
  const { data: saved, error } = await admin.rpc('save_personal_wa_provision', { _owner: workspace, _claim: claim, _instance: instance, _token: token });
  if (error || !saved) {
    // The newly created instance belongs only to this failed setup, never a shared connection.
    await green(`partner/deleteInstanceAccount/${encodeURIComponent(partner)}`, { body: { idInstance: Number(instance) } }).catch(() => null);
    throw new Error('provisioning_failed');
  }
  return { instance, token };
}

export async function startPersonalWaLink(admin: Client, userId: string, workspace: string, phone: string, method: 'code') {
  const { data: proof } = await admin.from('personal_wa_phone_verifications').select('phone,verified_at').eq('user_id', userId).maybeSingle();
  if (!proof || proof.phone !== intl(phone) || Date.now() - Date.parse(proof.verified_at) > 30 * 60_000) throw new Error('יש לאמת את המספר בקוד שנשלח אליך');
  const { data: accepted, error: trialError } = await admin.rpc('begin_personal_wa_trial', { _owner: userId, _phone: intl(phone) });
  if (trialError) throw new Error('לא ניתן להתחיל ניסיון כרגע');
  if (!accepted) throw new Error('trial_already_used');
  const paid = await personalWaPaid(admin, userId, workspace);
  const { data: claim, error: claimError } = await admin.rpc('claim_personal_wa_provision', { _owner: userId });
  if (claimError || typeof claim !== 'string') throw new Error('provisioning_unavailable');
  let connection: {instance:string;token:string};
  try {
    connection = await ensureInstance(admin,workspace,claim);
    if (!paid) {
      const saved=await admin.from('personal_whatsapp_trials').update({instance_id:connection.instance}).eq('user_id',userId).eq('status','active').or(`activated_at.is.null,expires_at.gt.${new Date().toISOString()}`).select('user_id');
      if(saved.error || !saved.data?.length) throw new Error('הניסיון הסתיים, יש להפעיל מנוי');
    }
  } catch(error) {
    if (!(await personalWaPartner(admin,name=>process.env[name]))) await notifyPersonalWaTrial(admin,userId,name=>process.env[name]);
    throw error;
  } finally {
    await admin.rpc('release_personal_wa_provision', { _owner: userId, _claim: claim });
  }
  const { instance, token } = connection;
  if ((await checkPersonalWaLink(admin, userId, workspace, phone)).connected) return { kind: 'linked' as const, value: '' };
  if (!(await personalWaAccess(admin,userId,instance))) throw new Error('יש להפעיל מנוי כדי לחבר וואטסאפ אישי');
  const { webhookUrl, webhookUrlToken, ...flags } = webhookSettings(instance, await webhookToken(instance));
  delete (flags as Record<string, unknown>)['instance'];
  await green(`waInstance${instance}/setSettings/${token}`, { body: { webhookUrl, webhookUrlToken, ...flags } }).catch(() => null);
  await admin.from('personal_whatsapp_requests').update({ phone: intl(phone), updated_at: new Date().toISOString() }).eq('user_id', userId).eq('workspace_owner_id', workspace).in('status', ['paid', 'admin_notified']);
  const pendingSave = await admin.from('workspace_whatsapp_settings').update({ qr_status: 'pending', qr_phone: intl(phone), last_checked_at: new Date().toISOString() }).eq('workspace_owner_id', workspace);
  if (pendingSave.error) throw new Error('שמירת בקשת החיבור נכשלה');
  const result = await green(`waInstance${instance}/getAuthorizationCode/${token}`, { body: { phoneNumber: Number(intl(phone)) } });
  if (result['status'] !== true || typeof result['code'] !== 'string' || !result['code'].trim()) throw new Error('לא התקבל קוד חיבור. אפשר לבקש קוד חדש');
  return { kind: 'code' as const, value: result['code'] };
}

export async function checkPersonalWaLink(admin: Client, userId: string, workspace: string, phone: string) {
  if (!(await personalWaAccess(admin, userId))) throw new Error('הניסיון הסתיים או שנדרש מנוי מאושר');
  const {data:trial, error: trialError}=await admin.from('personal_whatsapp_trials').select('phone').eq('user_id',userId).eq('status','active').maybeSingle();
  if (trialError) throw new Error('בדיקת המספר לניסיון נכשלה');
  if (trial && !(await personalWaPaid(admin,userId,workspace)) && trial.phone!==intl(phone)) throw new Error('יש לחבר רק את המספר שנרשם לניסיון');
  const { data, error: settingsError } = await admin.from('workspace_whatsapp_settings').select('green_api_instance_id,green_api_token').eq('workspace_owner_id', workspace).maybeSingle();
  if (settingsError) throw new Error('בדיקת החיבור נכשלה');
  if (!data?.green_api_instance_id || !data.green_api_token) return { connected: false };
  if (data.green_api_instance_id === process.env['GREEN_SCANNER_INSTANCE_ID']) throw new Error('מספר הסריקה אינו חיבור אישי');
  const { count, error: duplicateError } = await admin.from('workspace_whatsapp_settings').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', data.green_api_instance_id).neq('workspace_owner_id', workspace);
  if (duplicateError || count || !(await personalWaAccess(admin,userId,data.green_api_instance_id))) throw new Error('החיבור אינו ייחודי לחשבון שלך');
  const base = `waInstance${data.green_api_instance_id}`;
  const state = await green(`${base}/getStateInstance/${data.green_api_token}`);
  if (state['stateInstance'] !== 'authorized') return { connected: false };
  const settings = await green(`${base}/getWaSettings/${data.green_api_token}`);
  const linked = personalGreenLinkedPhone(settings);
  if (linked !== intl(phone)) {
    await green(`${base}/logout/${data.green_api_token}`).catch(() => null);
    throw new Error('המספר שחובר שונה מהמספר שהזנת. החיבור בוטל, אפשר לנסות שוב');
  }
  const { data: before } = await admin.from('workspace_whatsapp_settings').select('qr_status').eq('workspace_owner_id', workspace).maybeSingle();
  const now = new Date().toISOString();
  const { error } = await admin.from('workspace_whatsapp_settings').update({ connection_type: 'qr_session', qr_status: 'connected', qr_phone: linked, last_checked_at: now }).eq('workspace_owner_id', workspace);
  if (error) throw new Error('שמירת החיבור נכשלה');
  await admin.from('personal_whatsapp_requests').update({ status: 'linked', phone: linked, updated_at: now }).eq('user_id', userId).eq('workspace_owner_id', workspace).in('status', ['paid', 'admin_notified']);
  if (before?.qr_status !== 'connected') {
    // Best-effort official confirmation to the user's own number.
    await fetch(`${process.env['SUPABASE_URL']}/functions/v1/send-whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? ''}` }, body: JSON.stringify({ phone_number: linked, tenant_id: userId, force_official: true, message: 'הוואטסאפ האישי שלך חובר ל-TORAFF ✅ תקופת הניסיון של 72 שעות התחילה עכשיו.' }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  }
  return { connected: true };
}
