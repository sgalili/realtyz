// Super Admin: Rita reaches out to chosen users, each with a short personal message that fits where they are
// (new, active, dormant, stuck) and what they did so far. It lands in every place the user meets Rita:
// the Rita chat inside TORAFF, and WhatsApp from the official number (free text inside 24 hours of their
// last message to Rita, otherwise the approved check in template with the personal line as its variable).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { firstNameOf, intlPhone } from '../_shared/welcomeWhatsApp.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { contactBlocked, SUPPRESSED_ERROR } from '../_shared/contactSuppression.ts';
import { resolveGreenCreds, safeGreenBase, type GreenCreds } from '../_shared/greenApiCreds.ts';
import { LOGIN_CTA_LABEL, LOGIN_CUE, createTrackedLink, loginLinkLines } from '../_shared/trackedLink.ts';
reportDeployed('rita-engage', '2026-12-20d');

const OFFICIAL = '972537983832';
// A personal WhatsApp number that sends many messages in a burst gets blocked: a few go now, a short random pause between
// each, and the rest wait in the queue, spread through the day (9:00 to 20:00 Israel time) under a daily cap per number.
const PERSONAL_NOW = 3;
const PERSONAL_PER_RUN = 4;
const PERSONAL_DAILY_CAP = 80;
const PERSONAL_GAP_MS: [number, number] = [70_000, 160_000];
const PERSONAL_HOURS: [number, number] = [9, 20];
const pause = (min: number, max: number) => new Promise(r => setTimeout(r, min + Math.random() * (max - min)));
function israelClock(t: number) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}
/** The next moment inside sending hours, at or after t. */
function inHours(t: number) {
  const { hour, minute } = israelClock(t);
  if (hour >= PERSONAL_HOURS[0] && hour < PERSONAL_HOURS[1]) return t;
  const hoursAhead = hour < PERSONAL_HOURS[0] ? PERSONAL_HOURS[0] - hour : 24 - hour + PERSONAL_HOURS[0];
  return t + hoursAhead * 3600_000 - minute * 60_000 + Math.random() * 600_000;
}
const WELCOME_CREDITS = 20;
const DAILY_CREDITS = 5;
export const CHECKIN_TEMPLATE = 'toraff_rita_checkin_v1';
const CHECKIN_BODY = 'היי {{1}}, כאן ריטה מצוות TORAFF.\n\n{{2}}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.';
// The same check in, in the name of a person from the team (the Super Admin), from the official TORAFF number.
export const TEAM_TEMPLATE = 'toraff_team_checkin_v1';
const TEAM_BODY = 'היי {{1}}, כאן {{2}} מצוות TORAFF.\n\n{{3}}\n\nאפשר לענות לי כאן בכל שאלה.';
const TEMPLATE_DEF: Record<string, { body: string; example: string[] }> = {
  [CHECKIN_TEMPLATE]: { body: CHECKIN_BODY, example: ['ישראל', 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.'] },
  [TEAM_TEMPLATE]: { body: TEAM_BODY, example: ['ישראל', 'שי', 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.'] },
};
const STATUS_HE: Record<string, string> = { new: 'נרשם לאחרונה ועוד לא ביצע פעולה', active: 'פעיל במערכת', dormant: 'היה פעיל ונעלם', stuck: 'נרשם מזמן ועוד לא התחיל' };

const Item = z.object({ user_id: z.string().uuid(), status: z.string().max(20).optional(), facts: z.string().max(600).optional(), text: z.string().max(700).optional() });
const schema = z.object({
  action: z.enum(['status', 'register', 'preview', 'send', 'schedule', 'scheduled', 'cancel', 'run_due']),
  items: z.array(Item).max(30).optional(),
  send_at: z.string().datetime({ offset: true }).optional(),
  ids: z.array(z.string().uuid()).max(200).optional(),
  // personal: from the Super Admin's own connected WhatsApp (the default); official: Rita's number with an approved template.
  via: z.enum(['personal', 'official']).optional(),
  template: z.string().max(120).optional(),
  // On the official number: in Rita's name (her template) or in the sender's own name (the team template).
  as_who: z.enum(['rita', 'self']).optional(),
  sender: z.string().max(40).optional(),
});
// Friendly Hebrew names for the official templates Rita uses; any other approved template is named by its opening words.
const TEMPLATE_HE: Record<string, string> = { [CHECKIN_TEMPLATE]: 'בדיקה אישית מריטה' };
type Tpl = { name: string; label: string; body: string; vars: number };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').replace(/ {4,}/g, ' ').replace(/[\u2013\u2014]/g, ',').trim();
// A WhatsApp message keeps its paragraphs (one empty line between them), *bold* and emoji; Meta template values get oneLine.
const tidy = (s: string) => s.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/(?<!\n)\n(?!\n)/g, '\n\n').replace(/ {2,}/g, ' ').replace(/[\u2013\u2014]/g, ',').trim();

async function personalLine(p: { full_name: string | null; gender: string | null }, status: string, facts: string): Promise<string> {
  const female = p.gender === 'female';
  const key = Deno.env.get('LOVABLE_API_KEY');
  const fallback: Record<string, string> = {
    new: female ? 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.' : 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.',
    active: 'כיף לראות אותך פעיל. יש לי כלי שיחסוך לך זמן השבוע, רוצה שאראה לך?',
    dormant: 'מזמן לא דיברנו. בינתיים הוספנו כלים חדשים שמביאים לקוחות לבד, אשמח להראות לך.',
    stuck: 'שמתי לב שעוד לא התחלנו לעבוד יחד. אפשר להתחיל בדקה: שלח לי נכס אחד ואני כבר אדאג לשאר.',
  };
  // The payment model, said the same way to everyone: free system, no subscription, pay only for actual activity.
  const giftLine = `\n\n🎁 המערכת *ללא מנוי חודשי וללא התחייבות*, משלמים רק על פעולות שמבצעים בפועל, ומחכים לך *${WELCOME_CREDITS} קרדיטים מתנה* ועוד ${DAILY_CREDITS} קרדיטים בונוס בכל יום.`;
  if (!key) return (fallback[status] ?? fallback.new) + giftLine;
  const prompt = `את ריטה, העוזרת האישית של מתווכי הנדל"ן במערכת TORAFF, המערכת היחידה בישראל שנבנתה רק למתווכים.
כתבי הודעה קצרה בעברית (עד 520 תווים) למשתמש ${firstNameOf(p.full_name) || ''}, בפנייה ב${female ? 'לשון נקבה' : 'לשון זכר'}.
מצבו: ${STATUS_HE[status] ?? status}. מה ידוע עליו: ${facts || 'אין פרטים נוספים'}.
המטרה: להניע אותו לפעולה אחת קונקרטית שמתאימה בדיוק למצבו (למשל להעלות נכס ראשון, לפרסם נכס ברשתות ובוואטסאפ, לייבא לקוחות, להפעיל אותי שאענה ללקוחות שלו, לחפש קונים לנכס). להישמע אנושית, חמה, קצרה וברורה, בלי לחץ.
חובה להבהיר את מודל התשלום בקצרה: המערכת ללא מנוי חודשי וללא התחייבות, משלמים רק על פעולות שמבצעים בפועל, ומחכים לו ${WELCOME_CREDITS} קרדיטים מתנה לתחילת העבודה ועוד ${DAILY_CREDITS} קרדיטים בונוס בכל יום. אל תציייני מספר קרדיטים אחר.
אפשר להזכיר שהוואטסאפ הרשמי כבר מחובר ועומד לרשותו לקמפיינים המוניים ולאוטומציות שחוסכות המון עבודה, ושאני מוכנה לנהל לו את המשרד בשמו או בשמי, באוטומציה מלאה או חצי אוטומטית שבה הוא מאשר כל הודעה לפני שהיא יוצאת, כך שיש לו שליטה מלאה.
אם הוואטסאפ האישי שלו לא מחובר, אפשר לעודד אותו לחבר ולספר בקצרה מה זה פותח: ניטור מילות מפתח בקבוצות ומענה אוטומטי, כתיבת הודעות להפצה בקבוצות ומענה ללקוחות בשמו או בשמי. אל תזכירי ימי ניסיון, מחיר או מנוי של הוואטסאפ האישי.
עיצוב להודעת וואטסאפ מקצועית ונעימה לקריאה: שתיים או שלוש פסקאות קצרות, עם שורה ריקה בין פסקה לפסקה. אפשר להדגיש 2 עד 3 מילות מפתח חשובות בכוכביות בסגנון וואטסאפ, למשל *25 קרדיטים מתנה*. אפשר אימוג'י אחד בתחילת פסקה רק כשהוא באמת מדגיש משהו חשוב (למשל 🎁 למתנה), לא יותר משניים בכל ההודעה.
בלי פתיח ובלי שם (הם כבר בהודעה), בלי מקפים, בלי להמציא מספרים. החזירי רק את גוף ההודעה.`;
  try {
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'google/gemini-2.5-flash', messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(20000),
    });
    if (res.ok) { const t = tidy(String((await res.json())?.choices?.[0]?.message?.content ?? '')); if (t) return t.slice(0, 700); }
  } catch (e) { console.error('[rita-engage] ai failed', e); }
  return (fallback[status] ?? fallback.new) + giftLine;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const caller = await requireCaller(req, ['service', 'cron', 'user']);
  if (caller instanceof Response) return caller;
  let parsed;
  try { parsed = schema.safeParse(await req.json()); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const { action } = parsed.data;
  const via = parsed.data.via ?? 'personal';
  let items = parsed.data.items ?? [];
  // The scheduler (cron) may only deliver what a Super Admin already approved and scheduled.
  if (caller.kind !== 'user' ? action !== 'run_due' : !(await isSuperAdmin(caller.userId))) return json({ error: 'Super Admin required' }, 403);
  const admin = adminClient();
  const callerId = caller.kind === 'user' ? caller.userId : null;

  // Scheduled invites: the approved exact lines wait for their day and hour.
  if (action === 'schedule') {
    const at = parsed.data.send_at ? Date.parse(parsed.data.send_at) : NaN;
    if (!Number.isFinite(at) || at < Date.now() - 60000) return json({ error: 'יש לבחור מועד עתידי' }, 400);
    const rows = items.filter(i => oneLine(i.text ?? '')).map(i => ({ user_id: i.user_id, text: tidy(i.text ?? ''), send_at: new Date(at).toISOString(), created_by: callerId, via, template: parsed.data.template ?? null }));
    const { error } = await admin.from('rita_scheduled_invites').insert(rows);
    if (error) return json({ error: error.message }, 500);
    return json({ scheduled: rows.length, send_at: new Date(at).toISOString() });
  }
  if (action === 'scheduled') {
    const { data } = await admin.from('rita_scheduled_invites').select('id,user_id,text,send_at,status,created_at').in('status', ['pending', 'processing']).order('send_at').limit(200);
    const ids = [...new Set((data ?? []).map(r => r.user_id as string))];
    const { data: names } = ids.length ? await admin.from('profiles').select('id,full_name').in('id', ids) : { data: [] };
    const nameOf = new Map((names ?? []).map(n => [n.id as string, n.full_name as string | null]));
    return json({ items: (data ?? []).map(r => ({ ...r, name: nameOf.get(r.user_id as string) ?? '' })) });
  }
  if (action === 'cancel') {
    const { data } = await admin.from('rita_scheduled_invites').update({ status: 'cancelled' }).in('id', parsed.data.ids ?? []).eq('status', 'pending').select('id');
    return json({ cancelled: data?.length ?? 0 });
  }
  let due: { id: string; user_id: string; created_by: string | null; via?: string | null; template?: string | null }[] = [];
  if (action === 'run_due') {
    const { data: readyAll } = await admin.from('rita_scheduled_invites').select('id,via').eq('status', 'pending').lte('send_at', new Date().toISOString()).order('send_at').limit(60);
    let personalTaken = 0;
    const ready = (readyAll ?? []).filter(r => r.via !== 'personal' || ++personalTaken <= PERSONAL_PER_RUN).slice(0, 30);
    if (!ready.length) return json({ sent: 0 });
    const { data: claimed } = await admin.from('rita_scheduled_invites').update({ status: 'processing' }).in('id', ready.map(r => r.id)).eq('status', 'pending').select('id,user_id,text,created_by,via,template');
    due = (claimed ?? []) as typeof due;
    if (!due.length) return json({ sent: 0 });
    items = (claimed ?? []).map(r => ({ user_id: r.user_id as string, text: r.text as string }));
  }

  const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
  const cfg = (rows ?? []).map(r => r.config as Record<string, unknown>).filter(c => String(c.display_phone_number ?? c.phone_number ?? '').replace(/\D/g, '') === OFFICIAL)
    .map(c => ({ ...c, waba_id: c.waba_id || Deno.env.get('META_WABA_ID'), phone_number_id: c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') }))
    .find(c => c.waba_id && c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
  const token = String(cfg?.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
  const version = String(cfg?.api_version || 'v25.0');
  const waReady = !!cfg && /^v\d+\.0$/.test(version) && /^\d+$/.test(String(cfg.waba_id)) && /^\d+$/.test(String(cfg.phone_number_id));
  const call = async (path: string, payload?: unknown) => {
    const res = await fetch(`https://graph.facebook.com/${version}/${path}`, { method: payload ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(20000) });
    const raw = await res.text(); const data = raw ? JSON.parse(raw) : {};
    if (!res.ok || data.error) throw new Error(data?.error?.message ?? `[${res.status}]`);
    return data;
  };
  const templateInfo = async (name: string): Promise<{ status: string; id?: string }> => {
    if (!waReady) return { status: 'UNKNOWN' };
    try {
      const live = await call(`${cfg!.waba_id}/message_templates?name=${name}&fields=id,name,status,language&limit=20`);
      const t = live.data?.find((x: { name: string; language: string }) => x.name === name && x.language === 'he');
      return t ? { status: String(t.status), id: String(t.id) } : { status: 'NOT_REGISTERED' };
    } catch { return { status: 'UNKNOWN' }; }
  };
  const templateStatus = async (name = CHECKIN_TEMPLATE): Promise<string> => (await templateInfo(name)).status;
  // Submit to Meta: a new template, or a rejected one edited and sent again for review.
  const submit = async (name: string): Promise<string> => {
    const info = await templateInfo(name);
    const def = TEMPLATE_DEF[name];
    const components = [{ type: 'BODY', text: def.body, example: { body_text: [def.example] } }];
    if (info.status === 'NOT_REGISTERED') return String((await call(`${cfg!.waba_id}/message_templates`, { name, language: 'he', category: 'MARKETING', components })).status ?? 'PENDING');
    if ((info.status === 'REJECTED' || info.status === 'PAUSED') && info.id) { await call(info.id, { components }); return 'PENDING'; }
    return info.status;
  };

  // Approved Hebrew templates that can carry this invitation: plain text, at most the name and the personal line.
  const approvedTemplates = async (): Promise<Tpl[]> => {
    if (!waReady) return [];
    try {
      const live = await call(`${cfg!.waba_id}/message_templates?status=APPROVED&fields=name,status,language,category,components&limit=200`);
      const out: Tpl[] = [];
      for (const t of (live.data ?? []) as { name: string; status: string; language: string; category: string; components: { type: string; format?: string; text?: string; buttons?: { url?: string }[] }[] }[]) {
        if (t.status !== 'APPROVED' || !t.language.startsWith('he') || t.category === 'AUTHENTICATION') continue;
        const body = t.components.find(c => c.type === 'BODY')?.text ?? '';
        const header = t.components.find(c => c.type === 'HEADER');
        const urlVar = t.components.some(c => c.type === 'BUTTONS' && (c.buttons ?? []).some(b => /\{\{/.test(b.url ?? '')));
        if (!body || (header && (header.format !== 'TEXT' || /\{\{/.test(header.text ?? ''))) || urlVar) continue;
        const vars = new Set(body.match(/\{\{\d+\}\}/g) ?? []).size;
        if (vars > 2) continue;
        out.push({ name: t.name, body, vars, label: TEMPLATE_HE[t.name] ?? body.replace(/\{\{\d+\}\}/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) });
      }
      return out.sort((a, b) => Number(b.name === CHECKIN_TEMPLATE) - Number(a.name === CHECKIN_TEMPLATE) || b.vars - a.vars);
    } catch { return []; }
  };
  // The personal WhatsApp: the sender's own connected line, otherwise another Super Admin's (the platform's).
  const personalCreds = async (by: string | null): Promise<GreenCreds | null> => {
    const own = by ? await resolveGreenCreds(admin, by) : null;
    if (own) return own;
    const { data: admins } = await admin.from('user_roles').select('user_id').eq('role', 'super_admin').limit(10);
    for (const a of admins ?? []) { const c = await resolveGreenCreds(admin, String(a.user_id)); if (c) return c; }
    return null;
  };
  const sendPersonal = async (creds: GreenCreds, phone: string, message: string) => {
    const res = await fetch(`${safeGreenBase(creds.api_url)}/waInstance${creds.instance_id}/sendMessage/${creds.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ chatId: `${phone}@c.us`, message }), signal: AbortSignal.timeout(20000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.idMessage) throw new Error(`[${res.status}] שליחה מהוואטסאפ האישי נכשלה`);
    return String(data.idMessage);
  };

  // Every approved Hebrew template that can carry the message goes back too, so the screen can always send right away.
  if (action === 'status') { const [template, team, approved] = await Promise.all([templateStatus(CHECKIN_TEMPLATE), templateStatus(TEAM_TEMPLATE), approvedTemplates()]); return json({ template, team, body: CHECKIN_BODY, team_body: TEAM_BODY, approved: approved.map(t => ({ name: t.name, label: t.label, body: t.body, vars: t.vars })) }); }
  // Both check in templates (Rita's and the team's): any that is missing or was rejected goes to Meta for review.
  if (action === 'register') {
    if (!waReady) return json({ error: 'פרטי חשבון WhatsApp הרשמי אינם זמינים' }, 503);
    try {
      const status = await submit(CHECKIN_TEMPLATE);
      const team = await submit(TEAM_TEMPLATE);
      return json({ status, template: status, team });
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'הרישום נכשל' }, 502); }
  }

  const ids = items.map(i => i.user_id);
  const { data: profiles } = await admin.from('profiles').select('id,full_name,gender,phone,is_suspended').in('id', ids);
  const byId = new Map((profiles ?? []).map(p => [p.id, p]));
  // Whoever answered "no" or asked for removal gets no reminder, from any screen or schedule.
  const [{ data: optedJ }, { data: optedE }] = await Promise.all([
    admin.from('broker_outreach_journeys').select('broker_id').in('broker_id', ids).not('opted_out_at', 'is', null),
    admin.from('broker_outreach_events').select('broker_id').in('broker_id', ids).eq('kind', 'opt_out').is('detail->>lifted_at', null),
  ]);
  const declined = new Set([...(optedJ ?? []), ...(optedE ?? [])].map(r => r.broker_id as string));
  // Who wrote to Rita on WhatsApp in the last 24 hours (free text is allowed only then), and their WhatsApp session.
  const { data: sessions } = await admin.from('rita_live_sessions').select('id,user_id').in('user_id', ids).eq('channel', 'whatsapp');
  const sessionOf = new Map((sessions ?? []).map(s => [s.user_id as string, s.id as string]));
  const open = new Set<string>();
  if (sessions?.length) {
    const { data: recent } = await admin.from('rita_live_messages').select('session_id').in('session_id', sessions.map(s => s.id)).eq('role', 'user').gte('created_at', new Date(Date.now() - 86400000).toISOString());
    const userOf = new Map((sessions ?? []).map(s => [s.id as string, s.user_id as string]));
    for (const r of recent ?? []) { const u = userOf.get(r.session_id as string); if (u) open.add(u); }
  }
  const template = await templateStatus();
  const templates = await approvedTemplates();
  const teamApproved = via === 'official' && parsed.data.as_who === 'self' ? (await templateStatus(TEAM_TEMPLATE)) === 'APPROVED' : false;
  const pickTemplate = (name?: string | null) => templates.find(t => t.name === name) ?? templates[0] ?? null;
  const personalByCaller = new Map<string, GreenCreds | null>();
  const credsFor = async (by: string | null) => { const k = by ?? ''; if (!personalByCaller.has(k)) personalByCaller.set(k, await personalCreds(by)); return personalByCaller.get(k) ?? null; };
  const waMode = (id: string, channel: string, personalReady: boolean, tpl: Tpl | null) => {
    const p = byId.get(id); if (!p || !intlPhone(p.phone)) return 'no_phone';
    if (channel === 'personal') return personalReady ? 'personal' : 'no_personal';
    if (!waReady) return 'none';
    return open.has(id) ? 'free' : tpl ? 'template' : 'no_template';
  };

  if (action === 'preview') {
    // Personal WhatsApp trial: days left from the saved trial row, or the full configured length if it was never started.
    const [, { data: trials }, { data: waRows }] = await Promise.all([
      admin.from('platform_system_settings').select('personal_wa_trial_days').eq('id', true).maybeSingle(),
      admin.from('personal_whatsapp_trials').select('user_id,activated_at,expires_at').in('user_id', ids),
      admin.from('workspace_whatsapp_settings').select('workspace_owner_id,qr_status').in('workspace_owner_id', ids),
    ]);
    const trialOf = new Map((trials ?? []).map(t => [t.user_id as string, t]));
    const connected = new Set((waRows ?? []).filter(w => w.qr_status === 'connected').map(w => w.workspace_owner_id as string));
    const waFact = (id: string) => {
      if (connected.has(id)) return '';
      const t = trialOf.get(id);
      return t?.activated_at ? 'הוואטסאפ האישי שלו לא מחובר כרגע' : 'הוואטסאפ האישי שלו עוד לא מחובר';
    };
    const out: unknown[] = [];
    for (let i = 0; i < items.length; i += 5) {
      const chunk = items.slice(i, i + 5);
      out.push(...await Promise.all(chunk.map(async it => {
        const p = byId.get(it.user_id);
        if (!p) return { user_id: it.user_id, error: 'not_found' };
        // A ready line (the next step reminder) is used as is, without writing a new one.
        const line = tidy(it.text ?? '') || await personalLine(p, it.status ?? 'new', [it.facts ?? '', waFact(it.user_id)].filter(Boolean).join(', '));
        return { user_id: it.user_id, name: firstNameOf(p.full_name), text: line, phone: !!intlPhone(p.phone), open: open.has(it.user_id) };
      })));
    }
    return json({ items: out, body: CHECKIN_BODY, personal_ready: !!(await credsFor(callerId)), templates: templates.map(t => ({ name: t.name, label: t.label, body: t.body, vars: t.vars })) });
  }

  // send: exactly the lines the Super Admin approved
  const results: { user_id: string; app: boolean; whatsapp: string; error?: string; send_at?: string }[] = [];
  if (action === 'send' && via === 'personal') {
    // Chain after what this number already has waiting, and count what it sends each day.
    const since = Date.parse(`${israelClock(Date.now()).day}T00:00:00Z`) - 3 * 3600_000;
    const { data: mine } = await admin.from('rita_scheduled_invites').select('send_at,status').eq('created_by', callerId).eq('via', 'personal').in('status', ['pending', 'processing', 'sent']).gte('send_at', new Date(since).toISOString()).limit(5000);
    const perDay = new Map<string, number>();
    let at = Date.now();
    for (const r of mine ?? []) {
      const t = Date.parse(r.send_at as string); const d = israelClock(t).day;
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
      if (r.status === 'pending' && t > at) at = t;
    }
    // While a queue is waiting (an earlier batch of the same send), nothing jumps ahead of it; outside hours everything waits.
    const now = Date.now(); const today = israelClock(now).day;
    const room = at > now || inHours(now) !== now ? 0 : Math.max(0, Math.min(PERSONAL_NOW, PERSONAL_DAILY_CAP - (perDay.get(today) ?? 0)));
    const later = items.slice(room).filter(i => tidy(i.text ?? ''));
    items = items.slice(0, room);
    perDay.set(today, (perDay.get(today) ?? 0) + items.length);
    if (items.length) at = Date.now() + items.length * 15_000;
    const rows = later.map(i => {
      at = inHours(at + PERSONAL_GAP_MS[0] + Math.random() * (PERSONAL_GAP_MS[1] - PERSONAL_GAP_MS[0]));
      // A full day moves on to the next morning.
      while ((perDay.get(israelClock(at).day) ?? 0) >= PERSONAL_DAILY_CAP) at = inHours(at + (24 - israelClock(at).hour) * 3600_000);
      const day = israelClock(at).day; perDay.set(day, (perDay.get(day) ?? 0) + 1);
      return { user_id: i.user_id, text: tidy(i.text ?? ''), send_at: new Date(at).toISOString(), created_by: callerId, via: 'personal', template: null };
    });
    if (rows.length) {
      const { error } = await admin.from('rita_scheduled_invites').insert(rows);
      if (error) return json({ error: error.message }, 500);
      for (const r of rows) results.push({ user_id: r.user_id, app: false, whatsapp: 'queued', send_at: r.send_at });
    }
  }
  let personalSent = 0;
  for (const [index, it] of items.entries()) {
    const by = callerId ?? due[index]?.created_by ?? null;
    const p = byId.get(it.user_id); const line = tidy(it.text ?? '');
    if (!p || !line || p.is_suspended) { results.push({ user_id: it.user_id, app: false, whatsapp: 'skipped' }); continue; }
    if (declined.has(p.id)) { results.push({ user_id: it.user_id, app: false, whatsapp: 'declined', error: 'המשתמש ענה שאינו מעוניין' }); continue; }
    const name = firstNameOf(p.full_name);
    const channel = due[index]?.via ?? via;
    const sender = oneLine(parsed.data.sender ?? '').slice(0, 40);
    const asTeam = channel === 'official' && parsed.data.as_who === 'self' && !!sender && !due[index];
    const tpl = channel === 'official' ? (asTeam ? (teamApproved ? { name: TEAM_TEMPLATE, label: '', body: TEAM_BODY, vars: 3 } : null) : pickTemplate(due[index]?.template ?? parsed.data.template)) : null;
    const creds = channel === 'personal' ? await credsFor(by) : null;
    const fill = (body: string) => body === TEAM_BODY
      ? body.replace('{{1}}', name || '').replace('{{2}}', sender).replace('{{3}}', line)
      : body.replace('{{1}}', name || '').replace('{{2}}', line);
    // What the user reads: the chosen template on the official line (unless their 24 hours are open), otherwise the free message.
    const full = fill(tpl && !open.has(p.id) ? tpl.body : asTeam ? TEAM_BODY : CHECKIN_BODY);
    // Inside TORAFF: the message waits in the user's Rita chat.
    const { error: appErr } = await admin.from('ai_drawer_history').insert({ user_id: p.id, workspace_owner_id: p.id, role: 'assistant', content: full, payload: { source: 'rita_engage', by, scheduled: !!due[index] } });
    let wa = waMode(p.id, channel, !!creds, tpl);
    if (wa === 'free' || wa === 'template' || wa === 'personal') {
      try {
        const phone = intlPhone(p.phone)!;
        // Removal list: never a message we start to whoever asked to be removed.
        if (await contactBlocked(admin, phone, { userId: p.id })) throw new Error(SUPPRESSED_ERROR);
        // A line that asks to sign in gets a tracked login link: a button under a free message, otherwise its own last line.
        const login = line.includes(LOGIN_CUE) ? await createTrackedLink(admin, { path: '/auth', source: `rita_engage_${wa}`, userId: p.id }) : null;
        const asButton = !!login && wa === 'free' && full.length <= 1024;
        const tplLine = login && wa === 'template' ? `${oneLine(line)} ${LOGIN_CTA_LABEL} 👈 ${login}` : oneLine(line);
        // Meta refuses line breaks inside a template value: the template version is one paragraph.
        const params = (asTeam ? [name || 'שלום', sender, tplLine] : [name || 'שלום', tplLine]).slice(0, tpl?.vars ?? 0).map(text => ({ type: 'text', text }));
        const textBody = login && !asButton ? `${full}\n\n${loginLinkLines(login)}` : full;
        if (wa === 'personal' && personalSent++ > 0) await pause(8000, 18000);
        const externalId = wa === 'personal' ? await sendPersonal(creds!, phone, textBody) : (await call(`${cfg!.phone_number_id}/messages`, wa === 'free'
          ? (asButton
            ? { messaging_product: 'whatsapp', to: phone, type: 'interactive', interactive: { type: 'cta_url', body: { text: full }, action: { name: 'cta_url', parameters: { display_text: LOGIN_CTA_LABEL, url: login } } } }
            : { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: textBody } })
          : { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: tpl!.name, language: { code: 'he' }, ...(params.length ? { components: [{ type: 'body', parameters: params }] } : {}) } })).messages?.[0]?.id ?? null;
        // So Rita sees what she sent when the user answers on the official WhatsApp.
        const session = sessionOf.get(p.id);
        if (session && wa !== 'personal') await admin.from('rita_live_messages').insert({ session_id: session, role: 'assistant', content: full, channel: 'whatsapp', kind: 'text', external_id: externalId, delivery_status: 'sent' });
        wa = `sent_${wa}`;
      } catch (e) { results.push({ user_id: p.id, app: !appErr, whatsapp: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }); continue; }
    }
    await admin.from('interaction_activity_log').insert({
      user_id: by ?? p.id, thread_key: `admin-user:${p.id}`, platform: wa.startsWith('sent') ? 'whatsapp' : 'internal', action_type: 'note',
      actor_type: 'ai_agent', actor_id: by, actor_label: 'ריטה', content: `הזמנה של ריטה:\n${full}`,
      metadata: { source: 'super_admin_user_note', kind: 'nudge', target_user_id: p.id, via: wa },
    });
    // A sent WhatsApp invitation marks the waiting broker as invited, so the card moves on to the next step.
    if (wa.startsWith('sent')) await admin.from('admin_broker_onboarding').update({ invited_at: new Date().toISOString() }).eq('user_id', p.id).is('invited_at', null);
    results.push({ user_id: p.id, app: !appErr, whatsapp: wa });
  }
  if (due.length) {
    await Promise.all(due.map((row, index) => {
      const r = results[index];
      const ok = !!r && (r.app || r.whatsapp.startsWith('sent'));
      return admin.from('rita_scheduled_invites').update({ status: ok ? 'sent' : 'failed', result: r ?? null, sent_at: new Date().toISOString() }).eq('id', row.id);
    }));
  }
  return json({ results, template });
});
