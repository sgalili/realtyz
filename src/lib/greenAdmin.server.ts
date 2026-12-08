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
    const res = await fetch(`${cfg.apiUrl}/waInstance${cfg.instanceId}/getStateInstance/${cfg.token}`, { signal: AbortSignal.timeout(8000), redirect: 'error' });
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

/** Checks the Green API Partner token (saved setting, else env) with a read-only instance list call. Never returns the token. */
export async function checkGreenPartner() {
  const { data } = await (supabaseAdmin.from('platform_private_settings') as any).select('green_partner_token').eq('id', true).maybeSingle();
  const token = String(data?.green_partner_token ?? process.env['GREENAPI_PARTNER_TOKEN'] ?? '').trim();
  if (!token) return { hasToken: false, ok: false, http: 0, instances: null as number | null, reason: 'לא הוזן מפתח Partner' };
  try {
    const res = await fetch(`https://api.green-api.com/partner/getInstances/${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000) });
    const body = await res.json().catch(() => null);
    const instances = Array.isArray(body) ? body.length : null;
    return { hasToken: true, ok: res.ok && instances !== null, http: res.status, instances, reason: res.ok ? 'מחובר' : res.status === 401 || res.status === 403 ? 'המפתח נדחה' : `שגיאה (HTTP ${res.status})` };
  } catch { return { hasToken: true, ok: false, http: 0, instances: null, reason: 'שגיאת רשת' }; }
}
