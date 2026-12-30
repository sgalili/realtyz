import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { buildRitaDynamicVariables, normalizeRitaGender, ritaOpeningGreeting, ritaPhoneE164, ritaProviderVariables, type RitaCallRole } from './ritaVoice';
import { ritaPronunciationLocators } from './ritaHebrewSpeech';
import { getRitaRuntime, type RitaAdmin } from './ritaVoiceSecurity.server';
import { requireRitaStartupBalance } from './ritaVoiceQuota.server';

/** Longest single in-app voice conversation, also capped by what the wallet can pay for. */
export const RITA_APP_VOICE_MAX_SECONDS = 1800;

const startSchema = z.object({ thread_id: z.string().uuid().nullish() });
const bindSchema = z.object({ context_id: z.string().uuid(), conversation_id: z.string().trim().min(1).max(160) });

function json(value: unknown): NonNullable<Json> {
  return (JSON.parse(JSON.stringify(value ?? {})) ?? {}) as NonNullable<Json>;
}

/** Seconds the wallet can pay for at the per minute price, rounded down to whole minutes. */
export function affordableVoiceSeconds(balanceIls: number, priceAgorot: number): number {
  if (!(priceAgorot > 0)) return RITA_APP_VOICE_MAX_SECONDS;
  const minutes = Math.floor((Math.max(0, balanceIls) * 100) / priceAgorot);
  return Math.min(RITA_APP_VOICE_MAX_SECONDS, minutes * 60);
}

/** Short background from the open app conversation, so the voice session continues it. */
export function appChatBackground(rows: Array<{ role: string | null; content: string | null }>): string {
  const lines = rows
    .filter(row => row.content && (row.role === 'user' || row.role === 'assistant'))
    .map(row => `${row.role === 'user' ? 'המשתמש' : 'ריטה'}: ${String(row.content).replace(/\s+/g, ' ').slice(0, 280)}`);
  if (!lines.length) return '';
  return `זו שיחה קולית מתוך האפליקציה, המשך ישיר של הצ'אט הפתוח. רקע אחרון מהצ'אט:\n${lines.join('\n')}`;
}

export async function startRitaAppVoiceSession(args: { admin: RitaAdmin; userClient: SupabaseClient<Database>; userId: string; rawInput: unknown }) {
  const { admin, userClient, userId } = args;
  const input = startSchema.parse(args.rawInput ?? {});
  const { data: owner, error: ownerError } = await userClient.rpc('current_workspace_owner');
  if (ownerError || !owner) throw new Error('לא נמצא מרחב עבודה פעיל');

  const [{ data: price }, { data: wallet, error: walletError }] = await Promise.all([
    // Own in-app price; until its migration runs, the phone price stands in.
    admin.from('action_pricing').select('action_key,price_agorot,label_he').in('action_key', ['ai_voice_app_minute', 'ai_call_minute']).then(r => ({ ...r, data: r.data?.find(x => x.action_key === 'ai_voice_app_minute') ?? r.data?.find(x => x.action_key === 'ai_call_minute') ?? null })),
    userClient.rpc('get_my_wallet'),
  ]);
  if (walletError) throw new Error('לא ניתן לבדוק את יתרת הקרדיטים');
  const priceAgorot = Number(price?.price_agorot ?? 0);
  const balance = Number((wallet as { balance_ils?: unknown } | null)?.balance_ils ?? 0);
  const maxSeconds = affordableVoiceSeconds(balance, priceAgorot);
  if (maxSeconds < 60) throw new Error('אין מספיק קרדיטים לדקת שיחה עם ריטה');

  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('ElevenLabs אינו מחובר לפרויקט');
  await requireRitaStartupBalance(key);
  const runtime = await getRitaRuntime(admin);

  const [{ data: me }, { data: officeProfile }, { data: brand }, { data: broker }] = await Promise.all([
    admin.from('profiles').select('full_name,gender,phone').eq('id', userId).maybeSingle(),
    admin.from('profiles').select('full_name,broker_byline').eq('id', owner).maybeSingle(),
    admin.from('white_label_settings').select('agency_name').eq('user_id', owner).maybeSingle(),
    userClient.from('user_roles').select('user_id').eq('user_id', userId).in('role', ['agent', 'managing_broker', 'lead_agent']).limit(1).maybeSingle(),
  ]);
  let history = admin.from('ai_drawer_history').select('role,content').eq('user_id', userId).eq('workspace_owner_id', owner);
  if (input.thread_id) history = history.eq('thread_id' as never, input.thread_id as never);
  const { data: recent } = await history.order('created_at', { ascending: false }).limit(10);

  // The two AI call prices go into the call itself, from the live price list, so Rita never mixes them up or guesses.
  const [{ data: callPrices }, { data: conv }] = await Promise.all([
    (admin as any).from('action_pricing').select('action_key,price_agorot').in('action_key', ['ai_call_minute', 'ai_voice_app_minute']),
    (admin as any).from('credit_conversion_settings').select('credits_per_ils').eq('id', true).maybeSingle(),
  ]);
  const perIls = Number((conv as { credits_per_ils?: number } | null)?.credits_per_ils) > 0 ? Number((conv as { credits_per_ils: number }).credits_per_ils) : 4;
  const creditsOf = (key: string) => { const row = ((callPrices ?? []) as { action_key: string; price_agorot: number }[]).find(r => r.action_key === key); return row ? Math.round(Number(row.price_agorot) / 100 * perIls * 100) / 100 : null; };
  const phoneCredits = creditsOf('ai_call_minute'), appCredits = creditsOf('ai_voice_app_minute');
  const priceFacts = phoneCredits != null && appCredits != null
    ? `מחירי שיחות AI מהמחירון החי (מותר לצטט): שיחת טלפון AI עולה ${phoneCredits} קרדיטים לדקה; שיחה קולית עם ריטה באפליקציה, כמו השיחה הזאת, עולה ${appCredits} קרדיטים לדקה. צ'אט בכתב עם ריטה אינו שיחה קולית. כששואלים כמה עולה שיחת AI בלי לפרט, אמרי את שני המחירים.`
    : '';
  const agentName = officeProfile?.broker_byline?.trim() || officeProfile?.full_name?.trim() || 'TORAFF';
  const callRole: RitaCallRole = broker ? 'broker_support' : 'general_inbound';
  const variables = buildRitaDynamicVariables({
    agencyName: brand?.agency_name?.trim() || agentName,
    agentName,
    brokerId: owner,
    fullName: me?.full_name ?? '',
    phone: me?.phone ?? '',
    source: 'app_voice',
    instructions: [priceFacts, 'זו שיחה קולית בתוך האפליקציה: כל קישור (מחירון, ארנק, שאלות ותשובות, הרשמה, האתר) מופיע בצ׳אט של ריטה כקישור לחיץ. כשמבקשים קישור, הפעילי את send_whatsapp_info והוא יופיע בצ׳אט. אל תשלחי ואל תציעי וואטסאפ, אלא אם המתקשר מבקש במפורש וואטסאפ; רק אז deliver=whatsapp.', appChatBackground((recent ?? []).reverse())].filter(Boolean).join('\n\n'),
    callRole,
    gender: normalizeRitaGender(me?.gender),
  });
  const { data: context, error: contextError } = await admin.from('rita_call_contexts').insert({
    workspace_owner_id: owner,
    direction: 'inbound',
    source: 'app_voice',
    full_name: me?.full_name ?? null,
    lead_phone: ritaPhoneE164(me?.phone) || null,
    agency_name: variables.agency_name,
    agent_name: variables.agent_name,
    dynamic_variables: json(variables),
    status: 'pending',
    source_context: json({ requested_by: userId, bill: true, channel: 'app_voice', thread_id: input.thread_id ?? null }),
  }).select('id').single();
  if (contextError || !context) throw new Error('שמירת הקשר השיחה נכשלה');
  const dynamicVariables = { ...variables, rita_call_context_id: context.id };
  await admin.from('rita_call_contexts').update({ dynamic_variables: json(dynamicVariables) }).eq('id', context.id);

  const response = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(runtime.agent_id)}`, {
    headers: { 'xi-api-key': key },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.error('[rita-app-voice] token failed', response.status, (await response.text()).slice(0, 500));
    await admin.from('rita_call_contexts').update({ status: 'failed', transcript_summary: 'פתיחת השיחה הקולית נכשלה' }).eq('id', context.id);
    throw new Error('ElevenLabs דחה את פתיחת השיחה הקולית');
  }
  const { token } = await response.json() as { token?: string };
  if (!token) throw new Error('ElevenLabs לא החזיר אסימון שיחה');
  // A second way in: some phones and networks never finish the WebRTC handshake, so the app can fall back to a websocket.
  const signedUrl = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(runtime.agent_id)}`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(10000) })
    .then(async r => r.ok ? String(((await r.json()) as { signed_url?: string }).signed_url ?? '') : '').catch(() => '');
  return {
    token,
    signed_url: signedUrl || null,
    context_id: context.id,
    dynamic_variables: ritaProviderVariables(dynamicVariables),
    first_message: ritaOpeningGreeting(dynamicVariables),
    pronunciation: ritaPronunciationLocators(runtime.pronunciation_dictionaries, dynamicVariables.gender),
    max_seconds: maxSeconds,
    price_agorot: priceAgorot,
  };
}

/** Ties the live conversation id to its saved context, only for the user who opened it. */
export async function bindRitaAppVoiceSession(args: { admin: RitaAdmin; userId: string; rawInput: unknown }) {
  const input = bindSchema.parse(args.rawInput);
  const { data, error } = await args.admin.from('rita_call_contexts')
    .update({ conversation_id: input.conversation_id, status: 'queued', updated_at: new Date().toISOString() })
    .eq('id', input.context_id).eq('source', 'app_voice').is('conversation_id', null)
    .eq('source_context->>requested_by', args.userId)
    .select('id').maybeSingle();
  if (error) throw new Error('עדכון השיחה הקולית נכשל');
  return { bound: !!data };
}

/** The longest voice talk a demo visitor gets: enough to hear Rita, then the system itself takes over. */
export const RITA_DEMO_VOICE_MAX_SECONDS = 180;

/**
 * A short live voice talk for a visitor in the demo, without an account and without any price:
 * under a per-IP allowance like the visitor chat, capped at three minutes, never saved or billed.
 */
export async function startRitaDemoVoiceSession(args: { admin: RitaAdmin; rawInput: unknown; clientIp: string }) {
  const { admin } = args;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(args.clientIp || 'unknown'));
  const clientKey = Array.from(new Uint8Array(digest)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
  // A voice talk costs more than a message, so it uses up several of the visitor's allowance at once.
  for (let i = 0; i < 3; i += 1) {
    const { data: allowed, error } = await admin.rpc('consume_visitor_rita_quota' as never, { p_client: `voice:${clientKey}` } as never);
    if (error || allowed !== true) throw new Error('הגעתם למגבלת השיחות הקוליות בהדגמה. אפשר להמשיך בהרשמה חינם.');
  }
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('ElevenLabs אינו מחובר לפרויקט');
  await requireRitaStartupBalance(key);
  const runtime = await getRitaRuntime(admin);
  const variables = buildRitaDynamicVariables({
    agencyName: 'TORAFF',
    agentName: 'TORAFF',
    brokerId: '',
    fullName: '',
    phone: '',
    source: 'app_voice',
    instructions: 'זו שיחה קולית קצרה עם מבקר במרחב ההדגמה של TORAFF, בלי חשבון. ענה בקצרה ובחום על כל שאלה על המערכת, הסבר מה ריטה עושה עבור מתווך, ובסוף הזמן את המבקר להירשם חינם כדי להמשיך מתוך המערכת עצמה. אל תדבר על מחירי השיחה הזו ואל תבצע פעולות בחשבון.',
    callRole: 'general_inbound',
    gender: normalizeRitaGender(null),
  });
  // The demo has no real workspace, so nothing is saved and nothing is billed.
  const dynamicVariables = { ...variables };
  const response = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(runtime.agent_id)}`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('ElevenLabs דחה את פתיחת השיחה הקולית');
  const { token } = await response.json() as { token?: string };
  if (!token) throw new Error('ElevenLabs לא החזיר אסימון שיחה');
  const signedUrl = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(runtime.agent_id)}`, { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(10000) })
    .then(async r => r.ok ? String(((await r.json()) as { signed_url?: string }).signed_url ?? '') : '').catch(() => '');
  return {
    token,
    signed_url: signedUrl || null,
    context_id: null,
    dynamic_variables: ritaProviderVariables(dynamicVariables),
    first_message: 'היי, אני ריטה מ־TORAFF. על מה תרצה לשמוע?',
    pronunciation: ritaPronunciationLocators(runtime.pronunciation_dictionaries, dynamicVariables.gender),
    max_seconds: RITA_DEMO_VOICE_MAX_SECONDS,
    price_agorot: 0,
  };
}
