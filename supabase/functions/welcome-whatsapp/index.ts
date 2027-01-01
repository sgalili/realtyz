// welcome-whatsapp
// Sends Rita's welcome message once to every new self registered user: by default from the Super Admin's personal WhatsApp,
// or from TORAFF's official WhatsApp (free text inside the user's open 24 hours, otherwise an approved Meta template).
// Runs from meeting-reminder-cron (every 5 minutes, service call); the Super Admin manages it (status, register, settings).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { contactBlocked, SUPPRESSED_ERROR } from '../_shared/contactSuppression.ts';
import { resolveGreenCreds, safeGreenBase, type GreenCreds } from '../_shared/greenApiCreds.ts';
import { LEGACY_WELCOME_TEMPLATE_NAME, PERSONAL_WELCOME_BODY, WELCOME_BODY, WELCOME_TEMPLATE_LANGUAGE, WELCOME_TEMPLATE_NAME, firstNameOf, intlPhone, personalWelcomeText, welcomeText } from '../_shared/welcomeWhatsApp.ts';

import { FIRST_CONTACT_WHATSAPP_V4, FIRST_CONTACT_V2_BUTTONS, invitationTemplateName } from '../_shared/brokerInvitationTemplate.ts';
import { LOGIN_CTA_LABEL, createTrackedLink, loginLinkLines } from '../_shared/trackedLink.ts';

reportDeployed('welcome-whatsapp', '2027-01-01a');

/** Brokers who said yes and never signed in: an image of Rita with the house, their property count ("12 נכסים" or "נכס אחד") and a tracked login button. */
const ACCOUNT_READY_TEMPLATE = 'toraff_broker_account_ready_v1';
const ACCOUNT_READY_BODY = 'היי {{1}}, כאן ריטה מTORAFF 👋\n\nהחשבון שלך מוכן, וכבר מחכים בו {{2}} שלך.\n\nהכול חינם, בלי מנוי ובלי כרטיס אשראי. נכנסים בלחיצה על הכפתור למטה.';
// One template, three banners: Meta approves it with banner A, and each send attaches the broker's own banner (A/B/C by id).
const ACCOUNT_READY_BANNERS = { A: 'https://toraff.co.il/wa/invite-a.jpg', B: 'https://toraff.co.il/wa/invite-b.jpg', C: 'https://toraff.co.il/wa/invite-c.jpg' } as const;
const ACCOUNT_READY_IMAGE = ACCOUNT_READY_BANNERS.A;
const accountReadyVariant = (id: string): keyof typeof ACCOUNT_READY_BANNERS => (['A', 'B', 'C'] as const)[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 3];
const listingsPhrase = (n: number) => n === 1 ? 'נכס אחד' : n > 1 ? `${n} נכסים` : 'כל הנכסים';
const META_APP_ID = Deno.env.get('META_APP_ID') || '2885631568443536';

/** Rita's general check in template: the name and one line, used on the official number until the welcome template itself is approved. */
const CHECKIN_TEMPLATE = 'toraff_rita_checkin_v1';
const CHECKIN_LINE = 'שמחה שהצטרפת! אני עונה ללקוחות שלך בוואטסאפ, מנטרת קבוצות, מפרסמת לפייסבוק ומתאימה נכסים ללידים. הכי מהיר להתחיל: לכתוב לי כאן "תעלי את הנכסים שלי".';

const schema = z.object({
  action: z.enum(['run', 'kick', 'status', 'register', 'register_reminder', 'settings', 'account_ready', 'account_ready_status', 'register_account_ready', 'click_followup', 'click_followup_status', 'register_click_followup']),
  broker_ids: z.array(z.string().uuid()).max(100).optional(),
  dry_run: z.boolean().optional(),
  enabled: z.boolean().optional(),
  delay_minutes: z.number().int().min(0).max(1440).optional(),
  via: z.enum(['personal', 'official']).optional(),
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
  if (input.action !== 'run' && input.action !== 'kick' && !superAdmin) return json({ error: 'Super Admin required' }, 403);
  if (input.action === 'run' && caller.kind === 'user' && !superAdmin) return json({ error: 'Super Admin required' }, 403);
  const admin = adminClient();

  const { data: settings } = await admin.from('welcome_whatsapp_settings').select('enabled,delay_minutes,via,updated_by').eq('id', true).maybeSingle();
  const via: 'personal' | 'official' = (settings as { via?: string } | null)?.via === 'personal' ? 'personal' : 'official';
  if (input.action === 'settings') {
    const { error } = await admin.from('welcome_whatsapp_settings').upsert({ id: true, enabled: input.enabled ?? settings?.enabled ?? false, delay_minutes: input.delay_minutes ?? settings?.delay_minutes ?? 20, via: input.via ?? via, updated_by: caller.kind === 'user' ? caller.userId : settings?.updated_by ?? null, updated_at: new Date().toISOString() });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  // The platform's official number only, with its IDs from server secrets.
  const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
  const cfg = (rows ?? []).map(r => r.config as Record<string, unknown>).filter(c => String(c.display_phone_number ?? c.phone_number ?? '').replace(/\D/g, '') === OFFICIAL)
    .map(c => ({ ...c, waba_id: c.waba_id || Deno.env.get('META_WABA_ID'), phone_number_id: c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') }))
    .find(c => c.waba_id && c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
  const token = String(cfg?.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
  const version = String(cfg?.api_version || 'v25.0');
  const waReady = !!cfg && /^v\d+\.0$/.test(version) && /^\d+$/.test(String(cfg.waba_id)) && /^\d+$/.test(String(cfg.phone_number_id));
  const call = async (path: string, payload?: unknown) => {
    if (!waReady) throw new Error('פרטי חשבון WhatsApp הרשמי אינם זמינים');
    const res = await fetch(`https://graph.facebook.com/${version}/${path}`, { method: payload ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(20000) });
    const raw = await res.text();
    const data = raw ? JSON.parse(raw) : {};
    if (!res.ok || data.error) throw new Error(data?.error?.message ?? `[${res.status}]`);
    return data;
  };
  const statusOf = async (name: string): Promise<string> => {
    try {
      if (!waReady) return 'UNKNOWN';
      const live = await call(`${cfg!.waba_id}/message_templates?name=${name}&fields=name,status,language&limit=20`);
      return live.data?.find((t: { name: string; language: string }) => t.name === name && t.language === WELCOME_TEMPLATE_LANGUAGE)?.status ?? 'NOT_REGISTERED';
    } catch { return 'UNKNOWN'; }
  };
  // v2 (no green circle emoji) once Meta approves it; until then the approved v1 keeps going out.
  let sendName = WELCOME_TEMPLATE_NAME;
  const templateStatus = async (): Promise<string> => {
    const next = await statusOf(WELCOME_TEMPLATE_NAME);
    if (next === 'APPROVED') { sendName = WELCOME_TEMPLATE_NAME; return next; }
    if (await statusOf(LEGACY_WELCOME_TEMPLATE_NAME) === 'APPROVED') { sendName = LEGACY_WELCOME_TEMPLATE_NAME; return 'APPROVED'; }
    return next;
  };

  // Shared by explicit registration and the existing hourly submission; never sends to a recipient.
  const registerAccountReady = async (): Promise<string> => {
      const current = await statusOf(ACCOUNT_READY_TEMPLATE);
      if (current !== 'NOT_REGISTERED') return current;
      {
        const img = await fetch(ACCOUNT_READY_IMAGE, { signal: AbortSignal.timeout(10000) });
        if (!img.ok) throw new Error(`image [${img.status}]`);
        const bytes = new Uint8Array(await img.arrayBuffer());
        const start = await fetch(`https://graph.facebook.com/${version}/${META_APP_ID}/uploads?file_name=account-ready.jpg&file_length=${bytes.byteLength}&file_type=image/jpeg`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
        const session = await start.json() as { id?: string };
        if (!start.ok || !session.id) throw new Error(`upload start [${start.status}]`);
        const put = await fetch(`https://graph.facebook.com/${version}/${session.id}`, { method: 'POST', headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, body: bytes, signal: AbortSignal.timeout(20000) });
        const done = await put.json() as { h?: string };
        if (!put.ok || !done.h) throw new Error(`upload [${put.status}]`);
        const registered = await call(`${cfg!.waba_id}/message_templates`, { name: ACCOUNT_READY_TEMPLATE, language: 'he', category: 'MARKETING', components: [
          { type: 'HEADER', format: 'IMAGE', example: { header_handle: [done.h] } },
          { type: 'BODY', text: ACCOUNT_READY_BODY, example: { body_text: [['ישראל', '12 נכסים']] } },
          { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'כניסה לחשבון', url: 'https://toraff.co.il/l/{{1}}', example: ['https://toraff.co.il/l/abc123def'] }] },
        ] });
        return String(registered.status ?? 'PENDING');
      }
  };
  if (input.action === 'account_ready_status') return json({ status: await statusOf(ACCOUNT_READY_TEMPLATE) });
  if (input.action === 'register_account_ready') {
    try { return json({ status: await registerAccountReady() }); }
    catch { return json({ error: 'לא ניתן לשלוח את התבנית לאישור כרגע. נסו שוב מאוחר יותר.' }, 502); }
  }

  if (input.action === 'register') {
    const current = await statusOf(WELCOME_TEMPLATE_NAME);
    if (current !== 'NOT_REGISTERED') return json({ status: current });
    try {
      const t = await call(`${cfg!.waba_id}/message_templates`, { name: WELCOME_TEMPLATE_NAME, language: WELCOME_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'BODY', text: WELCOME_BODY, example: { body_text: [['ישראל']] } }] });
      return json({ status: t.status ?? 'PENDING' });
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'הרישום נכשל' }, 502); }
  }

  // Broker 24 hour reminder v2 (sign in, with a tracked login button). Mirrors src/lib/brokerReminderTemplates.ts.
  const REMINDER_V2_BODY = 'היי {{1}}, כאן ריטה מצוות TORAFF. שמתי לב שעוד לא נכנסת לחשבון שפתחנו לך. הנכסים שלך כבר מחכים שם, ונשאר רק להיכנס ולראות. נכנסים בלחיצה למטה.';
  const reminderName = (g: 'male' | 'female') => `toraff_broker_nonresponse_${g}_v2`;
  if (input.action === 'register_reminder') {
    try {
      const out: Record<string, string> = {};
      for (const g of ['male', 'female'] as const) {
        const now = await statusOf(reminderName(g));
        if (now !== 'NOT_REGISTERED') { out[g] = now; continue; }
        const t = await call(`${cfg!.waba_id}/message_templates`, { name: reminderName(g), language: 'he', category: 'MARKETING', components: [
          { type: 'BODY', text: REMINDER_V2_BODY, example: { body_text: [[g === 'female' ? 'ישראלה' : 'ישראל']] } },
          { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'כניסה למערכת', url: 'https://toraff.co.il/l/{{1}}', example: ['https://toraff.co.il/l/abc123def'] }] },
        ] });
        out[g] = t.status ?? 'PENDING';
      }
      return json({ status: out.male, statuses: out });
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'הרישום נכשל' }, 502); }
  }

  // "Your account is ready" to an explicit list of brokers the Super Admin approved: never a broker who signed in,
  // asked to stop, is blocked, or already got it. dry_run returns what would go out (banner, wording) and sends nothing.
  if (input.action === 'account_ready') {
    const ids = [...new Set(input.broker_ids ?? [])];
    if (!ids.length) return json({ error: 'broker_ids required' }, 400);
    const approved = input.dry_run ? 'SKIPPED' : await statusOf(ACCOUNT_READY_TEMPLATE);
    if (!input.dry_run && approved !== 'APPROVED') return json({ error: 'template_not_approved', status: approved }, 409);
    const out: Record<string, unknown>[] = [];
    for (const id of ids) {
      const [{ data: p }, { data: j }, { count: listings }, { count: had }] = await Promise.all([
        admin.from('profiles').select('full_name,phone').eq('id', id).maybeSingle(),
        admin.from('broker_outreach_journeys').select('first_otp_login_at,opted_out_at').eq('broker_id', id).maybeSingle(),
        admin.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', id),
        admin.from('broker_outreach_events').select('id', { count: 'exact', head: true }).eq('broker_id', id).in('kind', ['account_ready_sent', 'first_otp_login', 'opt_out', 'decline_farewell_sent']),
      ]);
      const phone = intlPhone(p?.phone);
      const variant = accountReadyVariant(id);
      const name = firstNameOf(p?.full_name) || 'שוב';
      const count = listingsPhrase(listings ?? 0);
      const text = ACCOUNT_READY_BODY.replace('{{1}}', name).replace('{{2}}', count);
      if (!phone || j?.first_otp_login_at || j?.opted_out_at || (had ?? 0) > 0 || await contactBlocked(admin, phone, { userId: id })) { out.push({ id, skipped: true }); continue; }
      if (input.dry_run) { out.push({ id, variant, text }); continue; }
      try {
        const code = (await createTrackedLink(admin as never, { path: '/auth', source: `account_ready_${variant}`, userId: id })).split('/l/')[1] ?? '';
        if (!code) throw new Error('login link');
        const sent = await call(`${cfg!.phone_number_id}/messages`, { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: ACCOUNT_READY_TEMPLATE, language: { code: 'he' }, components: [
          { type: 'header', parameters: [{ type: 'image', image: { link: ACCOUNT_READY_BANNERS[variant] } }] },
          { type: 'body', parameters: [{ type: 'text', text: name }, { type: 'text', text: count }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ] } });
        const messageId = String(sent?.messages?.[0]?.id ?? '');
        if (!messageId) throw new Error('no message id');
        await admin.from('broker_outreach_events').insert({ broker_id: id, workspace_owner_id: id, event_key: `account_ready_sent:${id}`, kind: 'account_ready_sent', detail: { variant, message_id: messageId, listings: listings ?? 0 } });
        const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: text, _external_id: messageId, _kind: 'reminder' });
        if (logError) console.error('[account-ready] transcript', logError.message);
        out.push({ id, variant, sent: true });
      } catch (e) { out.push({ id, variant, error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }); }
    }
    return json({ results: out, sent: out.filter(r => r.sent).length, skipped: out.filter(r => r.skipped).length });
  }

  // Brokers who opened the login link and did not finish: one short help message, the phone already filled in on the page.
  // Never within 20 hours of another message from us, never twice, never to someone who signed in, asked to stop or is blocked.
  const CLICK_FOLLOWUP_TEMPLATE = 'toraff_broker_login_help_v1';
  const CLICK_FOLLOWUP_BODY = 'היי {{1}}, כאן ריטה מTORAFF 🙂\n\nראיתי שפתחת את הקישור לחשבון שלך, אבל הכניסה לא הושלמה.\n\nהמספר שלך כבר ממולא בעמוד: לוחצים על הכפתור, מאשרים, והודעת הכניסה מגיעה לכאן בוואטסאפ.\n\nאם משהו נתקע, אפשר לכתוב לי כאן ואעזור.';
  if (input.action === 'click_followup_status') return json({ status: await statusOf(CLICK_FOLLOWUP_TEMPLATE) });
  if (input.action === 'register_click_followup') {
    try {
      const now = await statusOf(CLICK_FOLLOWUP_TEMPLATE);
      if (now !== 'NOT_REGISTERED') return json({ status: now });
      const t = await call(`${cfg!.waba_id}/message_templates`, { name: CLICK_FOLLOWUP_TEMPLATE, language: 'he', category: 'UTILITY', components: [
        { type: 'BODY', text: CLICK_FOLLOWUP_BODY, example: { body_text: [['ישראל']] } },
        { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'כניסה לחשבון', url: 'https://toraff.co.il/l/{{1}}', example: ['https://toraff.co.il/l/abc123def'] }] },
      ] });
      return json({ status: String(t.status ?? 'PENDING') });
    } catch { return json({ error: 'לא ניתן לשלוח את התבנית לאישור כרגע. נסו שוב מאוחר יותר.' }, 502); }
  }
  if (input.action === 'click_followup') {
    const ids = [...new Set(input.broker_ids ?? [])];
    if (!ids.length) return json({ error: 'broker_ids required' }, 400);
    const approved = input.dry_run ? 'SKIPPED' : await statusOf(CLICK_FOLLOWUP_TEMPLATE);
    if (!input.dry_run && approved !== 'APPROVED') return json({ error: 'template_not_approved', status: approved }, 409);
    const recent = new Date(Date.now() - 20 * 3600_000).toISOString();
    const out: Record<string, unknown>[] = [];
    for (const id of ids) {
      const [{ data: p }, { data: j }, { count: stop }, { count: fresh }] = await Promise.all([
        admin.from('profiles').select('full_name,phone').eq('id', id).maybeSingle(),
        admin.from('broker_outreach_journeys').select('first_otp_login_at,opted_out_at').eq('broker_id', id).maybeSingle(),
        admin.from('broker_outreach_events').select('id', { count: 'exact', head: true }).eq('broker_id', id).in('kind', ['click_followup_sent', 'first_otp_login', 'opt_out', 'decline_farewell_sent', 'login_link_declined']),
        admin.from('broker_outreach_events').select('id', { count: 'exact', head: true }).eq('broker_id', id).gte('created_at', recent).in('kind', ['account_ready_sent', 'login_link_reminder_sent', 'day2_value_sent', 'login_link_accepted']),
      ]);
      const phone = intlPhone(p?.phone);
      const name = firstNameOf(p?.full_name) || 'שוב';
      const text = CLICK_FOLLOWUP_BODY.replace('{{1}}', name);
      if (!phone || j?.first_otp_login_at || j?.opted_out_at || (stop ?? 0) > 0 || (fresh ?? 0) > 0 || await contactBlocked(admin, phone, { userId: id })) { out.push({ id, skipped: true }); continue; }
      if (input.dry_run) { out.push({ id, text }); continue; }
      try {
        const local = `0${phone.slice(3)}`;
        const code = (await createTrackedLink(admin as never, { path: `/auth?phone=${encodeURIComponent(local)}`, source: 'click_followup', userId: id })).split('/l/')[1] ?? '';
        if (!code) throw new Error('login link');
        const sent = await call(`${cfg!.phone_number_id}/messages`, { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: CLICK_FOLLOWUP_TEMPLATE, language: { code: 'he' }, components: [
          { type: 'body', parameters: [{ type: 'text', text: name }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ] } });
        const messageId = String(sent?.messages?.[0]?.id ?? '');
        if (!messageId) throw new Error('no message id');
        await admin.from('broker_outreach_events').insert({ broker_id: id, workspace_owner_id: id, event_key: `click_followup_sent:${id}`, kind: 'click_followup_sent', detail: { message_id: messageId } });
        const { error: logError } = await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: text, _external_id: messageId, _kind: 'reminder' });
        if (logError) console.error('[click-followup] transcript', logError.message);
        out.push({ id, sent: true });
      } catch (e) { out.push({ id, error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }); }
    }
    return json({ results: out, sent: out.filter(r => r.sent).length, skipped: out.filter(r => r.skipped).length });
  }

  // On the official number: the welcome template once Meta approves it, until then Rita's approved check in template.
  const checkinApproved = async (): Promise<boolean> => {
    if (!waReady) return false;
    try {
      const live = await call(`${cfg!.waba_id}/message_templates?name=${CHECKIN_TEMPLATE}&fields=name,status,language&limit=20`);
      return live.data?.some((t: { name: string; language: string; status: string }) => t.name === CHECKIN_TEMPLATE && t.language === 'he' && t.status === 'APPROVED') ?? false;
    } catch { return false; }
  };
  // The personal line: the Super Admin who set it up, or any Super Admin with a connected personal WhatsApp.
  const personalCreds = async (by: string | null): Promise<GreenCreds | null> => {
    const own = by ? await resolveGreenCreds(admin, by) : null;
    if (own) return own;
    const { data: admins } = await admin.from('user_roles').select('user_id').eq('role', 'super_admin').limit(10);
    for (const a of admins ?? []) { const c = await resolveGreenCreds(admin, String(a.user_id)); if (c) return c; }
    return null;
  };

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
    const [template, checkin, green, next, reminder] = await Promise.all([templateStatus(), checkinApproved(), personalCreds(caller.kind === 'user' ? caller.userId : null), statusOf(WELCOME_TEMPLATE_NAME), statusOf(reminderName('male'))]);
    // What goes out on the official number now: only an approved template, never one still waiting for Meta.
    const official = template === 'APPROVED' ? { kind: 'welcome', body: WELCOME_BODY } : checkin ? { kind: 'checkin', body: `היי {{1}}, כאן ריטה מצוות TORAFF.\n\n${CHECKIN_LINE}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.` } : null;
    return json({ enabled: settings?.enabled ?? false, delay_minutes: delay, via, personal_ready: !!green, official, template, next_template: next, reminder_template: reminder, body: PERSONAL_WELCOME_BODY, waiting: candidates.length, sent: count ?? 0, recent: recent ?? [] });
  }

  // kick: the new user's own app asks right after signing up, so a welcome set to "immediately" or "one minute" does not
  // wait for the five minute run. Only the caller is handled; the claim row keeps it to one send against the cron run.
  if (input.action === 'kick') {
    if (caller.kind !== 'user') return json({ error: 'User required' }, 403);
    if (!settings?.enabled || delay > 1) return json({ done: true });
    const { data: me } = await admin.from('profiles').select('created_at').eq('id', caller.userId).maybeSingle();
    if (!me || now - new Date(String(me.created_at)).getTime() > 15 * 60000) return json({ done: true });
    const { data: had } = await admin.from('welcome_whatsapp_sends').select('user_id').eq('user_id', caller.userId).maybeSingle();
    if (had) return json({ done: true });
  }
  const targets = input.action === 'kick' ? candidates.filter(p => p.id === (caller.kind === 'user' ? caller.userId : '')) : candidates;

  // Once an hour the scheduled run submits to Meta any of our new templates that was never sent for approval,
  // so nothing waits on a button press: the welcome v2 and the broker reminder v2 (male and female).
  if (input.action === 'run' && caller.kind !== 'user' && waReady && new Date().getUTCMinutes() < 5) {
    const submit = async (name: string, body: Record<string, unknown>) => { try { if (await statusOf(name) === 'NOT_REGISTERED') await call(`${cfg!.waba_id}/message_templates`, { name, ...body }); } catch (e) { console.error('auto submit', name, e); } };
    await submit(WELCOME_TEMPLATE_NAME, { language: WELCOME_TEMPLATE_LANGUAGE, category: 'MARKETING', components: [{ type: 'BODY', text: WELCOME_BODY, example: { body_text: [['ישראל']] } }] });
    try { await registerAccountReady(); } catch (e) { console.error('auto submit', ACCOUNT_READY_TEMPLATE, e instanceof Error ? e.message : e); }
    // The personal first invitation (the broker's listing count, banner A as the example) is submitted here too, so it is
    // approved before the next sending window. Its name must match admin-broker-invitation's v4 name exactly.
    try {
      const v4Name = await invitationTemplateName(`${FIRST_CONTACT_WHATSAPP_V4}|${FIRST_CONTACT_V2_BUTTONS.join('|')}|img:/wa/invite-a.jpg`);
      if (await statusOf(v4Name) === 'NOT_REGISTERED') {
        const img = await fetch(ACCOUNT_READY_BANNERS.A, { signal: AbortSignal.timeout(10000) });
        if (!img.ok) throw new Error(`image [${img.status}]`);
        const bytes = new Uint8Array(await img.arrayBuffer());
        const start = await fetch(`https://graph.facebook.com/${version}/${META_APP_ID}/uploads?file_name=invite.jpg&file_length=${bytes.byteLength}&file_type=image/jpeg`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
        const session = await start.json() as { id?: string };
        if (!start.ok || !session.id) throw new Error(`upload start [${start.status}]`);
        const put = await fetch(`https://graph.facebook.com/${version}/${session.id}`, { method: 'POST', headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, body: bytes, signal: AbortSignal.timeout(20000) });
        const done = await put.json() as { h?: string };
        if (!put.ok || !done.h) throw new Error(`upload [${put.status}]`);
        await call(`${cfg!.waba_id}/message_templates`, { name: v4Name, language: 'he', category: 'MARKETING', components: [
          { type: 'HEADER', format: 'IMAGE', example: { header_handle: [done.h] } },
          { type: 'BODY', text: FIRST_CONTACT_WHATSAPP_V4, example: { body_text: [['ישראל', 'הרצל 10, תל אביב', '12 הנכסים שלך']] } },
          { type: 'BUTTONS', buttons: FIRST_CONTACT_V2_BUTTONS.map(t => ({ type: 'QUICK_REPLY', text: t })) },
        ] });
      }
    } catch (e) { console.error('auto submit invitation v4', e instanceof Error ? e.message : e); }
    for (const g of ['male', 'female'] as const) await submit(reminderName(g), { language: 'he', category: 'MARKETING', components: [
      { type: 'BODY', text: REMINDER_V2_BODY, example: { body_text: [[g === 'female' ? 'ישראלה' : 'ישראל']] } },
      { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'כניסה למערכת', url: 'https://toraff.co.il/l/{{1}}', example: ['https://toraff.co.il/l/abc123def'] }] },
    ] });
  }

  // run
  if (!settings?.enabled) return json({ skipped: 'disabled' });
  if (!targets.length) return json({ sent: 0 });
  const green = via === 'personal' ? await personalCreds(settings?.updated_by ?? null) : null;
  if (via === 'personal' && !green) return json({ skipped: 'no_personal_whatsapp' });
  const template = via === 'official' ? await templateStatus() : 'UNKNOWN';
  const checkin = via === 'official' && template !== 'APPROVED' ? await checkinApproved() : false;
  let sent = 0;
  for (const p of targets.slice(0, 20)) {
    const phone = intlPhone(p.phone)!;
    const name = firstNameOf(p.full_name);
    if (await contactBlocked(admin, phone, { userId: p.id })) continue;
    if (green) {
      // From the Super Admin's personal WhatsApp: Rita's full welcome as a regular message.
      const { error: claimed } = await admin.from('welcome_whatsapp_sends').insert({ user_id: p.id, status: 'sending', via: 'personal' });
      if (claimed) continue;
      try {
        const res = await fetch(`${safeGreenBase(green.api_url)}/waInstance${green.instance_id}/sendMessage/${green.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ chatId: `${phone}@c.us`, message: `${personalWelcomeText(name)}\n\n${loginLinkLines(await createTrackedLink(admin, { path: '/auth', source: 'welcome_personal', userId: p.id }))}` }), signal: AbortSignal.timeout(20000) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.idMessage) throw new Error(`[${res.status}] שליחה מהוואטסאפ האישי נכשלה`);
        await admin.from('welcome_whatsapp_sends').update({ status: 'sent', message_id: String(data.idMessage) }).eq('user_id', p.id);
        sent++;
      } catch (e) {
        await admin.from('welcome_whatsapp_sends').update({ status: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 500) }).eq('user_id', p.id);
      }
      continue;
    }
    if (!waReady) break;
    // An open conversation (the user wrote to Rita on WhatsApp in the last 24 hours) allows the welcome as free text.
    const { data: sessions } = await admin.from('rita_live_sessions').select('id').eq('user_id', p.id).eq('channel', 'whatsapp');
    let open = false;
    if (sessions?.length) {
      const { data: msg } = await admin.from('rita_live_messages').select('id').in('session_id', sessions.map(s => s.id)).eq('role', 'user').gte('created_at', new Date(now - 86400000).toISOString()).limit(1);
      open = !!msg?.length;
    }
    if (!open && template !== 'APPROVED' && !checkin) continue; // no approved template yet; tried again on the next run
    const { error: claim } = await admin.from('welcome_whatsapp_sends').insert({ user_id: p.id, status: 'sending', via: open ? 'free_text' : 'template' });
    if (claim) continue; // another run already took it
    try {
      // Inside the open 24 hours: the welcome with a tracked login button under it.
      const login = open ? await createTrackedLink(admin, { path: '/auth', source: 'welcome_free', userId: p.id }) : '';
      const res = await call(`${cfg!.phone_number_id}/messages`, open
        ? { messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'cta_url', body: { text: welcomeText(name) }, action: { name: 'cta_url', parameters: { display_text: LOGIN_CTA_LABEL, url: login } } } }
        : template === 'APPROVED'
          ? { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: sendName, language: { code: WELCOME_TEMPLATE_LANGUAGE }, components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] } }
          : { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: CHECKIN_TEMPLATE, language: { code: 'he' }, components: [{ type: 'body', parameters: [{ type: 'text', text: name }, { type: 'text', text: CHECKIN_LINE }] }] } });
      await admin.from('welcome_whatsapp_sends').update({ status: 'sent', message_id: res.messages?.[0]?.id ?? null }).eq('user_id', p.id);
      sent++;
    } catch (e) {
      await admin.from('welcome_whatsapp_sends').update({ status: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 500) }).eq('user_id', p.id);
    }
  }
  return json({ sent });
});
