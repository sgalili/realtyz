import { isVisitorIntroduction, hasPropertyIdentity } from './visitorWhatsAppPolicy.ts';
import { createResponsesCall } from './visitorWaResponses.ts';
import { VISITOR_WA_PROMPT } from './visitorWaPrompt.ts';
import { brokerIntroduction, newBrokerContactOpening, readRitaPlatformMode, RITA_BROKER_KNOWLEDGE, RITA_BROKER_RESPONSE_RULES } from './ritaBrokerMessaging.ts';
import { sendRitaOpening, orderedRitaSend } from './ritaOpeningFlow.ts';
import { isPersonalWaSetupRequest, personalWaSetupReply } from './personalWaOnboarding.ts';
import { stripStrayReplyPrefix } from './ritaReplyClean.ts';
import { ritaAppGuideBlock, ritaAccountContextLine } from './ritaAppMap.ts';
import { ritaKnowledgeBlock } from './ritaKnowledgeLibrary.ts';
import { ritaLearnedAnswersBlock } from './ritaLivePrices.ts';
import { notifyRitaTeamQuestion, ritaConfusionQuestion } from './ritaLearning.ts';

/** Only called after a verified Meta signature or service-only internal dispatch. */
export async function isVisitorWhatsApp(admin: any, phone: string, text: string): Promise<boolean> {
  if (hasPropertyIdentity(text)) return false;
  if (isPersonalWaSetupRequest(text)) return true;
  if (isVisitorIntroduction(text)) return true;
  const { data, error } = await admin.from('visitor_whatsapp_sessions').select('phone').eq('phone', phone).maybeSingle();
  if (error) throw new Error('visitor_session_lookup_failed');
  return Boolean(data);
}

export async function handleVisitorWhatsApp(admin: any, input: {
  phone: string; name?: string | null; text: string; messageId?: string; officialPhoneNumberId?: string;
  /** A number no workspace ever wrote to: opens a visitor conversation with any first text. */
  newContact?: boolean;
}, request?: Request): Promise<boolean> {
  const startedAt = Date.now();
  if (!input.newContact && !await isVisitorWhatsApp(admin, input.phone, input.text)) return false;
  const { data: openSession, error: openSessionError } = input.newContact ? await admin.from('visitor_whatsapp_sessions').select('phone').eq('phone', input.phone).maybeSingle() : { data: null, error: null };
  if (openSessionError) throw new Error('visitor_session_lookup_failed');
  const introduction = isVisitorIntroduction(input.text) || (Boolean(input.newContact) && !openSession);
  if (!input.messageId || input.text.length > 3000 || !/^[0-9]{8,15}$/.test(input.phone)) {
    console.error('[visitor-whatsapp] invalid_inbound', { has_message_id: Boolean(input.messageId), phone_last4: input.phone.slice(-4) });
    return true;
  }
  const { data: claim, error } = await admin.rpc('claim_visitor_whatsapp_message', {
    _phone: input.phone, _name: input.name ?? '', _text: input.text,
    _message_id: input.messageId, _introduction: introduction,
  });
  if (error) throw new Error('visitor_claim_failed');
  if (claim !== 'claimed') return claim !== 'not_visitor';
  const mode = await readRitaPlatformMode(admin);
  const brokerOnly = mode === 'brokers_only';
  const finish = async (values: Record<string, unknown>) => {
    const { error } = await admin.from('visitor_whatsapp_messages').update(values).eq('message_id', input.messageId).eq('phone', input.phone);
    if (error) throw new Error('visitor_result_save_failed');
  };
  const sendReply = async (reply: string) => {
    const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-whatsapp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
      body: JSON.stringify({ phone_number: input.phone, message: reply.slice(0, 3900), force_official: true,
        visitor_reply_message_id: input.messageId, official_phone_number_id: input.officialPhoneNumberId }),
      signal: AbortSignal.timeout(12000),
    });
    const body = await response.json().catch(() => ({}));
    const accepted = response.ok && body.success === true;
    await finish(accepted ? { state: 'sent', reply } : { state: 'failed', error_code: String(body.skipped ?? body.error ?? `official_send_${response.status}`).slice(0, 200) });
    console[accepted ? 'info' : 'error']('[visitor-whatsapp] reply_result', { message_id: input.messageId, phone_last4: input.phone.slice(-4), status: response.status, accepted, elapsed_ms: Date.now() - startedAt, reason: body.skipped ?? null });
  };
  if (isPersonalWaSetupRequest(input.text)) {
    await sendReply(personalWaSetupReply());
    return true;
  }
  // Public, deterministic welcome: no private tools, no AI queue or paid-provider wait.
  if (introduction) {
    try {
      const reply=brokerOnly && input.newContact && !isVisitorIntroduction(input.text) ? newBrokerContactOpening(input.name) : brokerOnly ? 'האם תרצה שאשלח לך קישור להתחברות?' : 'היי, כאן ריטה מTORAFF.\n\n🏠 לוח נכסים ושיתופי פעולה במקום אחד\n\n💬 ניהול פניות ושיחות\n\n📢 פרסום וקמפיינים\n\n📋 משימות וחתימות דיגיטליות\n\n🤖 ריטה כאן כדי לעזור לך להכיר את המערכת\n\nכניסה לTORAFF:\nhttps://toraff.co.il/auth';
      const send=async (payload:Record<string,unknown>)=>{
        const response=await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-whatsapp`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
        const raw=await response.text();
        if(!response.ok)throw new Error(`WhatsApp rejected (${response.status}): ${raw}`);
        const result=JSON.parse(raw);
        if(!result.success||!result.message_id)throw new Error(result.error??'missing_message_id');
        return result.message_id;
      };
      const routing={force_official:true,visitor_reply_message_id:input.messageId,...(input.officialPhoneNumberId?{official_phone_number_id:input.officialPhoneNumberId}:{})};
      if(brokerOnly)await orderedRitaSend(admin,{flow:`visitor-opening:${input.messageId}`,step:'text',phone:input.phone,owner:null,payload:{...routing,phone_number:input.phone,message:reply}},send);
      else await sendRitaOpening(admin,{flow:`visitor-opening:${input.messageId}`,phone:input.phone,owner:null,mode,text:reply,routing},send);
      await finish({state:'sent',reply});
    } catch (error) {
      await finish({ state: 'failed', error_code: 'welcome_send_unresolved' });
      console.error('[visitor-whatsapp] welcome_send_unresolved', { message_id: input.messageId, phone_last4: input.phone.slice(-4), elapsed_ms: Date.now() - startedAt });
    }
    return true;
  }
  // Paused access survives page reloads/process restarts; no automatic provider probes.
  const { data: blocks, error: blockError } = await admin.from('visitor_whatsapp_messages').select('message_id').eq('state', 'blocked').limit(1);
  if (blockError) throw new Error('visitor_access_check_failed');
  if (blocks?.length) { await finish({ state: 'failed', error_code: 'visitor_ai_paused' }); return true; }
  const key = Deno.env.get('LOVABLE_API_KEY');
  if (!key) { await finish({ state: 'failed', error_code: 'ai_configuration_missing' }); return true; }
  // Several messages in a row get one combined answer: wait a moment and leave the reply to the newest message,
  // whose history then shows every earlier question that is still unanswered.
  await new Promise((resolve) => setTimeout(resolve, 6000));
  const { data: own } = await admin.from('visitor_whatsapp_messages').select('created_at').eq('message_id', input.messageId).eq('phone', input.phone).maybeSingle();
  if (own?.created_at) {
    const { data: newer } = await admin.from('visitor_whatsapp_messages').select('message_id').eq('phone', input.phone).gt('created_at', own.created_at).limit(1);
    if (newer?.length) { await finish({ state: 'sent', error_code: 'merged_into_next' }); return true; }
  }
  try {
    const { data: rows, error: historyError } = await admin.from('visitor_whatsapp_messages')
      .select('content, reply').eq('phone', input.phone).order('created_at', { ascending: false }).limit(12);
    if (historyError) throw new Error('visitor_history_failed');
    const messages = (rows ?? []).reverse().flatMap((row: { content: string; reply?: string }) => [
      { role: 'user' as const, content: row.content },
      ...(row.reply ? [{ role: 'assistant' as const, content: stripStrayReplyPrefix(row.reply) }] : []),
    ]);
    const knownBroker = await knownBrokerContext(admin, input.phone);
    // Brokers get the shared app map and the team's learned answers; confusion or a repeated question goes to the Super Admin bell.
    const knowledgeText = messages.filter((m: { role: string }) => m.role === 'user').slice(-2).map((m: { content: string }) => m.content).join('\n');
    const brokerGuide = brokerOnly ? `\n${ritaAppGuideBlock()}\n${ritaKnowledgeBlock('broker', knowledgeText)}\n${await ritaLearnedAnswersBlock(admin)}` : `\n${ritaKnowledgeBlock('lead', knowledgeText)}`;
    if (brokerOnly) {
      const confusion = ritaConfusionQuestion(messages.filter((m: { role: string }) => m.role === 'user').map((m: { content: string }) => m.content), [input.name]);
      if (confusion) void notifyRitaTeamQuestion(admin, { question: confusion, channel: 'וואטסאפ רשמי' });
    }
    const call = createResponsesCall(request ?? new Request('https://toraff.co.il'), {
      baseURL: 'https://ai.gateway.lovable.dev/v1', apiKey: key, model: 'openai/gpt-6-astra',
    }, messages, brokerOnly ? `${RITA_BROKER_KNOWLEDGE}\n${RITA_BROKER_RESPONSE_RULES}\nהיסטוריית השיחה ציבורית בלבד, ללא מידע פרטי או כלי ביצוע. אין להבטיח שהקלטה נשלחה ללא תוצאת שליחה אמיתית. לאחר אישור נפרד לקישור ניתן למסור את קישור הכניסה הציבורי https://toraff.co.il/auth בלבד; אין להמציא קישור אישי או חשבון.${knownBroker}${brokerGuide}` : VISITOR_WA_PROMPT);
    const reply = stripStrayReplyPrefix(await call.text()).trim();
    if (!reply) { await finish({ state: 'failed', error_code: 'empty_or_refused_response' }); return true; }
    await sendReply(reply);
  } catch (error) {
    const status = Number((error as { statusCode?: number })?.statusCode ?? 0);
    await finish({ state: [402, 403].includes(status) ? 'blocked' : 'failed', error_code: status ? `ai_${status}` : 'visitor_reply_failed' });
    console.error('[visitor-whatsapp] reply failed', { status, phone_last4: input.phone.slice(-4) });
  }
  return true;
}
/** The broker behind a WhatsApp number: the profile phone in any format, else the WhatsApp number we saved for them, else their Rita chat. */
async function brokerByAnyPhone(admin: any, phone: string): Promise<{ id: string; full_name: string | null } | null> {
  const tail = String(phone ?? '').replace(/\D/g, '').slice(-9);
  if (tail.length < 9) return null;
  const variants = [`0${tail}`, `972${tail}`, `+972${tail}`, `0${tail.slice(0, 2)}-${tail.slice(2)}`];
  const one = async (ids: string[]) => {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length !== 1) return null;
    const { data } = await admin.from('profiles').select('id,full_name').eq('id', unique[0]).maybeSingle();
    return data ?? null;
  };
  const { data: byPhone } = await admin.from('profiles').select('id').in('phone', variants).limit(3);
  const p1 = await one((byPhone ?? []).map((r: { id: string }) => r.id)); if (p1) return p1;
  const { data: byWa } = await admin.from('broker_whatsapp_contacts').select('broker_id').in('whatsapp_phone', variants).limit(3);
  const p2 = await one((byWa ?? []).map((r: { broker_id: string }) => r.broker_id)); if (p2) return p2;
  const { data: bySession } = await admin.from('rita_live_sessions').select('user_id').in('phone', variants).not('user_id', 'is', null).limit(3);
  return one((bySession ?? []).map((r: { user_id: string }) => r.user_id));
}
/** A registered broker writing to the official number: Rita must not treat them as a new contact. Counts, role and onboarding step only. */
async function knownBrokerContext(admin: any, phone: string): Promise<string> {
  try {
    const profile = await brokerByAnyPhone(admin, phone);
    if (!profile) return '';
    const [{ count }, roles, onboarding] = await Promise.all([
      admin.from('listings').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', profile.id).is('canonical_duplicate_of', null),
      admin.from('user_roles').select('role').eq('user_id', profile.id),
      admin.from('admin_broker_onboarding').select('first_login_at,import_source').eq('user_id', profile.id).maybeSingle(),
    ]);
    const first = String(profile.full_name ?? '').trim().split(/\s+/)[0] ?? '';
    const listings = Number(count ?? 0);
    const roleNames = ((roles?.data ?? []) as { role: string }[]).map((r) => r.role);
    const invited = Boolean(onboarding?.data?.import_source);
    const loggedIn = Boolean(onboarding?.data?.first_login_at);
    const nextStep = invited && !loggedIn
      ? 'הזכירי שהצעד הבא הוא כניסה לחשבון דרך קישור הכניסה שנשלח אליו.'
      : 'הוא כבר עובד במערכת: עני לשאלתו עם הקישור המדויק מהמפה והצעד הבא שלו.';
    return `\nהפונה הוא מתווך שכבר רשום אצלנו${first ? `, שמו הפרטי ${first}` : ''}${listings > 0 ? `, ובחשבון שלו כבר יש ${listings} נכסים שיובאו` : ''}. זה לא מתווך חדש: אל תשאלי אם יש לו נכסים ביד 2 ואל תציעי ייבוא או הרשמה. ${nextStep}\n${ritaAccountContextLine({ roles: roleNames.filter((r) => r !== 'super_admin'), superAdmin: false, importedListings: listings, invited, firstLoginAt: onboarding?.data?.first_login_at ?? null })}`;
  } catch {
    return '';
  }
}
