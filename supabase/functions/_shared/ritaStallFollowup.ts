// Rita never leaves an engaged person hanging. When Rita spoke last and the person went quiet,
// the minute tick claims due follow-ups (4 hours, 1 day, 3 days; Sun to Thu 9:00 to 20:00) and sends
// one new, stage-suited offer with 2 or 3 one-tap answers from the official WhatsApp, in Rita's name.
// Inside the 24 hour window it is free text with buttons; after it, an approved template with buttons.
import { sendWhatsApp } from './engagementJobs.ts';

const RITA = 'dc819834-1aa9-4aca-bb27-ec2c8cebde69';

export const STALL_TEMPLATE = {
  name: 'rita_conversation_followup_v1',
  text: 'היי {{1}}, זאת ריטה מTORAFF 👋\n\nרציתי להמשיך מאיפה שעצרנו. אני יכולה לאתר קבוצות וואטסאפ של קהל היעד שלך, לפרסם בהן את הנכסים שלך ולענות לפניות בשבילך.\n\nהכול חינם, בלי מנוי ובלי כרטיס אשראי. מה מתאים לך?',
  buttons: ['כן, תראי לי', 'חיבור הוואטסאפ האישי', 'לא עכשיו'],
};

export type StallClaim = {
  followup_id: string; user_id: string; phone: string; attempt: number; window_open: boolean;
  first_name: string | null; gender: string | null; logged_in: boolean; has_whatsapp: boolean; has_listings: boolean; last_user_text?: string | null;
};

type Offer = { key: string; text: string; choices: string[] };

const OFFERS: Record<string, (name: string, f: boolean) => Offer> = {
  login: (n, f) => ({ key: 'login', choices: ['שלחי לי קישור', 'מה יש שם?', 'לא עכשיו'],
    text: `היי 🙂 החשבון שלך כבר מוכן ומחכה, עם הנכסים שלך בפנים.\n\nלחיצה אחת ו${f ? 'את' : 'אתה'} בפנים, הכול חינם, בלי מנוי ובלי כרטיס אשראי. לשלוח לך קישור כניסה?` }),
  groups: (n, f) => ({ key: 'groups', choices: ['כן, תמצאי לי קבוצות', 'איך זה עובד?', 'לא עכשיו'],
    text: `היי 🙂 רעיון שיכול להביא לך פניות כבר השבוע:\n\n🎯 אני מאתרת קבוצות וואטסאפ של קהל היעד שלך לפי מילות מפתח\n📣 מפרסמת בהן את הנכסים שלך\n💬 ועונה לפניות אוטומטית או חצי אוטומטית, בשמך או בשמי\n\nלחפש לך קבוצות מתאימות?` }),
  connect: (n, f) => ({ key: 'connect', choices: ['כן, נחבר', 'ספרי עוד', 'לא עכשיו'],
    text: `היי 🙂 עוד צעד קטן שעושה הבדל גדול: חיבור הוואטסאפ שלך לוקח 3 לחיצות.\n\nאחרי זה אני עונה ללקוחות שלך בזמן אמת, מסננת לידים ושומרת הכול בCRM, ו${f ? 'את מחליטה' : 'אתה מחליט'} מתי לאשר. לחבר עכשיו?` }),
  match: (n, f) => ({ key: 'match', choices: ['יש לי לקוח', 'איך זה עובד?', 'לא עכשיו'],
    text: `היי 🙂 ${f ? 'שלחי' : 'שלח'} לי בקשה של לקוח (אזור, חדרים ותקציב) ואמצא לו נכסים מתאימים מהמאגר, כולל חיפוש חינמי ביד2.\n\nיש לקוח שמחפש עכשיו?` }),
};

/** The next offer for this stage: a different one each attempt, never the one he did not answer. */
export function stallOffer(c: Pick<StallClaim, 'attempt' | 'first_name' | 'gender' | 'logged_in' | 'has_whatsapp'>, used: string[] = []): Offer | null {
  const name = (c.first_name ?? '').trim() || 'שוב';
  const f = c.gender === 'female';
  const order = !c.logged_in ? ['login', 'groups', 'connect'] : !c.has_whatsapp ? ['groups', 'connect', 'match'] : ['groups', 'match', 'connect'];
  // Never the same offer twice to the same person, even after he wrote in between: the next unused one, or nothing.
  const key = order.find(k => !used.includes(k));
  return key ? OFFERS[key]!(name, f) : null;
}

async function metaCreds(admin: any) {
  const { data } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_active', true).eq('is_official', true).order('updated_at', { ascending: false }).limit(10);
  const cfg = (data ?? []).map((r: any) => r.config ?? {}).find((c: any) => c.waba_id && c.access_token) ?? {};
  return { waba: String(cfg.waba_id ?? Deno.env.get('META_WABA_ID') ?? '').trim(), token: String(cfg.access_token ?? Deno.env.get('META_WA_ACCESS_TOKEN') ?? '').trim(), v: String(cfg.api_version ?? 'v21.0') };
}

/** APPROVED, PENDING, REJECTED or null. Submits the template (with quick reply buttons) the first time it is missing. */
export async function stallTemplateStatus(admin: any): Promise<string | null> {
  const t = STALL_TEMPLATE;
  const { data: cached } = await admin.from('wa_message_templates').select('status').eq('owner_user_id', RITA).eq('name', t.name).eq('language', 'he').maybeSingle();
  if (cached?.status === 'APPROVED') return 'APPROVED';
  const { waba, token, v } = await metaCreds(admin);
  if (!waba || !token) return null;
  const read = await fetch(`https://graph.facebook.com/${v}/${waba}/message_templates?name=${t.name}&fields=name,language,status`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()).catch(() => ({}));
  let found = (read?.data ?? []).find((x: any) => x.name === t.name && x.language === 'he');
  if (!found) {
    const res = await fetch(`https://graph.facebook.com/${v}/${waba}/message_templates`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: t.name, language: 'he', category: 'MARKETING', components: [
        { type: 'BODY', text: t.text, example: { body_text: [['דנה']] } },
        { type: 'BUTTONS', buttons: t.buttons.map(text => ({ type: 'QUICK_REPLY', text })) },
      ] }),
    }).catch(() => null);
    if (res && !res.ok) console.error('[rita-stall-template]', res.status, (await res.text()).slice(0, 500));
    found = { status: 'PENDING' };
  }
  const status = String(found.status).toUpperCase();
  await admin.from('wa_message_templates').upsert({ owner_user_id: RITA, name: t.name, language: 'he', category: 'MARKETING', status, body_text: t.text, variable_count: 1, has_header_variable: false, synced_at: new Date().toISOString() }, { onConflict: 'owner_user_id,name,language' });
  return status;
}

function sentId(res: { ok: boolean; body: string }): string | null {
  try { const b = JSON.parse(res.body); return res.ok && b.success === true ? String(b.message_id ?? '') || null : null; } catch { return null; }
}

/** One follow-up. A claim that could not go out yet is released and retried by a later tick. */
async function signedInByOtp(admin: any, userId: string): Promise<boolean> {
  const { data: j } = await admin.from('broker_outreach_journeys').select('first_otp_login_at,otp_verified_at').eq('broker_id', userId).maybeSingle();
  if (j?.first_otp_login_at || j?.otp_verified_at) return true;
  const { data: sessions } = await admin.from('rita_live_sessions').select('id').eq('user_id', userId).limit(20);
  const ids = (sessions ?? []).map((x: any) => x.id);
  if (!ids.length) return false;
  const { count } = await admin.from('rita_live_messages').select('id', { count: 'exact', head: true }).in('session_id', ids).eq('role', 'assistant').ilike('content', '%קוד האימות שלך%');
  return (count ?? 0) > 0;
}

// A polite no (he already has a system, does not need it) or Rita's own farewell ends the conversation: no more follow-ups.
export const SOFT_NO_RE = /(יש לי (כבר )?(מערכת|תוכנה|crm)|אני (כבר )?עובד עם|לא צריך|לא צריכה|אין לי צורך|אין צורך|מסתדר|מסתדרת|לא מתאים לי|לא בשבילי|לא תודה|בהמשך אבדוק|אבדוק בהמשך|אחזור אליך|אחזור אלייך)/i;
export const FAREWELL_RE = /(מאחלת לך|הרבה הצלחה|בהצלחה רבה|מכבדת את (הבחירה|ההחלטה)|לא אנסה לשכנע|אם בעתיד|אני כאן בשמחה|נשמח לראות אותך בעתיד)/;
async function conversationClosed(admin: any, c: StallClaim): Promise<boolean> {
  if (SOFT_NO_RE.test(c.last_user_text ?? '')) return true;
  const { data: sessions } = await admin.from('rita_live_sessions').select('id').eq('user_id', c.user_id);
  const ids = (sessions ?? []).map((r: { id: string }) => r.id);
  if (!ids.length) return false;
  const { data } = await admin.from('rita_live_messages').select('content').in('session_id', ids).eq('role', 'assistant').order('created_at', { ascending: false }).limit(2);
  return (data ?? []).some((m: { content: string | null }) => FAREWELL_RE.test(m.content ?? ''));
}

export async function sendStallFollowup(admin: any, c: StallClaim): Promise<{ sent: boolean; reason?: string }> {
  const release = () => admin.from('rita_stall_followups').delete().eq('id', c.followup_id).eq('status', 'claimed');
  // Invited brokers who have not signed in get only the invitation's own reminders: no second, longer message on top.
  // An OTP code that went out (or a verified one) means he is inside: never offer him a sign in link again.
  if (!c.logged_in) c.logged_in = await signedInByOtp(admin, c.user_id);
  if (!c.logged_in) { await admin.from('rita_stall_followups').update({ status: 'failed', error: 'skipped: invitee not signed in, invitation reminders only' }).eq('id', c.followup_id); return { sent: false, reason: 'invitee' }; }
  // An invited broker inside the open window gets Rita's own written next step (the app's conversation follow-up), not a fixed offer.
  if (c.window_open) {
    const { count: invited } = await admin.from('broker_outreach_journeys').select('broker_id', { count: 'exact', head: true }).eq('broker_id', c.user_id);
    if ((invited ?? 0) > 0) { await admin.from('rita_stall_followups').update({ status: 'failed', error: 'skipped: invited broker, conversation follow-up writes the next step' }).eq('id', c.followup_id); return { sent: false, reason: 'conversation' }; }
  }
  // A time was agreed with him: Rita comes back then, not with a reminder of her own before it.
  const { count: agreed } = await admin.from('rita_callbacks').select('id', { count: 'exact', head: true }).eq('user_id', c.user_id).in('status', ['pending', 'sending']);
  if ((agreed ?? 0) > 0) { await admin.from('rita_stall_followups').update({ status: 'failed', error: 'skipped: callback time agreed' }).eq('id', c.followup_id); return { sent: false, reason: 'callback' }; }
  if (await conversationClosed(admin, c)) { await admin.from('rita_stall_followups').update({ status: 'failed', error: 'skipped: conversation closed (polite no or farewell)' }).eq('id', c.followup_id); return { sent: false, reason: 'closed' }; }
  let text: string; let offer: string; let res: { ok: boolean; status: number; body: string };
  const { data: past } = await admin.from('rita_stall_followups').select('offer').eq('user_id', c.user_id).eq('status', 'sent');
  const used = (past ?? []).map((r: { offer: string | null }) => r.offer ?? '').filter(Boolean);
  if (c.window_open) {
    const o = stallOffer(c, used);
    if (!o) { await admin.from('rita_stall_followups').update({ status: 'failed', error: 'skipped: every offer already sent once' }).eq('id', c.followup_id); return { sent: false, reason: 'exhausted' }; }
    text = o.text; offer = o.key;
    res = await sendWhatsApp({ phone_number: c.phone, tenant_id: RITA, force_official: true, message: text, choices: o.choices });
  } else {
    if ((await stallTemplateStatus(admin)) !== 'APPROVED') { await release(); return { sent: false, reason: 'template_not_approved' }; }
    const name = (c.first_name ?? '').trim() || 'שוב';
    text = STALL_TEMPLATE.text.replace('{{1}}', name); offer = 'template';
    res = await sendWhatsApp({ phone_number: c.phone, tenant_id: RITA, force_official: true, template_id: STALL_TEMPLATE.name, template_language: 'he', message: text,
      template_components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] });
  }
  const id = sentId(res);
  if (!id) {
    await admin.from('rita_stall_followups').update({ status: 'failed', error: res.body.slice(0, 500), via: c.window_open ? 'text' : 'template', offer }).eq('id', c.followup_id);
    return { sent: false, reason: 'send_failed' };
  }
  await admin.from('rita_stall_followups').update({ status: 'sent', sent_at: new Date().toISOString(), message_id: id, via: c.window_open ? 'text' : 'template', offer }).eq('id', c.followup_id);
  // The follow-up shows in the person's Rita WhatsApp conversation like any of her messages.
  const { error } = await admin.rpc('record_rita_outreach_message', { _user: c.user_id, _channel: 'whatsapp', _role: 'assistant', _content: text, _external_id: id, _kind: 'followup', _phone: c.phone });
  if (error) console.error('[rita-stall-transcript]', error.message);
  return { sent: true };
}

export async function runStallFollowups(admin: any, limit = 10) {
  const { data, error } = await admin.rpc('claim_rita_stall_followups', { _limit: limit });
  if (error) { console.error('[rita-stall-claim]', error.message); return; }
  for (const c of (data ?? []) as StallClaim[]) {
    try { await sendStallFollowup(admin, c); } catch (e) { console.error('[rita-stall-send]', e instanceof Error ? e.message : 'failed'); }
  }
}

/** The approved one-time follow-up (rita_stall_retro): the message first, Sun to Thu 9:00 to 20:00 Israel,
 *  then, two hours later, the call he agreed to, only if he did not answer the message in the meantime. */
function israelWorkHours(now = new Date()): boolean {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(now);
  const day = p.find(x => x.type === 'weekday')?.value ?? ''; const hour = Number(p.find(x => x.type === 'hour')?.value ?? -1) % 24;
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'].includes(day) && hour >= 9 && hour < 20;
}

async function lastUserMessage(admin: any, userId: string): Promise<{ at: string | null; text: string | null; phone: string | null }> {
  const { data: sessions } = await admin.from('rita_live_sessions').select('id,phone,channel').eq('user_id', userId);
  const ids = (sessions ?? []).map((s: any) => s.id);
  const phone = (sessions ?? []).find((s: any) => s.channel === 'whatsapp' && s.phone)?.phone ?? null;
  if (!ids.length) return { at: null, text: null, phone };
  const { data } = await admin.from('rita_live_messages').select('created_at,content').in('session_id', ids).eq('role', 'user').order('created_at', { ascending: false }).limit(1).maybeSingle();
  return { at: data?.created_at ?? null, text: data?.content ?? null, phone };
}

export async function runStallRetro(admin: any) {
  if (!israelWorkHours()) return;
  const nowIso = new Date().toISOString();
  const { data: due } = await admin.from('rita_stall_retro').select('*').eq('status', 'queued').eq('send_message', true).lte('send_after', nowIso).limit(5);
  for (const r of due ?? []) {
    try {
      const { data: claimed } = await admin.from('rita_stall_retro').update({ status: 'sending' }).eq('user_id', r.user_id).eq('status', 'queued').select('user_id');
      if (!claimed?.length) continue;
      const { data: p } = await admin.from('profiles').select('full_name,gender,last_sign_in_at,whatsapp_provider,archived_at').eq('id', r.user_id).maybeSingle();
      const { data: j } = await admin.from('broker_outreach_journeys').select('opted_out_at').eq('broker_id', r.user_id).maybeSingle();
      const last = await lastUserMessage(admin, r.user_id);
      const digits = String(last.phone ?? '').replace(/\D/g, '');
      if (!p || p.archived_at || j?.opted_out_at || !/^5\d{8}$/.test(digits.slice(-9))) {
        await admin.from('rita_stall_retro').update({ status: 'skipped', error: 'הוסר, בארכיון או בלי מספר' }).eq('user_id', r.user_id); continue;
      }
      const phone = `972${digits.slice(-9)}`;
      const name = String(p.full_name ?? '').trim().split(/\s+/)[0] || 'שוב';
      const windowOpen = !!last.at && Date.parse(last.at) > Date.now() - 23 * 3_600_000;
      let text: string; let res: { ok: boolean; status: number; body: string }; let offer: string;
      if (windowOpen) {
        const o = stallOffer({ attempt: 1, first_name: name, gender: p.gender, logged_in: !!p.last_sign_in_at, has_whatsapp: !!p.whatsapp_provider })!;
        text = o.text; offer = o.key;
        res = await sendWhatsApp({ phone_number: phone, tenant_id: RITA, force_official: true, message: text, choices: o.choices });
      } else {
        if ((await stallTemplateStatus(admin)) !== 'APPROVED') { await admin.from('rita_stall_retro').update({ status: 'queued' }).eq('user_id', r.user_id); continue; }
        text = STALL_TEMPLATE.text.replace('{{1}}', name); offer = 'template';
        res = await sendWhatsApp({ phone_number: phone, tenant_id: RITA, force_official: true, template_id: STALL_TEMPLATE.name, template_language: 'he', message: text,
          template_components: [{ type: 'body', parameters: [{ type: 'text', text: name }] }] });
      }
      const id = sentId(res);
      if (!id) { await admin.from('rita_stall_retro').update({ status: 'failed', error: res.body.slice(0, 300) }).eq('user_id', r.user_id); continue; }
      const sentAt = new Date().toISOString();
      await admin.from('rita_stall_retro').update({ status: 'sent', sent_at: sentAt, message_id: id }).eq('user_id', r.user_id);
      // Counted as this conversation's follow-up, so the regular engine does not send another on top of it.
      if (last.at) {
        const { count } = await admin.from('rita_stall_followups').select('id', { count: 'exact', head: true }).eq('user_id', r.user_id).eq('since_user_at', last.at);
        await admin.from('rita_stall_followups').insert({ user_id: r.user_id, since_user_at: last.at, attempt: (count ?? 0) + 1, status: 'sent', sent_at: sentAt, message_id: id, via: windowOpen ? 'text' : 'template', offer });
      }
      const { error } = await admin.rpc('record_rita_outreach_message', { _user: r.user_id, _channel: 'whatsapp', _role: 'assistant', _content: text, _external_id: id, _kind: 'followup', _phone: phone });
      if (error) console.error('[rita-stall-retro-transcript]', error.message);
    } catch (e) {
      await admin.from('rita_stall_retro').update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 300) : 'failed' }).eq('user_id', r.user_id);
    }
  }
  // The call he agreed to: only when he did not answer the follow-up and was not called in the last 12 hours.
  const { data: calls } = await admin.from('rita_stall_retro').select('*').in('status', ['sent', 'call_only']).is('call_armed_at', null).not('call_after', 'is', null).lte('call_after', nowIso).limit(5);
  for (const r of calls ?? []) {
    const since = r.sent_at ?? r.send_after;
    const last = await lastUserMessage(admin, r.user_id);
    const answered = r.status === 'sent' && !!last.at && Date.parse(last.at) > Date.parse(since);
    const { count: recent } = await admin.from('broker_outreach_events').select('id', { count: 'exact', head: true }).eq('broker_id', r.user_id).eq('kind', 'call_dispatched').gte('created_at', new Date(Date.now() - 12 * 3_600_000).toISOString());
    const { data: j } = await admin.from('broker_outreach_journeys').select('call_consent_at,opted_out_at,enabled,call_status').eq('broker_id', r.user_id).maybeSingle();
    const ok = !answered && !(recent ?? 0) && j?.call_consent_at && !j.opted_out_at && j.enabled && j.call_status !== 'scheduling';
    await admin.from('rita_stall_retro').update({ call_armed_at: nowIso, error: ok ? null : (answered ? 'ענה להודעה, בלי שיחה' : 'לא מתאים לשיחה כרגע') }).eq('user_id', r.user_id);
    if (!ok) continue;
    const { error } = await admin.from('broker_outreach_journeys').update({ call_status: 'pending', call_provider: 'elevenlabs', call_provider_id: null, call_due_at: nowIso, cancel_requested_at: null, last_error: null }).eq('broker_id', r.user_id);
    if (error) console.error('[rita-stall-retro-call]', error.message);
  }
}
