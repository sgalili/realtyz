// welcome-whatsapp
// Sends Rita's welcome message once to every new self registered user, from TORAFF's official WhatsApp.
// Free text inside the user's open 24 hour conversation, otherwise the approved Meta template.
// Runs from meeting-reminder-cron (every 5 minutes, service call); the Super Admin manages it (status, register, settings).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { WELCOME_BODY, WELCOME_TEMPLATE_LANGUAGE, WELCOME_TEMPLATE_NAME, firstNameOf, intlPhone, welcomeText } from '../_shared/welcomeWhatsApp.ts';

const schema = z.object({
  action: z.enum(['run', 'status', 'register', 'settings']),
  enabled: z.boolean().optional(),
  delay_minutes: z.number().int().min(0).max(1440).optional(),
}).strict();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const OFFICIAL = '972537983832';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const caller = await requireCaller(req, ['service', 'cron', 'user']);
  if (caller instanceof Response) return caller;
  let parsed;
  try { parsed = schema.safeParse(await req.json()); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const input = parsed.data;
  const superAdmin = caller.kind === 'user' && await isSuperAdmin(caller.userId);
  if (input.action !== 'run' && !superAdmin) return json({ error: 'Super Admin required' }, 403);
  if (input.action === 'run' && caller.kind === 'user' && !superAdmin) return json({ error: 'Super Admin required' }, 403);
  const admin = adminClient();

  const { data: settings } = await admin.from('welcome_whatsapp_settings').select('enabled,delay_minutes').eq('id', true).maybeSingle();
  if (input.action === 'settings') {
    const { error } = await admin.from('welcome_whatsapp_settings').upsert({ id: true, enabled: input.enabled ?? settings?.enabled ?? false, delay_minutes: input.delay_minutes ?? settings?.delay_minutes ?? 20, updated_by: caller.kind === 'user' ? caller.userId : null, updated_at: new Date().toISOString() });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  // The platform's official number only, with its IDs from server secrets.
  const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
  const cfg = (rows ?? []).map(r => r.config as Record<string, unknown>).filter(c => String(c.display_phone_number ?? c.phone_number ?? '').replace(/\D/g, '') === OFFICIAL)
    .map(c => ({ ...c, waba_id: c.waba_id || Deno.env.get('META_WABA_ID'), phone_number_id: c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') }))
    .find(c => c.waba_id && c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
  if (!cfg) return json({ error: 'פרטי חשבון WhatsApp הרשמי אינם זמינים' }, 503);
  const token = String(cfg.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
  const version = String(cfg.api_version || 'v25.0');
  if (!/^v\d+\.0$/.test(version) || !/^\d+$/.test(String(cfg.waba_id)) || !/^\d+$/.test(String(cfg.phone_number_id))) return json({ error: 'הגדרת WhatsApp הרשמי אינה תקינה' }, 503);
  const call = async (path: string, payload?: unknown) => {
    const res = await fetch(`https://graph.facebook.com/${version}/${path}`, { method: payload ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(20000) });
    const raw = await res.text();
    const data = raw ? JSON.parse(raw) : {};
    if (!res.ok || data.error) throw new Error(data?.error?.message ?? `[${res.status}]`);
    return data;
  };
  const templateStatus = async (): Promise<string> => {
    try {
      const live = await call(`${cfg.waba_id}/message_templates?name=${WELCOME_TEMPLATE_NAME}&fields=name,status,language&limit=20`);
      return live.data?.find((t: { name: string; language: string }) => t.name === WELCOME_TEMPLATE_NAME && t.language === WELCOME_TEMPLATE_LANGUAGE)?.status ?? 'NOT_REGISTERED';
    } catch { return 'UNKNOWN'; }
  };

  if (input.action === 'register') {
    const current = await templateStatus();
    if (current !== 'NOT_REGISTERED') return json({ status: current });
    try {
      const t = await call(`${cfg.waba_id}/message_templates`, { name: WELCOME_TEMPLATE_NAME, language: WELCOME_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'BODY', text: WELCOME_BODY, example: { body_text: [['ישראל']] } }] });
      return json({ status: t.status ?? 'PENDING' });
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'הרישום נכשל' }, 502); }
  }

  const delay = settings?.delay_minutes ?? 20;
  const now = Date.now();
  // New, self registered accounts with a mobile, that never got the welcome or a structured invitation.
  const { data: fresh } = await admin.from('profiles').select('id,full_name,phone,created_at,created_by_super_admin,is_suspended')
    .gte('created_at', new Date(now - 7 * 86400000).toISOString()).lte('created_at', new Date(now - delay * 60000).toISOString())
    .not('phone', 'is', null).order('created_at', { ascending: true }).limit(200);
  const ids = (fresh ?? []).map(p => p.id);
  const [{ data: done }, { data: invited }] = await Promise.all([
    ids.length ? admin.from('welcome_whatsapp_sends').select('user_id').in('user_id', ids) : Promise.resolve({ data: [] }),
    ids.length ? admin.from('admin_broker_onboarding').select('user_id').in('user_id', ids).not('first_invitation_at', 'is', null) : Promise.resolve({ data: [] }),
  ]);
  const skip = new Set([...(done ?? []), ...(invited ?? [])].map((r: { user_id: string }) => r.user_id));
  const candidates = (fresh ?? []).filter(p => !p.created_by_super_admin && !p.is_suspended && !skip.has(p.id) && intlPhone(p.phone));

  if (input.action === 'status') {
    const { count } = await admin.from('welcome_whatsapp_sends').select('user_id', { count: 'exact', head: true }).eq('status', 'sent');
    const { data: recent } = await admin.from('welcome_whatsapp_sends').select('user_id,status,via,error,created_at').order('created_at', { ascending: false }).limit(20);
    return json({ enabled: settings?.enabled ?? false, delay_minutes: delay, template: await templateStatus(), body: WELCOME_BODY, waiting: candidates.length, sent: count ?? 0, recent: recent ?? [] });
  }

  // run
  if (!settings?.enabled) return json({ skipped: 'disabled' });
  if (!candidates.length) return json({ sent: 0 });
  const template = await templateStatus();
  let sent = 0;
  for (const p of candidates.slice(0, 20)) {
    const phone = intlPhone(p.phone)!;
    // An open conversation (the user wrote to Rita on WhatsApp in the last 24 hours) allows the welcome as free text.
    const { data: sessions } = await admin.from('rita_live_sessions').select('id').eq('user_id', p.id).eq('channel', 'whatsapp');
    let open = false;
    if (sessions?.length) {
      const { data: msg } = await admin.from('rita_live_messages').select('id').in('session_id', sessions.map(s => s.id)).eq('role', 'user').gte('created_at', new Date(now - 86400000).toISOString()).limit(1);
      open = !!msg?.length;
    }
    if (!open && template !== 'APPROVED') continue; // waits for Meta approval; tried again on the next run
    const { error: claim } = await admin.from('welcome_whatsapp_sends').insert({ user_id: p.id, status: 'sending', via: open ? 'free_text' : 'template' });
    if (claim) continue; // another run already took it
    const name = firstNameOf(p.full_name);
    try {
      const res = await call(`${cfg.phone_number_id}/messages`, open
        ? { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: welcomeText(name) } }
        : { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: WELCOME_TEMPLATE_NAME, language: { code: WELCOME_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] } });
      await admin.from('welcome_whatsapp_sends').update({ status: 'sent', message_id: res.messages?.[0]?.id ?? null }).eq('user_id', p.id);
      sent++;
    } catch (e) {
      await admin.from('welcome_whatsapp_sends').update({ status: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 500) }).eq('user_id', p.id);
    }
  }
  return json({ sent });
});
