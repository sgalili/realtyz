import { z } from 'zod';
import { normalizeRitaPhone, concisePublicText } from './ritaVoice';
import type { RitaAdmin } from './ritaVoiceSecurity.server';

export const ritaWhatsappLinksSchema = z.object({
  rita_call_context_id: z.string().uuid(),
  lead_phone: z.string().min(7).max(40),
  first_name: z.string().trim().max(80).optional(),
  property_ids: z.array(z.string().uuid()).min(1).max(3),
  confirmed: z.literal(true),
}).strict();

export function authorizeRitaLinkRequest(context: { lead_phone: string | null; workspace_owner_id: string | null; status: string; dynamic_variables: unknown; source_context: unknown }, input: z.infer<typeof ritaWhatsappLinksSchema>) {
  const variables = (context.dynamic_variables ?? {}) as Record<string, unknown>;
  const source = (context.source_context ?? {}) as Record<string, unknown>;
  if (!context.workspace_owner_id || !['active', 'pending', 'initiated', 'queued'].includes(context.status)) throw new Error('Invalid active call context');
  if (variables['is_test_call'] === true || variables['is_test_call'] === 'true') throw new Error('Invalid: test calls cannot send WhatsApp messages');
  const phone = normalizeRitaPhone(context.lead_phone);
  if (!phone || normalizeRitaPhone(input.lead_phone) !== phone) throw new Error('Invalid caller phone');
  const matched = Array.isArray(source['searched_property_ids']) ? source['searched_property_ids'] : [];
  if (input.property_ids.some(id => !matched.includes(id))) throw new Error('Invalid: property was not returned by this call search');
  return phone;
}

export function buildRitaPropertyLinksMessage(name: string, rows: Array<{ id: string; title: string; price: number | null; deal_type: string }>): string {
  return [`שלום${name ? ` ${concisePublicText(name, 80)}` : ''}, כאן ריטה מטוֹרָאף.`, 'בהמשך לבקשה בשיחה, אלו הקישורים לנכסים שעליהם דיברנו:', '',
    ...rows.flatMap((row, index) => [`${index + 1}. ${row.title}`, row.price ? `מחיר: ₪${row.price.toLocaleString('he-IL')}${row.deal_type === 'rent' ? ' לחודש' : ''}` : 'מחיר לא צוין', `https://toraff.co.il/p/${row.id}`, ''])].join('\n').trim();
}

export async function sendRitaWhatsappLinks(admin: RitaAdmin, raw: unknown) {
  const input = ritaWhatsappLinksSchema.parse(raw);
  const { data: context, error: contextError } = await admin.from('rita_call_contexts').select('*').eq('id', input.rita_call_context_id).single();
  if (contextError || !context) throw new Error('Missing call context');
  const phone = authorizeRitaLinkRequest(context, input);
  const ids = [...new Set(input.property_ids)].sort();
  const { data: properties, error } = await admin.from('listings').select('id,property_title,address,asking_price,deal_type')
    .in('id', ids).eq('status', 'live').is('canonical_duplicate_of', null).or('is_published.eq.true,affiliate_enabled.eq.true').limit(3);
  if (error) throw error;
  if (properties?.length !== ids.length) throw new Error('Invalid: property is no longer public');
  const name = context.full_name?.trim().split(/\s+/)[0] || input.first_name || '';
  const message = buildRitaPropertyLinksMessage(name, properties.map(row => ({ id: row.id, title: concisePublicText(row.property_title || row.address, 140), price: row.asking_price, deal_type: row.deal_type || '' })));
  // Voice model flags are not human approval of the full rendered body.
  return { success: false, status: 'approval_required', message: `האם התכוונת שאשלח עכשיו הודעת וואטסאפ אל ${phone}?\n\n${message}\n\nההודעה לא נשלחה. נדרש אישור מפורש בחלון הלקוחות במערכת.` };
}

// Anything Rita says she is sending during a call goes out right then, from Rita's official WhatsApp.
export const RITA_INFO_ITEMS = {
  pricing: { label: 'מחירון הקרדיטים', url: 'https://toraff.co.il/pricing' },
  signup: { label: 'כניסה והרשמה', url: 'https://toraff.co.il/auth' },
  faq: { label: 'שאלות ותשובות', url: 'https://toraff.co.il/faq' },
  home: { label: 'האתר של TORAFF', url: 'https://toraff.co.il' },
  wallet: { label: 'הארנק שלך', url: 'https://toraff.co.il/wallet' },
} as const;
export type RitaInfoItem = keyof typeof RITA_INFO_ITEMS;

export const ritaWhatsappInfoSchema = z.object({
  rita_call_context_id: z.string().uuid(),
  lead_phone: z.string().min(7).max(40),
  first_name: z.string().trim().max(80).optional(),
  items: z.array(z.enum(['pricing', 'signup', 'faq', 'home', 'wallet'])).min(1).max(5),
  /** chat: only into the caller's Rita chat in the app (in-app voice talks), no WhatsApp. */
  deliver: z.enum(['whatsapp', 'chat']).optional(),
}).strict();

export const RITA_INFO_TEMPLATE = 'toraff_rita_checkin_v1';
/** The links in one line, for the approved template's free slot (Meta values carry no line breaks). */
export function buildRitaInfoLine(items: RitaInfoItem[]): string {
  return `כמו שהבטחתי בשיחה: ${[...new Set(items)].map(key => `${RITA_INFO_ITEMS[key].label}: ${RITA_INFO_ITEMS[key].url}`).join(' | ')}`;
}

export function buildRitaInfoMessage(name: string, items: RitaInfoItem[]): string {
  const unique = [...new Set(items)];
  return [`שלום${name ? ` ${concisePublicText(name, 80)}` : ''}, כאן ריטה מטוֹרָאף.`, 'כמו שאמרתי בשיחה, הנה מה שהבטחתי לשלוח:', '',
    ...unique.flatMap(key => [`${RITA_INFO_ITEMS[key].label}:`, RITA_INFO_ITEMS[key].url, '']), 'אפשר לכתוב לי כאן בכל שאלה.'].join('\n').trim();
}

export async function sendRitaWhatsappInfo(admin: RitaAdmin, raw: unknown) {
  const input = ritaWhatsappInfoSchema.parse(raw);
  const { data: context, error: contextError } = await admin.from('rita_call_contexts').select('*').eq('id', input.rita_call_context_id).single();
  if (contextError || !context) throw new Error('Missing call context');
  if (!['active', 'pending', 'initiated', 'queued'].includes(context.status)) throw new Error('Invalid active call context');
  const phone = normalizeRitaPhone(context.lead_phone);
  if (!phone || normalizeRitaPhone(input.lead_phone) !== phone) throw new Error('Invalid caller phone');
  const name = context.full_name?.trim().split(/\s+/)[0] || input.first_name || '';
  let message = buildRitaInfoMessage(name, input.items);
  // A call with no workspace (a test or platform call) sends from the platform's official number, owned by a Super Admin.
  let tenant = context.workspace_owner_id as string | null;
  if (!tenant) {
    // The Super Admin who owns Rita's voice agent also owns her official number.
    const { data: va } = await (admin as any).from('voice_agents').select('user_id').not('elevenlabs_agent_id', 'is', null).limit(1).maybeSingle();
    tenant = (va as { user_id?: string } | null)?.user_id ?? null;
  }
  // Same transport as the invitation flow: a direct call with the service key, which send-whatsapp accepts as an internal caller.
  const send = async (body: Record<string, unknown>): Promise<{ ok: boolean; why: string | null }> => {
    const key = process.env['SUPABASE_SERVICE_ROLE_KEY']; const url = process.env['SUPABASE_URL'];
    if (!key || !url) return { ok: false, why: 'missing_service_config' };
    try {
      const res = await fetch(`${url}/functions/v1/send-whatsapp`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: phone, tenant_id: tenant ?? undefined, force_official: true, ...body }), signal: AbortSignal.timeout(15_000) });
      const raw = await res.text();
      let data: { success?: boolean; error?: string } = {};
      try { data = JSON.parse(raw); } catch { /* not JSON */ }
      return res.ok && data.success === true ? { ok: true, why: null } : { ok: false, why: `${res.status} ${(data.error ?? raw).slice(0, 380)}` };
    } catch (e) { return { ok: false, why: e instanceof Error ? e.message : 'fetch_failed' }; }
  };
  // Free text reaches only someone who wrote in the last 24 hours; otherwise the same links go in Rita's approved check in template.
  // One send per link per call: a "not arrived yet" is a delivery delay, so a repeat request never sends it twice.
  const sourceContext = (context.source_context ?? {}) as Record<string, unknown>;
  const already = (sourceContext['info_sent'] ?? {}) as Record<string, string>;
  const inApp = sourceContext['channel'] === 'app_voice' && typeof sourceContext['requested_by'] === 'string' && !!context.workspace_owner_id;
  const putInChat = async (items: RitaInfoItem[]) => {
    const chatText = ['הנה מה שביקשת בשיחה:', '', ...items.flatMap(key => [`${RITA_INFO_ITEMS[key].label}:`, RITA_INFO_ITEMS[key].url, ''])].join('\n').trim();
    const threadId = typeof sourceContext['thread_id'] === 'string' ? sourceContext['thread_id'] : null;
    await (admin as any).from('ai_drawer_history').insert({ user_id: sourceContext['requested_by'], workspace_owner_id: context.workspace_owner_id, role: 'assistant', content: chatText,
      payload: { source: 'voice_info', channel: 'voice', rita_call_context_id: input.rita_call_context_id }, ...(threadId ? { thread_id: threadId } : {}) });
  };
  // Asked for the link "here in the chat": it goes only into the app chat, as a tappable link, every time it is asked.
  // Inside the app (voice talk or chat) a link always goes into the chat, never to WhatsApp, unless the caller asked for WhatsApp by name.
  if (input.deliver === 'chat' || (inApp && input.deliver !== 'whatsapp')) {
    if (!inApp) return { success: false, status: 'failed', message: 'אין צ׳אט פתוח בשיחה הזאת. הציעי לשלוח בוואטסאפ במקום, ואל תגידי שנשלח.' };
    await putInChat([...new Set(input.items)]);
    return { success: true, status: 'in_app', message: 'הקישור מופיע עכשיו בצ׳אט של ריטה באפליקציה, כקישור שאפשר ללחוץ עליו. אמרי זאת במשפט אחד, אל תקריאי את הכתובת ואל תזכירי וואטסאפ.' };
  }
  const fresh = [...new Set(input.items)].filter(item => !already[item]);
  if (!fresh.length) return { success: true, status: 'sent', message: `הקישור הזה כבר נשלח בשיחה הזאת ולא נשלח שוב. אמרי במשפט אחד שכבר שלחת, ושאם זה לא מגיע הכול נמצא גם באתר טוֹרָאף${sourceContext['channel'] === 'app_voice' ? ' וגם בצ׳אט של ריטה באפליקציה' : ''}. אל תשלחי שוב.` };
  if (fresh.length !== input.items.length) { input.items = fresh as typeof input.items; message = buildRitaInfoMessage(name, input.items); }
  // An in-app voice call also gets the links in the caller's Rita chat, which works even when Meta holds a WhatsApp message back.
  if (inApp) await putInChat(input.items);
  const inAppLine = inApp ? ' הקישור מופיע עכשיו גם בצ׳אט של ריטה באפליקציה, אמרי זאת.' : '';
  const free = await send({ message });
  const sent = free.ok ? free : await send({ template_id: RITA_INFO_TEMPLATE, template_language: 'he', template_components: [{ type: 'body', parameters: [
    { type: 'text', text: name || 'שלום' }, { type: 'text', text: buildRitaInfoLine(input.items) },
  ] }] });
  if (!sent.ok) await admin.from('integration_error_logs').insert({ integration: 'whatsapp', function_name: 'sendRitaWhatsappInfo', error_message: String(sent.why ?? free.why ?? 'send_failed').slice(0, 500), context: { rita_call_context_id: input.rita_call_context_id, items: input.items, free_error: free.why } } as never);
  const ok = sent.ok;
  if (ok || inApp) {
    const stamp = new Date().toISOString();
    await admin.from('rita_call_contexts').update({ source_context: { ...sourceContext, info_sent: { ...already, ...Object.fromEntries(input.items.map(i => [i, stamp])) } } } as never).eq('id', input.rita_call_context_id);
  }
  return ok
    ? { success: true, status: 'sent', message: `שלחתי מהוואטסאפ הרשמי של ריטה. אמרי במשפט אחד: "שלחתי לך בוואטסאפ, ואם זה לא מגיע תוך כמה דקות, הכול נמצא גם באתר טוֹרָאף". אל תבטיחי שההודעה הגיעה. אל תשלחי שוב באותה שיחה, גם אם עוד לא הגיעה.${inAppLine}` }
    : { success: inApp, status: inApp ? 'in_app' : 'failed', message: inApp
      ? 'הוואטסאפ לא יצא כרגע, אבל הקישור מופיע עכשיו בצ׳אט של ריטה באפליקציה. אמרי זאת במשפט אחד, ושהכול נמצא גם באתר טוֹרָאף. אל תגידי שנשלח בוואטסאפ ואל תנסי שוב.'
      : 'השליחה נכשלה. אל תגידי שנשלח ואל תנסי שוב. אמרי פעם אחת, במשפט אחד, שיש תקלה בשליחה כרגע ושהצוות ישלח את הקישור בהמשך, ושהמחירון נמצא באתר טוֹרָאף בעמוד המחירון. אל תחזרי על הסבר שכבר אמרת.' };
}
