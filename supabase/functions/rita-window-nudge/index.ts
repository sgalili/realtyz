// rita-window-nudge
// A few hours before a user's 24 hour WhatsApp window with Rita closes, Rita looks at what is still open
// (her unanswered question, a process left in the middle, drafts waiting for approval, overdue tasks) and,
// only if something really waits for the user, sends ONE short free text message that moves it forward,
// with a ready command to answer or a direct link to the right page. At most one per window, never a template.
// Runs from meeting-reminder-cron (every 5 minutes, service call); the Super Admin manages it (status, settings).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'https://esm.sh/zod@3.25.76';
import { adminClient, requireCaller, isSuperAdmin } from '../_shared/authz.ts';
import { firstNameOf, intlPhone } from '../_shared/welcomeWhatsApp.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { inMotzeiShabbatWindow, withNewWeekGreeting } from '../_shared/motzeiShabbat.ts';
import { contactBlocked, SUPPRESSED_ERROR } from '../_shared/contactSuppression.ts';
import { stripStrayReplyPrefix } from '../_shared/ritaReplyClean.ts';
import { RITA_APP_SCREENS, ritaAppUrl } from '../_shared/ritaAppMap.ts';
import { resolveGreenCreds, safeGreenBase, type GreenCreds } from '../_shared/greenApiCreds.ts';
import { consentQuestion, inSendingHours, officialSendFrom, type PushWindow } from '../_shared/ritaPushPrefs.ts';
reportDeployed('rita-window-nudge', '2026-12-27a');

const schema = z.object({
  action: z.enum(['run', 'status', 'settings']),
  enabled: z.boolean().optional(),
  hours_before: z.number().int().min(1).max(12).optional(),
  // official: Rita's number before the 24 hour window closes; personal: the Super Admin's own WhatsApp, after_hours after the user's last message.
  via: z.enum(['official', 'personal']).optional(),
  as_who: z.enum(['rita', 'me']).optional(),
  after_hours: z.number().int().min(1).max(336).optional(),
}).strict();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const OFFICIAL = '972537983832';
const HOUR = 3600000;
const SITE = 'https://toraff.co.il';
// Real screens and deep links, from the shared app map.
const PAGES = RITA_APP_SCREENS.filter(p => p.audience === 'broker' && ['chats', 'tasks', 'properties', 'clients', 'campaigns', 'personal_wa', 'monitoring', 'wallet'].includes(p.key)).map(p => `${ritaAppUrl(p.link)} (${p.name})`).join(', ');

type Msg = { role: string; content: string | null; created_at: string };

// Tools worth rediscovering when nothing specific waits (only real features, never invented ones).
const FEATURES = 'ייבוא הנכסים שלו מיד2 בלחיצה, קמפיין וואטסאפ ללקוחות מהמספר האישי שלו, ניטור קבוצות וואטסאפ שמוצא לו לידים, ריטה שעונה ללקוחות שלו בשמו, התאמת קונים לנכסים, חתימה דיגיטלית על הסכמי תיווך';

async function decide(name: string, female: boolean, history: Msg[], open: string, signer: string | null, topics: string[] = ['open', 'tips', 'leads']): Promise<{ nudge: boolean; text: string; reason: string }> {
  const key = Deno.env.get('LOVABLE_API_KEY');
  if (!key) return { nudge: false, text: '', reason: 'no_ai' };
  const convo = history.map(m => `${m.role === 'user' ? 'המשתמש' : 'ריטה'}: ${String(m.content ?? '').slice(0, 400)}`).join('\n');
  // Signed by the Super Admin: the same judgement, written in their own voice, with no mention of Rita.
  const who = signer
    ? `את כותבת בשם ${signer} מצוות TORAFF, בגוף ראשון ובקולו, בלי להזכיר את ריטה. זו השיחה האחרונה בוואטסאפ בין המשתמש ${name || ''} לבין ריטה, העוזרת של TORAFF`
    : `את ריטה, העוזרת האישית של מתווכי הנדל"ן במערכת TORAFF. זו השיחה האחרונה שלך בוואטסאפ עם ${name || 'המשתמש'}`;
  const prompt = `${who} (פנייה ב${female ? 'לשון נקבה' : 'לשון זכר'}):
${convo}

דברים פתוחים במערכת שלו: ${open || 'אין'}.
${signer ? 'עבר זמן מאז ההודעה האחרונה שלו.' : 'חלון השיחה בוואטסאפ ייסגר בעוד כמה שעות.'} החליטי האם באמת נשאר משהו שמחכה לו: שאלה שלך שלא נענתה, תהליך שהתחיל ולא הסתיים, טיוטה שמחכה לאישור או משהו שדורש את ההתייחסות שלו.
אם הוא ביקש לא לפנות, אל תשלחי.
${topics.includes('open') ? 'אם משהו פתוח מחכה לו: כתבי הודעה שמזכירה בדיוק מה פתוח ומציעה צעד אחד קל.' : 'אל תכתבי על דברים פתוחים, הוא בחר לא לקבל תזכורות כאלה.'}
${topics.includes('tips') ? `אם אין משהו פתוח: המטרה היא לחדש את הקשר ולהחזיר אותו לשימוש יומיומי. בחרי כלי אחד שמתאים למה שעלה בשיחה ושכנראה עוד לא ניסה, מתוך: ${FEATURES}, והסבירי במשפט אחד מה הוא ירוויח ממנו בעבודה שלו.` : 'אם אין משהו פתוח, אל תשלחי.'}
כתבי הודעה אחת קצרה (עד 300 תווים), אנושית וחמה, עם צעד אחד קל: פקודה מוכנה שהוא יכול פשוט לענות (למשל: "תעני לי כן ואני מפרסמת") או קישור אחד מתוך הרשימה הזו בלבד: ${PAGES}.
בלי מקפים, בלי אימוג'ים, בלי להמציא עובדות או מספרים, בלי לחץ.
החזירי JSON בלבד: {"nudge": true/false, "text": "...", "reason": "סיבה קצרה"}`;
  try {
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'google/gemini-2.5-flash', response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return { nudge: false, text: '', reason: `ai_${res.status}` };
    const raw = String((await res.json())?.choices?.[0]?.message?.content ?? '').replace(/^```(json)?|```$/g, '').trim();
    const out = JSON.parse(raw);
    const text = stripStrayReplyPrefix(String(out.text ?? '')).replace(/[\u2013\u2014\u05BE]/g, ',').trim().slice(0, 500);
    return { nudge: out.nudge === true && !!text, text, reason: String(out.reason ?? '').slice(0, 200) };
  } catch (e) { return { nudge: false, text: '', reason: `ai_error ${e instanceof Error ? e.message : ''}`.slice(0, 200) }; }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const caller = await requireCaller(req, ['service', 'cron', 'user']);
  if (caller instanceof Response) return caller;
  let parsed;
  try { parsed = schema.safeParse(await req.json()); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const input = parsed.data;
  if (caller.kind === 'user' && !(await isSuperAdmin(caller.userId))) return json({ error: 'Super Admin required' }, 403);
  const admin = adminClient();

  const { data: settings } = await admin.from('rita_window_nudge_settings').select('enabled,hours_before,via,as_who,after_hours,updated_by').eq('id', true).maybeSingle();
  const hoursBefore = settings?.hours_before ?? 4;
  const via = (settings?.via ?? 'official') as 'official' | 'personal';
  const asWho = (settings?.as_who ?? 'rita') as 'rita' | 'me';
  const afterHours = settings?.after_hours ?? 24;
  // The personal line of whoever set it, otherwise any Super Admin's.
  const personalCreds = async (by: string | null): Promise<GreenCreds | null> => {
    const own = by ? await resolveGreenCreds(admin, by) : null;
    if (own) return own;
    const { data: admins } = await admin.from('user_roles').select('user_id').eq('role', 'super_admin').limit(10);
    for (const a of admins ?? []) { const c = await resolveGreenCreds(admin, String(a.user_id)); if (c) return c; }
    return null;
  };
  if (input.action === 'settings') {
    const { error } = await admin.from('rita_window_nudge_settings').upsert({ id: true, enabled: input.enabled ?? settings?.enabled ?? false, hours_before: input.hours_before ?? hoursBefore, via: input.via ?? via, as_who: input.as_who ?? asWho, after_hours: input.after_hours ?? afterHours, updated_by: caller.kind === 'user' ? caller.userId : settings?.updated_by ?? null, updated_at: new Date().toISOString() });
    return error ? json({ error: error.message }, 500) : json({ ok: true });
  }
  if (input.action === 'status') {
    const since = new Date(Date.now() - 7 * 24 * HOUR).toISOString();
    const [{ count: sent }, { count: skipped }, { data: recent }, { data: ritaReplies }] = await Promise.all([
      admin.from('rita_window_nudges').select('anchor_message_id', { count: 'exact', head: true }).eq('status', 'sent').gte('created_at', since),
      admin.from('rita_window_nudges').select('anchor_message_id', { count: 'exact', head: true }).eq('status', 'skipped').gte('created_at', since),
      admin.from('rita_window_nudges').select('user_id,status,text,reason,created_at').eq('status', 'sent').order('created_at', { ascending: false }).limit(5),
      // Conversations Rita answered by herself this week, to show what automation already does.
      admin.from('rita_live_messages').select('session_id').eq('role', 'assistant').eq('channel', 'whatsapp').gte('created_at', since).limit(5000),
    ]);
    const ritaChats = new Set((ritaReplies ?? []).map(r => r.session_id as string)).size;
    const personalReady = !!(await personalCreds(caller.kind === 'user' ? caller.userId : null));
    return json({ enabled: settings?.enabled ?? false, hours_before: hoursBefore, via, as_who: asWho, after_hours: afterHours, personal_ready: personalReady, rita_chats_7d: ritaChats, sent_7d: sent ?? 0, skipped_7d: skipped ?? 0, recent: recent ?? [] });
  }
  if (!settings?.enabled) return json({ skipped: 'disabled' });

  // Official: a few hours before the user's 24 hour window closes, inside our sending hours (Sunday to Thursday 9:00 to 20:00,
  // Friday until 14:00, never Saturday); when that moment is at night, the latest in-hours moment before closing is used.
  // Personal: Rita's (or my) last message got no answer for afterHours, sent only inside our hours.
  const now = Date.now();
  // These are the Super Admin's platform messages, so Saturday night (an hour after Shabbat ends, until midnight) counts as sending hours too.
  const motzei = inMotzeiShabbatWindow(now);
  if (!inSendingHours(now) && !motzei) return json({ checked: 0, skipped: 'outside_sending_hours' });
  const from = new Date(now - (via === 'personal' ? afterHours + 48 : 23) * HOUR).toISOString();
  const { data: sessions } = await admin.from('rita_live_sessions').select('id,user_id,phone,mode').eq('channel', 'whatsapp').not('user_id', 'is', null).neq('mode', 'human').gte('last_message_at', from).limit(500);
  if (!sessions?.length) return json({ checked: 0 });
  const { data: recentMsgs } = await admin.from('rita_live_messages').select('id,session_id,role,created_at').in('session_id', sessions.map(s => s.id)).in('role', via === 'personal' ? ['user', 'assistant'] : ['user']).gte('created_at', from).order('created_at', { ascending: false }).limit(4000);
  const lastOf = new Map<string, { id: string; created_at: string; role: string }>();
  for (const m of recentMsgs ?? []) if (!lastOf.has(m.session_id as string)) lastOf.set(m.session_id as string, { id: m.id as string, created_at: m.created_at as string, role: m.role as string });
  const due = sessions.filter(s => {
    const l = lastOf.get(s.id as string); if (!l) return false;
    const at = Date.parse(l.created_at);
    if (via === 'personal') return l.role === 'assistant' && now - at >= afterHours * HOUR;
    const sendFrom = officialSendFrom(at, hoursBefore);
    return sendFrom !== null && now >= sendFrom && now <= at + 23 * HOUR;
  });
  if (!due.length) return json({ checked: 0 });
  const { data: done } = await admin.from('rita_window_nudges').select('anchor_message_id').in('anchor_message_id', due.map(s => lastOf.get(s.id as string)!.id));
  const handled = new Set((done ?? []).map(d => d.anchor_message_id as string));
  // What each user agreed to: no proactive messages after "stop", none in the middle of choosing, and only in the part of the day they picked.
  const { data: prefRows } = await admin.from('rita_push_prefs').select('user_id,status,topics,preferred_window').in('user_id', due.map(s => s.user_id as string));
  const prefsOf = new Map((prefRows ?? []).map(p => [p.user_id as string, p as { status: string; topics: string[]; preferred_window: PushWindow }]));
  const allowed = (userId: string) => { const p = prefsOf.get(userId); if (!p) return true; if (p.status === 'stopped' || p.status === 'choosing' || !p.topics?.length) return false; return via === 'official' || motzei || inSendingHours(now, p.preferred_window); };
  const todo = due.filter(s => !handled.has(lastOf.get(s.id as string)!.id) && allowed(s.user_id as string)).slice(0, 5); // a few per 5 minute run keeps each call short
  if (!todo.length) return json({ checked: 0 });

  let cfg: Record<string, unknown> | undefined; let token = ''; let version = 'v25.0';
  const green = via === 'personal' ? await personalCreds(settings?.updated_by ?? null) : null;
  if (via === 'personal') {
    if (!green) return json({ error: 'אין וואטסאפ אישי מחובר לשליחה' }, 503);
  } else {
    const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
    cfg = (rows ?? []).map(r => r.config as Record<string, unknown>).filter(c => String(c.display_phone_number ?? c.phone_number ?? '').replace(/\D/g, '') === OFFICIAL)
      .map(c => ({ ...c, phone_number_id: c.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') }))
      .find(c => c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
    if (!cfg) return json({ error: 'פרטי חשבון WhatsApp הרשמי אינם זמינים' }, 503);
    token = String(cfg.access_token || Deno.env.get('META_WA_ACCESS_TOKEN') || '');
    version = String(cfg.api_version || 'v25.0');
    if (!/^v\d+\.0$/.test(version) || !/^\d+$/.test(String(cfg.phone_number_id))) return json({ error: 'הגדרת WhatsApp הרשמי אינה תקינה' }, 503);
  }
  let signer: string | null = null;
  if (asWho === 'me' && settings?.updated_by) {
    const { data: me } = await admin.from('profiles').select('full_name').eq('id', settings.updated_by).maybeSingle();
    signer = String(me?.full_name ?? '').trim().split(/\s+/)[0] || null;
  }

  const results: { user_id: string; status: string }[] = [];
  for (const s of todo) {
    const anchor = lastOf.get(s.id as string)!.id;
    const userId = s.user_id as string;
    // Claim the window first, so two runs never nudge the same window twice.
    const { error: claimErr } = await admin.from('rita_window_nudges').insert({ anchor_message_id: anchor, session_id: s.id, user_id: userId, status: 'pending' });
    if (claimErr) continue;
    const [{ data: profile }, { data: history }, { count: drafts }, { count: overdue }] = await Promise.all([
      admin.from('profiles').select('full_name,gender,phone,is_suspended').eq('id', userId).maybeSingle(),
      admin.from('rita_live_messages').select('role,content,created_at').eq('session_id', s.id).order('created_at', { ascending: false }).limit(14),
      admin.from('approval_queue').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'pending'),
      admin.from('scheduled_items').select('id', { count: 'exact', head: true }).eq('user_id', userId).lte('scheduled_for', new Date().toISOString()).not('status', 'in', '(done,completed,cancelled,sent)'),
    ]);
    const phone = intlPhone(String(s.phone ?? profile?.phone ?? ''));
    if (!profile || profile.is_suspended || !phone) { await admin.from('rita_window_nudges').update({ status: 'skipped', reason: 'no_phone_or_suspended' }).eq('anchor_message_id', anchor); results.push({ user_id: userId, status: 'skipped' }); continue; }
    if (await contactBlocked(admin, phone, { userId })) { await admin.from('rita_window_nudges').update({ status: 'skipped', reason: 'removal_request' }).eq('anchor_message_id', anchor); results.push({ user_id: userId, status: 'skipped' }); continue; }
    const open = [drafts ? `${drafts} טיוטות של ריטה מחכות לאישור שלו` : '', overdue ? `${overdue} מטלות שהגיע זמנן ועוד פתוחות` : ''].filter(Boolean).join(', ');
    const d = await decide(firstNameOf(profile.full_name), profile.gender === 'female', ((history ?? []) as Msg[]).reverse(), open, signer, prefsOf.get(userId)?.topics);
    // Saturday night: the message opens with "שבוע טוב" and the first name.
    if (d.nudge && motzei) d.text = withNewWeekGreeting(d.text, firstNameOf(profile.full_name), now);
    if (!d.nudge) { await admin.from('rita_window_nudges').update({ status: 'skipped', reason: d.reason }).eq('anchor_message_id', anchor); results.push({ user_id: userId, status: 'skipped' }); continue; }
    try {
      let messageId: string | null = null;
      if (green) {
        const res = await fetch(`${safeGreenBase(green.api_url)}/waInstance${green.instance_id}/sendMessage/${green.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ chatId: `${phone}@c.us`, message: d.text }), signal: AbortSignal.timeout(20000) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.idMessage) throw new Error(`[${res.status}] שליחה מהוואטסאפ האישי נכשלה`);
        messageId = String(data.idMessage);
        // The first follow-up on the personal line is followed, in a separate message, by the permission question.
        const pref = prefsOf.get(userId);
        if (!pref || pref.status === 'unknown') {
          await new Promise(r => setTimeout(r, 4000));
          const ask = await fetch(`${safeGreenBase(green.api_url)}/waInstance${green.instance_id}/sendMessage/${green.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ chatId: `${phone}@c.us`, message: consentQuestion(firstNameOf(profile.full_name), profile.gender === 'female') }), signal: AbortSignal.timeout(20000) }).catch(() => null);
          if (ask?.ok) await admin.from('rita_push_prefs').upsert({ user_id: userId, phone, channel: 'personal', status: 'asked', asked_at: new Date().toISOString(), updated_at: new Date().toISOString() });
        }
      } else {
        const res = await fetch(`https://graph.facebook.com/${version}/${cfg!.phone_number_id}/messages`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: d.text, preview_url: true } }), signal: AbortSignal.timeout(20000),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) throw new Error(data?.error?.message ?? `[${res.status}]`);
        messageId = data.messages?.[0]?.id ?? null;
        // Only Rita's own number belongs in her conversation thread.
        await admin.from('rita_live_messages').insert({ session_id: s.id, role: 'assistant', content: d.text, channel: 'whatsapp', kind: 'text', external_id: messageId, delivery_status: 'sent' });
        // Keeps the number on file, so "הגדרות" or "הפסק" from this user reaches the preferences conversation.
        if (!prefsOf.has(userId)) await admin.from('rita_push_prefs').upsert({ user_id: userId, phone, channel: 'official' }, { onConflict: 'user_id', ignoreDuplicates: true });
      }
      await admin.from('rita_window_nudges').update({ status: 'sent', text: d.text, reason: d.reason, message_id: messageId }).eq('anchor_message_id', anchor);
      results.push({ user_id: userId, status: 'sent' });
    } catch (e) {
      await admin.from('rita_window_nudges').update({ status: 'failed', text: d.text, reason: (e instanceof Error ? e.message : String(e)).slice(0, 200) }).eq('anchor_message_id', anchor);
      results.push({ user_id: userId, status: 'failed' });
    }
  }
  return json({ checked: todo.length, results });
});
