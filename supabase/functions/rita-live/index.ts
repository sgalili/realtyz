// rita-live: records sidebar Rita chats (visitors and signed-in users), alerts Super Admins about new chats
// and lets a Super Admin take over a chat, reply manually, and hand it back to Rita.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { adminClient, isSuperAdmin } from '../_shared/authz.ts';
import { officialWa, RITA_MEDIA_BUCKET, ritaMediaKind } from '../_shared/ritaChatMedia.ts';
import { reportDeployed } from '../_shared/deployMark.ts';
import { stripStrayReplyPrefix } from '../_shared/ritaReplyClean.ts';
import { RITA_BROKER_RESPONSE_RULES } from '../_shared/ritaBrokerMessaging.ts';
import { createTrackedLink } from '../_shared/trackedLink.ts';

reportDeployed('rita-live', '2026-12-23b-c');

const token = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('log'), visitor_token: token.optional(), role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(6000) }),
  z.object({ action: z.literal('poll'), visitor_token: token.optional(), after: z.string().datetime().optional() }),
  z.object({ action: z.literal('admin_reply'), session_id: z.string().uuid(), content: z.string().trim().max(4000).default(''), file: z.object({ base64: z.string().min(8).max(22_000_000), name: z.string().trim().min(1).max(160), mime: z.string().trim().min(3).max(120) }).optional() }),
  z.object({ action: z.literal('media_url'), message_id: z.string().uuid() }),
  z.object({ action: z.literal('answer_pending'), user_id: z.string().uuid(), preview: z.boolean().optional() }),
  z.object({ action: z.literal('set_mode'), session_id: z.string().uuid(), mode: z.enum(['ai', 'human']) }),
]);
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const sha = async (v: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))).map(b => b.toString(16).padStart(2, '0')).join('');
const SITE = 'https://toraff.co.il';


// Mirrors src/lib/humanHandoff.ts: explicit requests for a human representative.
const HUMAN_PATTERNS = [/נציג(?:ה)?/, /(?:לדבר|לשוחח)\s+עם\s+(?:בן\s*אדם|אדם|מישהו|מתווך|מתווכת)/, /(?:בן\s*אדם|אדם)\s+אמיתי/, /(?:תעביר|תעבירי|להעביר|תעבירו)\s+(?:אותי\s+)?(?:ל(?:בן\s*אדם|מתווך|מתווכת|מישהו|צוות))/, /\b(?:human|real person|live agent|representative)\b/i];
const wantsHuman = (t: string) => HUMAN_PATTERNS.some(p => p.test(t.slice(0, 2000)));

/** Saves the handoff, notifications, Super Admin tasks and timeline atomically, then alerts by official WhatsApp once. */
async function humanHandoff(admin: any, sessionId: string, messageId: string, userId: string | null) {
  const { data: turns } = await admin.from('rita_live_messages').select('role,content').eq('session_id', sessionId).order('created_at', { ascending: false }).limit(6);
  const summary = (turns ?? []).reverse().map((t: any) => `${t.role === 'user' ? 'לקוח' : 'ריטה'}: ${String(t.content ?? '').replace(/\s+/g, ' ').slice(0, 160)}`).join(' | ');
  let name: string | null = 'מבקר אנונימי', phone: string | null = null;
  if (userId) { const { data: p } = await admin.from('profiles').select('full_name,phone').eq('id', userId).maybeSingle(); name = p?.full_name?.trim() || 'משתמש רשום'; phone = p?.phone ?? null; }
  const { data, error } = await admin.rpc('rita_request_human_handoff', { _key: `sidebar:${messageId}`, _channel: 'sidebar', _workspace: null, _lead: null, _name: name, _phone: phone, _summary: summary, _action: phone ? 'לחזור למשתמש בוואטסאפ או בטלפון ולהמשיך במקום ריטה' : 'להיכנס לצ׳אט ריטה, להשתלט על השיחה ולענות למבקר' });
  if (error) throw error;
  if (!data?.created) return;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const sends: Record<string, unknown> = {};
  await Promise.all((data.admins ?? []).map(async (a: any) => {
    if (!a.phone) { sends[a.id] = { skipped: 'missing_phone' }; return; }
    try {
      const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-whatsapp`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone_number: a.phone, message: data.body, tenant_id: a.id, force_official: true }) });
      const out = await r.json().catch(() => ({}));
      sends[a.id] = { accepted: r.ok && out.success === true, status: r.status, error: out.error ?? null };
    } catch { sends[a.id] = { error: 'dispatch_failed' }; }
  }));
  await admin.from('rita_human_handoffs').update({ whatsapp_result: sends, updated_at: new Date().toISOString() }).eq('id', data.id);
}

async function notifyAdmins(admin: any, sessionId: string, who: string, firstMessage: string) {
  const link = `/super-admin?section=rita-chats&session=${sessionId}`;
  const { data: supers } = await admin.from('user_roles').select('user_id').eq('role', 'super_admin');
  const ids = [...new Set((supers ?? []).map((s: any) => s.user_id))] as string[];
  if (!ids.length) return;
  const preview = firstMessage.slice(0, 160);
  await admin.from('notifications').insert(ids.map(user_id => ({ user_id, event_type: 'rita_new_chat', title: `שיחה חדשה עם ריטה · ${who}`, body: preview, deep_link: link, channel: 'in_app' })));
  // Throttle WhatsApp alerts so anonymous visitors cannot flood the admin's phone.
  const { count } = await admin.from('rita_live_sessions').select('id', { count: 'exact', head: true }).eq('channel', 'sidebar').gte('created_at', new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) > 20) return;
  const { data: rows } = await admin.from('wa_providers').select('config').eq('provider_name', 'WBA').eq('is_official', true).eq('is_active', true).order('updated_at', { ascending: false });
  const cfg = rows?.map((r: any) => ({ ...(r.config as Record<string, unknown>), phone_number_id: (r.config as any)?.phone_number_id || Deno.env.get('META_WA_PHONE_NUMBER_ID') })).find((c: any) => c.phone_number_id && (c.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')));
  if (!cfg) { console.warn('rita-live: no official WA config'); return; }
  const { data: profiles } = await admin.from('profiles').select('phone').in('id', ids);
  // The link to the live chat is a button, not a raw URL.
  const text = `שיחה חדשה עם ריטה באתר TORAFF\nמאת: ${who}\nהודעה: ${preview}`;
  for (const p of profiles ?? []) {
    const to = String(p.phone ?? '').replace(/\D/g, '');
    if (!/^9725\d{8}$/.test(to)) continue;
    const res = await fetch(`https://graph.facebook.com/${String(cfg.api_version || 'v25.0')}/${cfg.phone_number_id}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token || Deno.env.get('META_WA_ACCESS_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'interactive', interactive: { type: 'cta_url', body: { text }, action: { name: 'cta_url', parameters: { display_text: 'צפייה ומענה', url: `${SITE}${link}` } } } }),
    }).catch(e => { console.error('rita-live wa failed', e); return null; });
    if (res?.ok) console.log('rita-live wa sent'); else if (res) console.error(`rita-live wa [${res.status}]: ${await res.text()}`);
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_input' }, 400);
  const input = parsed.data;
  const admin = adminClient();
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = bearer ? await admin.auth.getUser(bearer) : { data: null };
  const userId: string | null = auth?.user?.id ?? null;

  if (input.action === 'media_url') {
    if (!userId || !await isSuperAdmin(userId, admin)) return json({ error: 'forbidden' }, 403);
    const { data: row } = await admin.from('rita_live_messages').select('media').eq('id', input.message_id).maybeSingle();
    const path = typeof row?.media?.path === 'string' ? row.media.path : '';
    if (!path) return json({ error: 'not_found' }, 404);
    const { data, error } = await admin.storage.from(RITA_MEDIA_BUCKET).createSignedUrl(path, 3600);
    return error || !data?.signedUrl ? json({ error: 'unavailable' }, 503) : json({ url: data.signedUrl });
  }

  if (input.action === 'answer_pending') {
    // One late reply that answers every message the user sent since Rita's last word, on official WhatsApp in Rita's name.
    if (!userId || !await isSuperAdmin(userId, admin)) return json({ error: 'forbidden' }, 403);
    const fail = (message: string) => json({ error: 'send_failed', message });
    const { data: sessions } = await admin.from('rita_live_sessions').select('id,channel,last_message_at').eq('user_id', input.user_id).order('last_message_at', { ascending: false });
    const wa = (sessions ?? []).find((x: any) => x.channel === 'whatsapp');
    if (!wa) return fail('אין למשתמש שיחת וואטסאפ רשמי');
    const { data: msgs } = await admin.from('rita_live_messages').select('role,content,created_at').in('session_id', (sessions ?? []).map((x: any) => x.id)).order('created_at', { ascending: false }).limit(60);
    const rows = ((msgs ?? []) as any[]).reverse();
    const lastOut = rows.reduce((at, m) => (m.role === 'assistant' || m.role === 'admin') ? m.created_at : at, '');
    const pending = rows.filter(m => m.role === 'user' && m.created_at > lastOut).map(m => String(m.content ?? '').trim()).filter(Boolean).filter((t, i, a) => a.indexOf(t) === i);
    if (!pending.length) return fail('אין שאלות פתוחות');
    const text = pending.join('\n');
    const facts: Record<string, unknown> = {};
    // A broker license number: checked against the official registry.
    const license = text.match(/\b\d{6,9}\b/)?.[0];
    if (license) {
      const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/verify-broker-license`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' }, body: JSON.stringify({ licenseNumber: license, action: 'check' }) }).catch(() => null);
      const out = r ? await r.json().catch(() => null) : null;
      facts.license = { number: license, valid: out?.valid === true, registry_answered: !!out && out.error !== 'registry_unavailable', updated_at: out?.updatedAt ?? null };
    }
    // A street named in a question: the matching listings in the system.
    const streets = [...text.matchAll(/(?:ברחוב|רחוב|ברח׳|ברח')\s+([א-ת"׳']{2,})(?:\s*\/\s*([א-ת"׳']{2,}))?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean) as string[];
    if (streets.length) {
      // A property inquiry sent through the listing form: Rita continues with it as with any lead, with the listing's screening questions.
      const found = (await Promise.all([...new Set(streets)].map(st => admin.from('listings').select('id,title,address,city,neighborhood,asking_price,rooms,sqm,deal_type,user_id,workspace_owner_id,contact_options').ilike('address', `%${st.replace(/[%_]/g, '')}%`).limit(20).then((r: any) => r.data ?? [])))).flat();
      const own = (found as any[]).filter((l, i, a) => a.findIndex(x => x.id === l.id) === i).sort((x, y) => Number(y.user_id === input.user_id || y.workspace_owner_id === input.user_id) - Number(x.user_id === input.user_id || x.workspace_owner_id === input.user_id)).slice(0, streets.length >= 2 ? 2 : 1);
      facts.form_inquiries = own.map(l => ({ title: l.title, address: l.address, city: l.city, price: l.asking_price, rooms: l.rooms, sqm: l.sqm, link: `/p/${l.id}`, screening_questions: Array.isArray(l.contact_options?.questions) ? l.contact_options.questions.slice(0, 4) : [] }));
    }
    // A client request (size, budget, area): the closest matches from Yad2 listings in the system and from the Yad2 feed.
    const budget = Number((text.match(/(\d{1,3}(?:,\d{3})+|\d{6,7})\s*(?:ש"?ח|שקל|₪)?/g) ?? []).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 6).pop() ?? 0);
    const size = Number(text.match(/(\d{2,3})\s*(?:מטר|מ"ר|מ״ר)/)?.[1] ?? 0);
    if (budget || size) {
      const areas = [...text.matchAll(/נווה\s+[א-ת]+|רמת\s+[א-ת]+|קרית\s+[א-ת]+|הדר|כרמל/g)].map(m => m[0]);
      const city = /חיפה/.test(text) || areas.some(a => /נווה שאנן|נווה פז/.test(a)) ? 'חיפה' : (text.match(/ב(תל אביב|ירושלים|חיפה|[א-ת]{3,})/)?.[1] ?? '');
      let q = admin.from('listings').select('id,title,address,city,neighborhood,asking_price,rooms,sqm,source_url').eq('deal_type', 'sale').not('asking_price', 'is', null);
      if (city) q = q.ilike('city', `%${city}%`);
      if (budget) q = q.lte('asking_price', budget).gte('asking_price', Math.round(budget * 0.6));
      // Sizes in imported listings are sometimes wrong (a lot size in place of the flat): the size narrows only when it still leaves results.
      const sized = size ? q.gte('sqm', size - 12).lte('sqm', size + 15) : q;
      if (size) q = sized;
      if (areas.length) q = q.or(areas.map(a => `neighborhood.ilike.%${a}%,address.ilike.%${a}%`).join(','));
      let { data: local } = await q.order('created_at', { ascending: false }).limit(30);
      if (size && !(local ?? []).length) {
        let wide = admin.from('listings').select('id,title,address,city,neighborhood,asking_price,rooms,sqm,source_url').eq('deal_type', 'sale').not('asking_price', 'is', null);
        if (city) wide = wide.ilike('city', `%${city}%`);
        if (budget) wide = wide.lte('asking_price', budget).gte('asking_price', Math.round(budget * 0.6));
        if (areas.length) wide = wide.or(areas.map(a => `neighborhood.ilike.%${a}%,address.ilike.%${a}%`).join(','));
        local = (await wide.order('created_at', { ascending: false }).limit(30)).data;
      }
      const yad2 = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/yad2-search`, { method: 'POST', headers: { Authorization: req.headers.get('Authorization') ?? '', 'Content-Type': 'application/json' }, body: JSON.stringify({ city: city || undefined, max_price: budget || undefined, min_price: budget ? Math.round(budget * 0.6) : undefined, limit: 40 }) }).then(r => r.json()).catch(() => null);
      const fromFeed = ((yad2?.results ?? []) as any[]).filter(r => r.url && (!size || !r.size_sqm || Math.abs(Number(r.size_sqm) - size) <= 15) && (!areas.length || areas.some(a => `${r.title ?? ''} ${r.description ?? ''} ${r.neighborhood ?? ''}`.includes(a))));
      const score = (sqm: number, price: number) => (size && sqm ? Math.abs(sqm - size) / size : 0.2) + (budget && price ? Math.abs(budget - price) / budget / 2 : 0.2);
      const all = [
        ...((local ?? []) as any[]).map(l => ({ title: l.title, address: [l.address, l.neighborhood].filter(Boolean).join(', '), price: l.asking_price, rooms: l.rooms, sqm: l.sqm, link: `/p/${l.id}`, s: score(Number(l.sqm), Number(l.asking_price)) })),
        ...fromFeed.map(r => ({ title: r.title, address: r.address ?? r.city, price: r.price, rooms: r.rooms, sqm: r.size_sqm, link: r.url, s: score(Number(r.size_sqm), Number(r.price)) })),
      ].filter((x, i, arr) => arr.findIndex(y => y.link === x.link) === i).sort((x, y) => x.s - y.s).slice(0, 3);
      facts.client_search = { criteria: { city, areas, budget, size }, best_matches: all.map(({ s, ...x }) => x) };
    }
    // Every listing link leaves as a short TORAFF link named after the place.
    const shorten = async (x: any) => { if (typeof x?.link === 'string' && x.link.startsWith('/')) x.link = await createTrackedLink(admin, { path: x.link, source: 'rita_open_questions', userId: input.user_id, label: x.neighborhood || String(x.address ?? '').split(',')[0] || 'נכס' }); };
    await Promise.all([...(((facts.form_inquiries as any[]) ?? [])), ...((((facts.client_search as any)?.best_matches) as any[]) ?? [])].map(shorten));
    // The link always leads to the next step the message talks about, never to another chat with Rita.
    const clientAsk = !!facts.client_search;
    const link = clientAsk ? await createTrackedLink(admin, { path: '/clients/buyers', source: 'rita_open_questions', userId: input.user_id, label: 'הוספת לקוח' }) : '';
    const yad2Link = clientAsk ? await createTrackedLink(admin, { path: '/properties', source: 'rita_open_questions', userId: input.user_id, label: 'נכסים מיד2' }) : '';
    const { data: person } = await admin.from('profiles').select('full_name,gender').eq('id', input.user_id).maybeSingle();
    const key = Deno.env.get('LOVABLE_API_KEY');
    if (!key) return fail('שירות הבינה אינו זמין');
    const ai = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ model: 'google/gemini-3-flash-preview', temperature: 0.3, messages: [
        { role: 'system', content: `את ריטה מ־TORAFF, כותבת הודעת וואטסאפ אחת למתווך שכבר מחובר לחשבון. פתחי בהתנצלות קצרה על העיכוב בתשובה (משפט אחד). אחר כך עני על כל אחת מהשאלות שלו, שורה או שתיים לכל אחת, רק לפי העובדות שנמסרו לך. אל תמציאי פרטים. form_inquiries: הוא השאיר פרטים בטופס של נכס כדי לראות איך התהליך ממשיך ממנו. כתבי "ראיתי שהשארת פרטים על הנכס ב..." והמשיכי בדיוק כמו עם מתעניין אמיתי: שאלת הצינון הראשונה מתוך screening_questions, ואם אין, שאלה על תקציב, מועד כניסה ומימון. client_search: כתבי את 2 או 3 ההתאמות הטובות ביותר, כל אחת בשורה: כתובת או שכונה, מ״ר, חדרים, מחיר, וקישור למודעה. אם אין התאמות, אמרי זאת והציעי להרחיב את הטווח. רישיון: אם valid אמת, הוא בתוקף בפנקס המתווכים הרשמי; אם הפנקס לא ענה, אמרי שתבדקי שוב ותעדכני. נכס שלא נמצא במערכת: אמרי זאת ובקשי קישור למודעה או כתובת מלאה. ${clientAsk ? `בקשת חיפוש ללקוח: אחרי ההתאמות, לווי אותו לצעד הבא: להוסיף את הלקוח למערכת בקישור ${link} וללחוץ בכרטיס הלקוח על חיפוש נכסים בהתאמה, כך שכל נכס חדש שמתאים יגיע אליו לבד. אחר כך שאלי אם הוא רוצה להוסיף נכסים ישירות מיד 2 בחיפוש חופשי, בקישור ${yad2Link}. כל קישור בשורה נפרדת.` : 'בלי קישור בסוף, רק שאלה אחת קצרה לצעד הבא.'} אל תפני אותו לצ׳אט אחר עם ריטה, השיחה ממשיכה כאן. בלי קישור כניסה, בלי לחזור על יתרונות המערכת, בלי מקפים מחברים. פני אליו בלשון ${person?.gender === 'female' ? 'נקבה' : 'זכר'}.\n\n${RITA_BROKER_RESPONSE_RULES}` },
        { role: 'user', content: JSON.stringify({ name: person?.full_name ?? null, questions: pending, facts }) },
      ] }),
    }).catch(() => null);
    let answer = ai?.ok ? String((await ai.json().catch(() => null))?.choices?.[0]?.message?.content ?? '').trim() : '';
    if (!answer) {
      // Without the AI service Rita still answers, from the facts she found.
      console.warn(`[rita-live] answer_pending ai failed [${ai?.status ?? 'no_response'}]`);
      const fmt = (n: unknown) => Number(n) > 0 ? `${Number(n).toLocaleString('he-IL')} ₪` : '';
      const lines: string[] = [`${person?.full_name?.trim().split(/\s+/)[0] ?? 'היי'}, סליחה על העיכוב בתשובה.`];
      const lic = facts.license as any;
      if (lic) lines.push(lic.valid ? `רישיון ${lic.number}: בתוקף בפנקס המתווכים הרשמי.` : lic.registry_answered ? `רישיון ${lic.number}: לא מצאתי אותו בפנקס המתווכים. כדאי לבדוק שהמספר נכון.` : `רישיון ${lic.number}: פנקס המתווכים לא זמין כרגע, אבדוק שוב ואעדכן.`);
      for (const f of (facts.form_inquiries as any[] | undefined) ?? []) lines.push(`ראיתי שהשארת פרטים על הנכס ב${[f.address, f.city].filter(Boolean).join(', ')}${fmt(f.price) ? ` (${fmt(f.price)})` : ''}. ${f.screening_questions?.[0] ?? 'מה התקציב שלך, ומתי תרצה להיכנס?'}`);
      const cs = facts.client_search as any;
      if (cs) lines.push(cs.best_matches?.length ? `ללקוח שלך מצאתי:\n${cs.best_matches.map((m: any) => `• ${[m.address || m.title, m.sqm ? `${m.sqm} מ״ר` : '', m.rooms ? `${m.rooms} חדרים` : '', fmt(m.price)].filter(Boolean).join(', ')}\n${m.link}`).join('\n')}` : 'ללקוח שלך עוד לא מצאתי התאמה מדויקת. אפשר להרחיב קצת את הטווח?');
      if (clientAsk) lines.push(`כדי שכל נכס חדש שמתאים יגיע אליו לבד, הוסף את הלקוח ולחץ בכרטיס שלו על חיפוש נכסים בהתאמה:\n${link}`, `רוצה להוסיף נכסים ישירות מיד 2 בחיפוש חופשי?\n${yad2Link}`);
      answer = lines.join('\n\n');
    }
    // A preview: the text goes into the chat's message box, to edit and send from there.
    if (input.preview) return json({ ok: true, answer: answer.slice(0, 4000), session_id: wa.id, answered: pending.length });
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/rita-live`, { method: 'POST', headers: { Authorization: req.headers.get('Authorization') ?? '', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin_reply', session_id: wa.id, content: answer.slice(0, 4000) }) }).catch(() => null);
    const out = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !out.ok) return fail(out.message ?? 'השליחה נכשלה');
    return json({ ok: true, answer, answered: pending.length });
  }

  if (input.action === 'admin_reply' || input.action === 'set_mode') {
    if (!userId || !await isSuperAdmin(userId, admin)) return json({ error: 'forbidden' }, 403);
    if (input.action === 'set_mode') {
      const { error } = await admin.from('rita_live_sessions').update({ mode: input.mode, handled_by: input.mode === 'human' ? userId : null }).eq('id', input.session_id).eq('channel', 'sidebar');
      return error ? json({ error: 'update_failed' }, 500) : json({ ok: true, mode: input.mode });
    }
    const fail = (message: string) => json({ error: 'send_failed', message });
    if (!input.content && !input.file) return json({ error: 'invalid_input' }, 400);
    const file = input.file ? { bytes: Uint8Array.from(atob(input.file.base64), c => c.charCodeAt(0)), name: input.file.name, mime: input.file.mime.split(';')[0]! } : null;
    if (file && file.bytes.byteLength > 16 * 1024 * 1024) return fail('הקובץ גדול מדי. אפשר לשלוח עד 16MB');
    const shown = input.content || (file ? `📎 ${file.name}` : '');
    const store = async (path: string) => {
      if (!file) return null;
      const { error } = await admin.storage.from(RITA_MEDIA_BUCKET).upload(path, file.bytes, { contentType: file.mime, upsert: true });
      return error ? null : { kind: ritaMediaKind(file.mime), path, mime: file.mime, name: file.name };
    };
    const { data: target } = await admin.from('rita_live_sessions').select('channel,user_id,phone').eq('id', input.session_id).maybeSingle();
    if (target?.channel === 'whatsapp') {
      // Manual reply into an invited broker's WhatsApp, from the official number, inside Meta's 24 hour window.
      if (!target.user_id) return fail('לא נמצא חשבון לשיחה');
      const [{ data: p }, { data: journey }, { data: contact }] = await Promise.all([
        admin.from('profiles').select('phone').eq('id', target.user_id).maybeSingle(),
        admin.from('broker_outreach_journeys').select('opted_out_at').eq('broker_id', target.user_id).maybeSingle(),
        admin.from('broker_whatsapp_contacts').select('whatsapp_phone').eq('broker_id', target.user_id).limit(1).maybeSingle(),
      ]);
      if (journey?.opted_out_at) return fail('המשתמש ביקש לא לקבל הודעות');
      // The number this conversation actually runs on comes first: the profile phone can be another line (an office number).
      const raw = String(target.phone || contact?.whatsapp_phone || p?.phone || '').replace(/\D/g, '');
      const phone = raw.startsWith('0') ? `972${raw.slice(1)}` : raw;
      if (phone.length < 9) return fail('לא נמצא מספר וואטסאפ למשתמש');
      const windowFail = 'השליחה בוואטסאפ נכשלה. ייתכן שעברו 24 שעות מההודעה האחרונה של המשתמש';
      let messageId = '';
      if (!file) {
        // Text goes through send-whatsapp, which also mirrors it into this transcript.
        const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-whatsapp`, { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone_number: phone, message: input.content, tenant_id: userId, force_official: true }) }).catch(() => null);
        const out = r ? await r.json().catch(() => ({})) : {};
        if (!r?.ok || out.success !== true || !out.message_id) return fail(out.skipped === 'admin_onboarding_silent' ? 'המתווך עוד לא ענה להזמנה ולא נכנס למערכת, ולכן וואטסאפ אליו פתוח רק אחרי שיענה' : out.skipped ? 'השליחה נחסמה למספר הזה' : windowFail);
        messageId = String(out.message_id);
        await admin.from('rita_live_messages').update({ role: 'admin', delivery_status: 'sent' }).eq('external_id', messageId);
      } else {
        // A file leaves as a native WhatsApp image, video, voice or document, with the text as its caption.
        const cfg = await officialWa(admin);
        if (!cfg) return fail('הוואטסאפ הרשמי אינו מוגדר');
        // WhatsApp plays only some audio formats (a browser recording is often webm): others go as a file.
        const detected = ritaMediaKind(file.mime);
        const kind = detected === 'audio' && !/^audio\/(aac|mp4|mpeg|amr|ogg)$/i.test(file.mime) ? 'document' : detected;
        const form = new FormData();
        form.append('messaging_product', 'whatsapp'); form.append('type', file.mime); form.append('file', new Blob([file.bytes], { type: file.mime }), file.name);
        const up = await fetch(`https://graph.facebook.com/${cfg.api_version}/${cfg.phone_number_id}/media`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token}` }, body: form }).then(r => r.json()).catch(() => null);
        if (!up?.id) return fail('העלאת הקובץ לוואטסאפ נכשלה');
        const node: Record<string, unknown> = { id: up.id };
        if (kind !== 'audio' && input.content) node.caption = input.content;
        if (kind === 'document') node.filename = file.name;
        const sent = await fetch(`https://graph.facebook.com/${cfg.api_version}/${cfg.phone_number_id}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: kind, [kind]: node }) }).then(r => r.json()).catch(() => null);
        messageId = String(sent?.messages?.[0]?.id ?? '');
        if (!messageId) return fail(windowFail);
        await admin.rpc('record_rita_whatsapp_message', { _phone: phone, _role: 'assistant', _content: shown, _external_id: messageId, _kind: kind, _user: target.user_id });
        const media = await store(`outbound/${messageId.replace(/[^A-Za-z0-9_-]/g, '')}`);
        await admin.from('rita_live_messages').update({ role: 'admin', delivery_status: 'sent', media }).eq('external_id', messageId);
      }
      await admin.from('rita_live_sessions').update({ last_role: 'admin' }).eq('id', input.session_id);
      return json({ ok: true });
    }
    if (target?.channel !== 'sidebar') return json({ error: 'not_found' }, 404);
    const now = new Date().toISOString();
    const media = await store(`sidebar/${crypto.randomUUID()}`);
    if (file && !media) return fail('שמירת הקובץ נכשלה');
    const { error } = await admin.from('rita_live_messages').insert({ session_id: input.session_id, role: 'admin', content: shown, created_at: now, media });
    if (error) return json({ error: 'send_failed' }, 500);
    await admin.from('rita_live_sessions').update({ mode: 'human', handled_by: userId, last_message: shown.slice(0, 300), last_role: 'admin', last_message_at: now }).eq('id', input.session_id);
    return json({ ok: true });
  }

  // Participant actions: a signed-in user owns one session; a visitor owns the session of their browser token.
  const hash = !userId && input.visitor_token ? await sha(input.visitor_token) : null;
  if (!userId && !hash) return json({ error: 'missing_identity' }, 400);
  const find = () => (userId ? admin.from('rita_live_sessions').select('id,mode,last_message_at').eq('user_id', userId).eq('channel', 'sidebar') : admin.from('rita_live_sessions').select('id,mode,last_message_at').eq('visitor_token_hash', hash)).order('created_at', { ascending: false }).limit(1).maybeSingle();
  let { data: session } = await find();

  if (input.action === 'poll') {
    if (!session) return json({ mode: 'ai', messages: [] });
    let q = admin.from('rita_live_messages').select('id,content,created_at').eq('session_id', session.id).eq('role', 'admin').order('created_at').limit(50);
    if (input.after) q = q.gt('created_at', input.after);
    const { data } = await q;
    return json({ session_id: session.id, mode: session.mode, messages: data ?? [] });
  }

  let created = false;
  // A chat idle for six hours is treated as finished; the next user message starts (and announces) a new one.
  if (session && session.mode === 'ai' && Date.now() - Date.parse(session.last_message_at) > 6 * 3600_000) session = null;
  if (!session) {
    if (input.role !== 'user') return json({ ok: true, skipped: true });
    const { data, error } = await admin.from('rita_live_sessions').insert(userId ? { user_id: userId } : { visitor_token_hash: hash }).select('id,mode,last_message_at').single();
    if (error) { ({ data: session } = await find()); if (!session) return json({ error: 'create_failed' }, 500); }
    else { session = data; created = true; }
  }
  if (input.role === 'assistant') input.content = stripStrayReplyPrefix(input.content);
  if (input.role === 'assistant' && session!.mode === 'human') return json({ ok: true, mode: 'human' });
  const now = new Date().toISOString();
  // The same message logged twice (a retry, two open tabs, a double tap) is kept once, so the chat and the history never show it twice.
  const { data: twin } = await admin.from('rita_live_messages').select('id').eq('session_id', session!.id).eq('role', input.role).eq('content', input.content)
    .gte('created_at', new Date(Date.now() - 20_000).toISOString()).limit(1).maybeSingle();
  if (twin) return json({ ok: true, session_id: session!.id, mode: session!.mode, duplicate: true });
  const { data: logged } = await admin.from('rita_live_messages').insert({ session_id: session!.id, role: input.role, content: input.content, created_at: now }).select('id').single();
  if (input.role === 'user' && logged?.id && wantsHuman(input.content) && !(userId && await isSuperAdmin(userId, admin))) {
    const job = humanHandoff(admin, session!.id, logged.id, userId).catch(e => console.error('rita-live handoff failed', e));
    (globalThis as any).EdgeRuntime?.waitUntil?.(job) ?? await job;
  }
  await admin.from('rita_live_sessions').update({ last_message: input.content.slice(0, 300), last_role: input.role, last_message_at: now }).eq('id', session!.id);
  if (created) {
    let who = 'מבקר אנונימי';
    if (userId) { const { data: p } = await admin.from('profiles').select('full_name').eq('id', userId).maybeSingle(); who = p?.full_name?.trim() || 'משתמש רשום'; }
    if (!(userId && await isSuperAdmin(userId, admin))) { const job = notifyAdmins(admin, session!.id, who, input.content).catch(e => console.error('rita-live notify failed', e)); (globalThis as any).EdgeRuntime?.waitUntil?.(job) ?? await job; }
  }
  return json({ ok: true, session_id: session!.id, mode: session!.mode });
});
