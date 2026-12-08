import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { safeGreenBase, fetchGreenAvatarDetailed } from '../../supabase/functions/_shared/greenApiCreds';
import { normalizeWhatsAppDigits } from '../../supabase/functions/_shared/waAvatarDiagnostics';

type Cfg = { instanceId: string; token: string; hasToken: boolean; apiUrl: string; mediaUrl: string };

export async function readGreenAdmin(): Promise<Cfg> {
  const { data } = await supabaseAdmin.from('api_configs').select('service_name, api_key').in('service_name', ['Green API', 'Green API URL']);
  const rows = (data ?? []) as { service_name: string; api_key: string | null }[];
  const pair = String(rows.find(r => r.service_name === 'Green API')?.api_key ?? '');
  const [instanceId = '', ...rest] = pair.split(':');
  const token = rest.join(':').trim();
  const apiUrl = safeGreenBase(rows.find(r => r.service_name === 'Green API URL')?.api_key);
  const prefix = instanceId.slice(0, 4);
  return { instanceId: instanceId.trim(), token, hasToken: token.length > 0, apiUrl, mediaUrl: prefix ? `https://${prefix}.media.greenapi.com` : '' };
}

export async function greenState(cfg: Cfg) {
  try {
    const res = await fetch(`${cfg.apiUrl}/waInstance${cfg.instanceId}/getStateInstance/${cfg.token}`, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
    const body = await res.json().catch(() => null) as { stateInstance?: string } | null;
    return { http: res.status, state: body?.stateInstance ?? null, checkedAt: new Date().toISOString() };
  } catch {
    return { http: 0, state: 'network_error', checkedAt: new Date().toISOString() };
  }
}

async function upsert(service: string, value: string) {
  const { data } = await supabaseAdmin.from('api_configs').select('id').eq('service_name', service).limit(1);
  const id = (data ?? [])[0]?.id;
  const { error } = id
    ? await supabaseAdmin.from('api_configs').update({ api_key: value, is_active: true }).eq('id', id)
    : await supabaseAdmin.from('api_configs').insert({ service_name: service, api_key: value, is_active: true } as never);
  if (error) throw new Error('שמירת הגדרות Green API נכשלה');
}

export async function saveGreenAdmin(input: { instanceId: string; token?: string; apiUrl: string }) {
  const current = await readGreenAdmin();
  const token = input.token?.trim() || (current.instanceId === input.instanceId ? current.token : '');
  if (!token) throw new Error('נדרש טוקן עבור מזהה מופע חדש');
  await upsert('Green API', `${input.instanceId}:${token}`);
  await upsert('Green API URL', safeGreenBase(input.apiUrl));
  const cfg = await readGreenAdmin();
  return { state: await greenState(cfg) };
}

export async function testAvatar(phone: string) {
  const cfg = await readGreenAdmin();
  if (!cfg.instanceId || !cfg.hasToken) return { status: 'credentials_missing', reason: 'חסרים מזהה מופע או טוקן של Green API.', url: null as string | null };
  const digits = normalizeWhatsAppDigits(phone);
  if (!digits) return { status: 'invalid_phone', reason: 'מספר הטלפון אינו תקין.', url: null as string | null };
  const r = await fetchGreenAvatarDetailed({ instance_id: cfg.instanceId, token: cfg.token, api_url: cfg.apiUrl }, `${digits}@c.us`);
  return { status: r.status, reason: r.reason, url: r.url };
}

type PartnerInstance = { isExpired?: boolean; idInstance: number; apiTokenInstance?: string; deleted?: boolean; name?: string; timeCreated?: string };

async function partnerToken() {
  const { data } = await (supabaseAdmin.from('platform_private_settings') as any).select('green_partner_token').eq('id', true).maybeSingle();
  return String(data?.green_partner_token ?? process.env['GREENAPI_PARTNER_TOKEN'] ?? '').trim();
}

export async function hasGreenPartnerToken() {
  return { hasToken: !!(await partnerToken()) };
}

export async function saveGreenPartnerToken(token: string, userId: string) {
  const { error } = await (supabaseAdmin.from('platform_private_settings') as any).upsert({ id: true, green_partner_token: token, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw new Error('שמירת מפתח השותפים נכשלה');
  return { saved: true };
}

async function partnerInstances(token: string): Promise<PartnerInstance[]> {
  const res = await fetch(`https://api.green-api.com/partner/getInstances/${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
  const body = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(body)) throw new Error(`green_partner_http_${res.status}`);
  return body as PartnerInstance[];
}

/** Synchronizes only instances already assigned to a workspace; never adopts an unknown instance. */
export async function syncGreenPartnerInstances() {
  const token = await partnerToken();
  if (!token) return { hasToken: false, synchronized: 0, cleared: 0, unassigned: 0, active: 0, total: 0, expired: 0, assigned: 0, scanner: 0 };
  const instances = await partnerInstances(token);
  const { data: settings, error } = await supabaseAdmin.from('workspace_whatsapp_settings').select('workspace_owner_id,green_api_instance_id,green_api_token').not('green_api_instance_id', 'is', null);
  if (error) throw new Error('טעינת החיבורים השמורים נכשלה');
  const byId = new Map(instances.map(row => [String(row.idInstance), row]));
  const assigned = new Map<string, number>();
  for (const row of settings ?? []) assigned.set(String(row.green_api_instance_id), (assigned.get(String(row.green_api_instance_id)) ?? 0) + 1);
  let synchronized = 0; let cleared = 0;
  for (const row of settings ?? []) {
    const id = String(row.green_api_instance_id ?? '');
    const provider = byId.get(id);
    if (!provider || assigned.get(id) !== 1) continue;
    if (provider.deleted) {
      const { error: clearError } = await supabaseAdmin.from('workspace_whatsapp_settings').update({ green_api_instance_id: null, green_api_token: null, qr_status: 'disconnected', qr_phone: null }).eq('workspace_owner_id', row.workspace_owner_id).eq('green_api_instance_id', id);
      if (clearError) throw new Error('ניקוי מופע שנמחק נכשל');
      cleared++;
    } else if (provider.apiTokenInstance && provider.apiTokenInstance !== row.green_api_token) {
      const { error: updateError } = await supabaseAdmin.from('workspace_whatsapp_settings').update({ green_api_token: provider.apiTokenInstance }).eq('workspace_owner_id', row.workspace_owner_id).eq('green_api_instance_id', id);
      if (updateError) throw new Error('סנכרון טוקן המופע נכשל');
      synchronized++;
    }
  }
  // Report only what the provider really lists: one row per instance id, expired instances counted apart from live ones.
  const assignedIds = new Set((settings ?? []).map(row => String(row.green_api_instance_id)));
  const scannerId = String(process.env['GREEN_SCANNER_INSTANCE_ID'] ?? '');
  const unique = [...new Map(instances.filter(row => !row.deleted).map(row => [String(row.idInstance), row])).values()];
  const live = unique.filter(row => row.isExpired !== true);
  const isScanner = (row: PartnerInstance) => !!scannerId && String(row.idInstance) === scannerId;
  return {
    hasToken: true, synchronized, cleared,
    total: unique.length,
    active: live.length,
    expired: unique.length - live.length,
    assigned: unique.filter(row => assignedIds.has(String(row.idInstance))).length,
    scanner: live.filter(isScanner).length,
    unassigned: live.filter(row => !assignedIds.has(String(row.idInstance)) && !isScanner(row)).length,
  };
}

/** Checks the Green API Partner token (saved setting, else env) with a read-only instance list call. Never returns the token. */
export async function checkGreenPartner() {
  const { data } = await (supabaseAdmin.from('platform_private_settings') as any).select('green_partner_token').eq('id', true).maybeSingle();
  const token = String(data?.green_partner_token ?? process.env['GREENAPI_PARTNER_TOKEN'] ?? '').trim();
  if (!token) return { hasToken: false, ok: false, http: 0, instances: null as number | null, reason: 'לא הוזן מפתח Partner' };
  try {
    const res = await fetch(`https://api.green-api.com/partner/getInstances/${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
    const body = await res.json().catch(() => null);
    const instances = Array.isArray(body) ? body.length : null;
    return { hasToken: true, ok: res.ok && instances !== null, http: res.status, instances, reason: res.ok ? 'מחובר' : res.status === 401 || res.status === 403 ? 'המפתח נדחה' : `שגיאה (HTTP ${res.status})` };
  } catch { return { hasToken: true, ok: false, http: 0, instances: null, reason: 'שגיאת רשת' }; }
}

export type IdleGreenInstance = { id: string; name: string; createdAt: string | null; reason: 'unassigned' | 'not_connected' | 'expired'; phone: string | null };

const IDLE_GRACE_MS = 60 * 60_000;

/** Lists provider instances that cost money without serving anyone: unassigned, never/no longer connected, or expired. Never the scanner line. */
async function idleInstances(token: string): Promise<IdleGreenInstance[]> {
  const instances = await partnerInstances(token);
  const { data: settings, error } = await supabaseAdmin.from('workspace_whatsapp_settings').select('green_api_instance_id,qr_status,qr_phone,last_checked_at').not('green_api_instance_id', 'is', null);
  if (error) throw new Error('טעינת החיבורים השמורים נכשלה');
  const byId = new Map((settings ?? []).map(row => [String(row.green_api_instance_id), row]));
  const scannerId = String(process.env['GREEN_SCANNER_INSTANCE_ID'] ?? '');
  const now = Date.now();
  const out: IdleGreenInstance[] = [];
  for (const row of new Map(instances.filter(r => !r.deleted).map(r => [String(r.idInstance), r])).values()) {
    const id = String(row.idInstance);
    if (id === scannerId) continue;
    const created = row.timeCreated ? Date.parse(row.timeCreated) : NaN;
    const saved = byId.get(id);
    // A link in progress (recent activity or a fresh instance) is never offered for deletion.
    const recent = (Number.isFinite(created) && now - created < IDLE_GRACE_MS) || (saved?.last_checked_at && now - Date.parse(saved.last_checked_at) < IDLE_GRACE_MS);
    const base = { id, name: String(row.name ?? ''), createdAt: row.timeCreated ?? null, phone: saved?.qr_phone ?? null };
    if (row.isExpired === true) { if (saved?.qr_status !== 'connected') out.push({ ...base, reason: 'expired' }); continue; }
    if (recent) continue;
    if (!saved) out.push({ ...base, reason: 'unassigned' });
    else if (saved.qr_status !== 'connected') out.push({ ...base, reason: 'not_connected' });
  }
  return out;
}

export async function listIdleGreenInstances() {
  const token = await partnerToken();
  if (!token) return { hasToken: false, items: [] as IdleGreenInstance[] };
  return { hasToken: true, items: await idleInstances(token) };
}

/** Deletes one idle instance after rechecking it is still idle now; clears its saved (never connected) workspace link. */
export async function deleteIdleGreenInstance(id: string) {
  const token = await partnerToken();
  if (!token) throw new Error('לא הוזן מפתח Partner');
  const idle = (await idleInstances(token)).find(item => item.id === id);
  if (!idle) throw new Error('המופע כבר אינו מוגדר כלא בשימוש. לא נמחק');
  const res = await fetch(`https://api.green-api.com/partner/deleteInstanceAccount/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idInstance: Number(id) }), signal: AbortSignal.timeout(15_000), redirect: 'manual' });
  const body = await res.json().catch(() => null) as { deleteInstanceAccount?: boolean } | null;
  if (!(res.ok && body?.deleteInstanceAccount === true) && res.status !== 404) throw new Error('מחיקת המופע ב-Green API לא אושרה');
  const { error } = await supabaseAdmin.from('workspace_whatsapp_settings').update({ green_api_instance_id: null, green_api_token: null, qr_status: 'disconnected', qr_phone: null }).eq('green_api_instance_id', id).neq('qr_status', 'connected');
  if (error) throw new Error('המופע נמחק אצל הספק, אך ניקוי החיבור במערכת נכשל');
  return { deleted: true };
}
