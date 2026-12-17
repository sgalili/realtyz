// Super Admin: Rita reaches out to chosen users, each with a short personal message that fits where they are
// (new, active, dormant, stuck) and what they did so far. It lands in every place the user meets Rita:
// the Rita chat inside TORAFF, and WhatsApp from the official number (free text inside 24 hours of their
// last message to Rita, otherwise the approved check in template with the personal line as its variable).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { firstNameOf, intlPhone } from '../_shared/welcomeWhatsApp.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
reportDeployed('rita-engage', '2026-12-18c');

const OFFICIAL = '972537983832';
export const CHECKIN_TEMPLATE = 'toraff_rita_checkin_v1';
const CHECKIN_BODY = 'היי {{1}}, כאן ריטה מצוות TORAFF.\n\n{{2}}\n\nאפשר לענות לי כאן בכל שאלה, אני זמינה בשבילך.';
const STATUS_HE: Record<string, string> = { new: 'נרשם לאחרונה ועוד לא ביצע פעולה', active: 'פעיל במערכת', dormant: 'היה פעיל ונעלם', stuck: 'נרשם מזמן ועוד לא התחיל' };

const Item = z.object({ user_id: z.string().uuid(), status: z.string().max(20).optional(), facts: z.string().max(600).optional(), text: z.string().max(700).optional() });
const schema = z.object({
  action: z.enum(['status', 'register', 'preview', 'send', 'schedule', 'scheduled', 'cancel', 'run_due']),
  items: z.array(Item).max(30).optional(),
  send_at: z.string().datetime({ offset: true }).optional(),
  ids: z.array(z.string().uuid()).max(200).optional(),
});
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').replace(/ {4,}/g, ' ').replace(/[\u2013\u2014]/g, ',').trim();

async function personalLine(p: { full_name: string | null; gender: string | null }, status: string, facts: string): Promise<string> {
  const female = p.gender === 'female';
  const key = Deno.env.get('LOVABLE_API_KEY');
  const fallback: Record<string, string> = {
    new: female ? 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.' : 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.',
    active: 'כיף לראות אותך פעיל. יש לי כלי שיחסוך לך זמן השבוע, רוצה שאראה לך?',
    dormant: 'מזמן לא דיברנו. בינתיים הוספנו כלים חדשים שמביאים לקוחות לבד, אשמח להראות לך.',
    stuck: 'שמתי לב שעוד לא התחלנו לעבוד יחד. אפשר להתחיל בדקה: שלח לי נכס אחד ואני כבר אדאג לשאר.',
  };
  const credits = Number(facts.match(/(\d+) קרדיטים/)?.[1] ?? 0);
  const waDays = Number(facts.match(/(\d+) ימי ניסיון/)?.[1] ?? 0);
  const waLine = waDays > 0 ? ` נשארו לך גם ${waDays} ימי ניסיון לחיבור הוואטסאפ האישי: ניטור קבוצות, הפצה ומענה אוטומטי בשמך או בשמי.` : '';
  const giftLine = (credits > 0 ? ` עומדים לרשותך ${credits} קרדיטים שאפשר לנצל כבר עכשיו, כדי שאנהל לך את הנכסים והלקוחות באוטומציה מלאה.` : '') + waLine;
  if (!key) return (fallback[status] ?? fallback.new) + giftLine;
  const prompt = `את ריטה, העוזרת האישית של מתווכי הנדל"ן במערכת TORAFF, המערכת היחידה בישראל שנבנתה רק למתווכים.
כתבי משפט אחד או שניים בעברית (עד 330 תווים) למשתמש ${firstNameOf(p.full_name) || ''}, בפנייה ב${female ? 'לשון נקבה' : 'לשון זכר'}.
מצבו: ${STATUS_HE[status] ?? status}. מה ידוע עליו: ${facts || 'אין פרטים נוספים'}.
המטרה: להניע אותו לפעולה אחת קונקרטית שמתאימה בדיוק למצבו (למשל להעלות נכס ראשון, לפרסם נכס ברשתות ובוואטסאפ, לייבא לקוחות, להפעיל אותי שאענה ללקוחות שלו, לחפש קונים לנכס). להישמע אנושית, חמה, קצרה וברורה, בלי לחץ.
אם עומדים לרשותו קרדיטים שעוד לא ניצל, חובה להזכיר את המספר המדויק ולהסביר שהם מאפשרים לו כבר עכשיו לתת לי לנהל לו את הנכסים והלקוחות באוטומציה מלאה (פרסום, מענה ללקוחות, איתור קונים).
אם הוואטסאפ האישי שלו לא מחובר, עודדי אותו לחבר אותו והזכירי בדיוק כמה ימי ניסיון נשארו לו. ספרי בקצרה מה זה פותח: ניטור מילות מפתח בקבוצות וואטסאפ ומענה אוטומטי או חצי אוטומטי, כתיבת הודעות להפצה בקבוצות, ומענה ללקוחות בשמו או בשמי.
בלי פתיח ובלי שם (הם כבר בהודעה), בלי מקפים, בלי אימוג'ים, בלי ירידות שורה, בלי להמציא מספרים. החזירי רק את המשפט.`;
  try {
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'google/gemini-2.5-flash', messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(20000),
    });
    if (res.ok) { const t = oneLine(String((await res.json())?.choices?.[0]?.message?.content ?? '')); if (t) return t.slice(0, 450); }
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
  let items = parsed.data.items ?? [];
  // The scheduler (cron) may only deliver what a Super Admin already approved and scheduled.
  if (caller.kind !== 'user' ? action !== 'run_due' : !(await isSuperAdmin(caller.userId))) return json({ error: 'Super Admin required' }, 403);
  const admin = adminClient();
  const callerId = caller.kind === 'user' ? caller.userId : null;

  // Scheduled invites: the approved exact lines wait for their day and hour.
  if (action === 'schedule') {
    const at = parsed.data.send_at ? Date.parse(parsed.data.send_at) : NaN;
    if (!Number.isFinite(at) || at < Date.now() - 60000) return json({ error: 'יש לבחור מועד עתידי' }, 400);
    const rows = items.filter(i => oneLine(i.text ?? '')).map(i => ({ user_id: i.user_id, text: oneLine(i.text ?? ''), send_at: new Date(at).toISOString(), created_by: callerId }));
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
  let due: { id: string; user_id: string; created_by: string | null }[] = [];
  if (action === 'run_due') {
    const { data: ready } = await admin.from('rita_scheduled_invites').select('id').eq('status', 'pending').lte('send_at', new Date().toISOString()).order('send_at').limit(30);
    if (!ready?.length) return json({ sent: 0 });
    const { data: claimed } = await admin.from('rita_scheduled_invites').update({ status: 'processing' }).in('id', ready.map(r => r.id)).eq('status', 'pending').select('id,user_id,text,created_by');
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
  const templateStatus = async (): Promise<string> => {
    if (!waReady) return 'UNKNOWN';
    try {
      const live = await call(`${cfg!.waba_id}/message_templates?name=${CHECKIN_TEMPLATE}&fields=name,status,language&limit=20`);
      return live.data?.find((t: { name: string; language: string }) => t.name === CHECKIN_TEMPLATE && t.language === 'he')?.status ?? 'NOT_REGISTERED';
    } catch { return 'UNKNOWN'; }
  };

  if (action === 'status') return json({ template: await templateStatus(), body: CHECKIN_BODY });
  if (action === 'register') {
    if (!waReady) return json({ error: 'פרטי חשבון WhatsApp הרשמי אינם זמינים' }, 503);
    const current = await templateStatus();
    if (current !== 'NOT_REGISTERED') return json({ status: current });
    try {
      const t = await call(`${cfg!.waba_id}/message_templates`, { name: CHECKIN_TEMPLATE, language: 'he', category: 'MARKETING', components: [{ type: 'BODY', text: CHECKIN_BODY, example: { body_text: [['ישראל', 'ראיתי שנרשמת, ורציתי להראות לך איך מעלים נכס ראשון ומפרסמים אותו בכמה דקות.']] } }] });
      return json({ status: t.status ?? 'PENDING' });
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'הרישום נכשל' }, 502); }
  }

  const ids = items.map(i => i.user_id);
  const { data: profiles } = await admin.from('profiles').select('id,full_name,gender,phone,is_suspended').in('id', ids);
  const byId = new Map((profiles ?? []).map(p => [p.id, p]));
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
  const waMode = (id: string) => { const p = byId.get(id); if (!p || !intlPhone(p.phone) || !waReady) return 'none'; return open.has(id) ? 'free' : template === 'APPROVED' ? 'template' : 'waiting_template'; };

  if (action === 'preview') {
    // Personal WhatsApp trial: days left from the saved trial row, or the full configured length if it was never started.
    const [{ data: sys }, { data: trials }, { data: waRows }] = await Promise.all([
      admin.from('platform_system_settings').select('personal_wa_trial_days').eq('id', true).maybeSingle(),
      admin.from('personal_whatsapp_trials').select('user_id,activated_at,expires_at').in('user_id', ids),
      admin.from('workspace_whatsapp_settings').select('workspace_owner_id,qr_status').in('workspace_owner_id', ids),
    ]);
    const trialDays = Number(sys?.personal_wa_trial_days ?? 7);
    const trialOf = new Map((trials ?? []).map(t => [t.user_id as string, t]));
    const connected = new Set((waRows ?? []).filter(w => w.qr_status === 'connected').map(w => w.workspace_owner_id as string));
    const waFact = (id: string) => {
      if (connected.has(id)) return '';
      const t = trialOf.get(id);
      if (!t?.activated_at) return `הוואטסאפ האישי שלו עוד לא מחובר, ומחכים לו ${trialDays} ימי ניסיון חינם שמתחילים כשהוא מחבר`;
      const left = Math.max(0, Math.ceil((Date.parse(String(t.expires_at)) - Date.now()) / 86400000));
      return left > 0 ? `הוואטסאפ האישי שלו לא מחובר כרגע, ונשארו לו ${left} ימי ניסיון` : '';
    };
    const out: unknown[] = [];
    for (let i = 0; i < items.length; i += 5) {
      const chunk = items.slice(i, i + 5);
      out.push(...await Promise.all(chunk.map(async it => {
        const p = byId.get(it.user_id);
        if (!p) return { user_id: it.user_id, error: 'not_found' };
        const line = await personalLine(p, it.status ?? 'new', [it.facts ?? '', waFact(it.user_id)].filter(Boolean).join(', '));
        return { user_id: it.user_id, name: firstNameOf(p.full_name), text: line, whatsapp: waMode(it.user_id) };
      })));
    }
    return json({ items: out, template, body: CHECKIN_BODY });
  }

  // send: exactly the lines the Super Admin approved
  const results: { user_id: string; app: boolean; whatsapp: string; error?: string }[] = [];
  for (const [index, it] of items.entries()) {
    const by = callerId ?? due[index]?.created_by ?? null;
    const p = byId.get(it.user_id); const line = oneLine(it.text ?? '');
    if (!p || !line || p.is_suspended) { results.push({ user_id: it.user_id, app: false, whatsapp: 'skipped' }); continue; }
    const name = firstNameOf(p.full_name);
    const full = CHECKIN_BODY.replace('{{1}}', name || '').replace('{{2}}', line);
    // Inside TORAFF: the message waits in the user's Rita chat.
    const { error: appErr } = await admin.from('ai_drawer_history').insert({ user_id: p.id, workspace_owner_id: p.id, role: 'assistant', content: full, payload: { source: 'rita_engage', by, scheduled: !!due[index] } });
    let wa = waMode(p.id);
    if (wa === 'free' || wa === 'template') {
      try {
        const phone = intlPhone(p.phone)!;
        const res = await call(`${cfg!.phone_number_id}/messages`, wa === 'free'
          ? { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: full } }
          : { messaging_product: 'whatsapp', to: phone, type: 'template', template: { name: CHECKIN_TEMPLATE, language: { code: 'he' }, components: [{ type: 'body', parameters: [{ type: 'text', text: name || 'שלום' }, { type: 'text', text: line }] }] } });
        // So Rita sees what she sent when the user answers on WhatsApp.
        const session = sessionOf.get(p.id);
        if (session) await admin.from('rita_live_messages').insert({ session_id: session, role: 'assistant', content: full, channel: 'whatsapp', kind: 'text', external_id: res.messages?.[0]?.id ?? null, delivery_status: 'sent' });
        wa = `sent_${wa}`;
      } catch (e) { results.push({ user_id: p.id, app: !appErr, whatsapp: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 200) }); continue; }
    }
    await admin.from('interaction_activity_log').insert({
      user_id: by ?? p.id, thread_key: `admin-user:${p.id}`, platform: wa.startsWith('sent') ? 'whatsapp' : 'internal', action_type: 'note',
      actor_type: 'ai_agent', actor_id: by, actor_label: 'ריטה', content: `הזמנה של ריטה:\n${full}`,
      metadata: { source: 'super_admin_user_note', kind: 'nudge', target_user_id: p.id, via: wa },
    });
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
