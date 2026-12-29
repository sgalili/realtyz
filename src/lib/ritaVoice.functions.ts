import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

function failure(error: unknown): Response {
  const message = error instanceof Error ? error.message : 'Request failed';
  const status = message === 'Unauthorized' || message === 'Agent mismatch' ? 401 : message.includes('Invalid') || message.includes('Missing') || (error instanceof Error && (error.name === 'ZodError' || error.name === 'SyntaxError')) ? 400 : 500;
  return Response.json({ error: status < 500 ? message : 'Rita request failed' }, { status });
}

export const startRitaCall = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => input)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { startRitaOutboundCall } = await import('./ritaVoiceOutbound.server');
    return startRitaOutboundCall({ admin: supabaseAdmin, userClient: context.supabase, userId: context.userId, rawInput: data });
  });

/** Live in-app voice conversation with Rita: a private WebRTC token after balance checks. */
export const startRitaAppVoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => input)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { startRitaAppVoiceSession } = await import('./ritaAppVoice.server');
    return startRitaAppVoiceSession({ admin: supabaseAdmin, userClient: context.supabase, userId: context.userId, rawInput: data });
  });

/** The demo's voice talk: no account and no price, a short capped session under the visitor allowance. */
export const startRitaDemoVoice = createServerFn({ method: 'POST' })
  .inputValidator((input: unknown) => input)
  .handler(async ({ data }) => {
    const { getRequestHeader } = await import('@tanstack/react-start/server');
    const clientIp = (getRequestHeader('cf-connecting-ip') ?? getRequestHeader('x-forwarded-for')?.split(',')[0] ?? 'unknown').trim();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { startRitaDemoVoiceSession } = await import('./ritaAppVoice.server');
    return startRitaDemoVoiceSession({ admin: supabaseAdmin, rawInput: data, clientIp });
  });

export const bindRitaAppVoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => input)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { bindRitaAppVoiceSession } = await import('./ritaAppVoice.server');
    return bindRitaAppVoiceSession({ admin: supabaseAdmin, userId: context.userId, rawInput: data });
  });

export const inspectRitaVoiceInfrastructure = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async () => {
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) return { connected: false, phone_number: '', message: 'ElevenLabs אינו מחובר' };
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { inspectRitaProvider } = await import('./ritaVoiceProvider.server');
  return inspectRitaProvider(supabaseAdmin, key);
});

export const configureRitaVoiceIntegration = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: allowed, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
  if (error || !allowed) throw new Error('הגדרת החיבור המרכזי זמינה למנהל המערכת בלבד');
  const key = process.env['ELEVENLABS_API_KEY'];
  if (!key) throw new Error('ElevenLabs אינו מחובר לפרויקט');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { configureRitaProvider } = await import('./ritaVoiceProvider.server');
  const { ritaSiteOrigin } = await import('./ritaVoice');
  return configureRitaProvider(supabaseAdmin, key, ritaSiteOrigin(), context.userId);
});

export async function handleRitaOutboundRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireServiceBearer } = await import('./ritaVoiceSecurity.server');
    requireServiceBearer(request);
    const { startRitaOutboundCall } = await import('./ritaVoiceOutbound.server');
    const input = await request.json();
    const result = await startRitaOutboundCall({ admin: supabaseAdmin, userClient: supabaseAdmin, userId: null, rawInput: input, service: true });
    return Response.json(result);
  } catch (error) { return failure(error); }
}

export async function handleRitaPropertySearchRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireRitaCallbackSecret } = await import('./ritaVoiceSecurity.server');
    await requireRitaCallbackSecret(request, supabaseAdmin);
    const { searchRitaProperties } = await import('./ritaVoiceSearch.server');
    const { ritaPropertySearchSchema } = await import('./ritaVoice');
    const input = ritaPropertySearchSchema.parse(await request.json());
    let context = null;
    if (input.rita_call_context_id) {
      const result = await supabaseAdmin.from('rita_call_contexts').select('id,workspace_owner_id,source_context').eq('id', input.rita_call_context_id).single();
      if (result.error || !result.data) throw new Error('Missing call context');
      context = result.data;
      if (input.broker_id && input.broker_id !== context.workspace_owner_id) throw new Error('Invalid broker context');
    }
    const result = await searchRitaProperties(supabaseAdmin, context ? { ...input, broker_id: context.workspace_owner_id || '' } : input);
    if (context) {
      const source = (context.source_context ?? {}) as Record<string, never>;
      const saved = await supabaseAdmin.from('rita_call_contexts').update({ source_context: { ...source, searched_property_ids: result.property_ids } }).eq('id', context.id);
      if (saved.error) throw saved.error;
    }
    return Response.json(result);
  } catch (error) { return failure(error); }
}

export async function handleRitaAppAssistantRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireRitaCallbackSecret } = await import('./ritaVoiceSecurity.server');
    await requireRitaCallbackSecret(request, supabaseAdmin);
    const { answerRitaAppQuestion } = await import('./ritaAppAssistant.server');
    return Response.json(await answerRitaAppQuestion(supabaseAdmin, await request.json()));
  } catch (error) { return failure(error); }
}

export async function handleRitaWhatsappLinksRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireRitaCallbackSecret } = await import('./ritaVoiceSecurity.server');
    await requireRitaCallbackSecret(request, supabaseAdmin);
    const raw = await request.text();
    if (raw.length > 20000) return new Response('Too large', { status: 413 });
    const body = JSON.parse(raw);
    const { sendRitaWhatsappLinks, sendRitaWhatsappInfo } = await import('./ritaWhatsappLinks.server');
    // One endpoint for both call tools: property links (with approval) and promised info links (sent at once).
    if (body && typeof body === 'object' && Array.isArray((body as Record<string, unknown>)['items'])) return Response.json(await sendRitaWhatsappInfo(supabaseAdmin, body));
    return Response.json(await sendRitaWhatsappLinks(supabaseAdmin, body));
  } catch (error) { return failure(error); }
}

export async function handleRitaConversationInitiationRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireRitaCallbackSecret } = await import('./ritaVoiceSecurity.server');
    await requireRitaCallbackSecret(request, supabaseAdmin);
    const { handleRitaConversationInitiation } = await import('./ritaVoiceWebhook.server');
    return Response.json(await handleRitaConversationInitiation(supabaseAdmin, await request.json()));
  } catch (error) { return failure(error); }
}

export async function handleRitaPostCallRequest(request: Request): Promise<Response> {
  try {
    const rawBody = await request.text();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { handleRitaPostCall } = await import('./ritaVoiceWebhook.server');
    return Response.json(await handleRitaPostCall(supabaseAdmin, rawBody, request.headers.get('elevenlabs-signature')));
  } catch (error) {
    const detail=error&&typeof error==='object'?error as {code?:unknown;message?:unknown;details?:unknown}:{};
    console.error('[rita-post-call] failed',{code:detail.code,reason:detail.message??String(error),details:detail.details});
    return failure(error);
  }
}

export async function handleRitaBrokerDispatchRequest(request: Request): Promise<Response> {
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { requireRitaCallbackSecret, requireServiceBearer } = await import('./ritaVoiceSecurity.server');
    if (request.headers.has('x-rita-key')) await requireRitaCallbackSecret(request, supabaseAdmin);
    else requireServiceBearer(request);
    const { dispatchBrokerDemo } = await import('./brokerOutreach.server');
    const { z } = await import('zod');
    const input = z.object({ broker_id: z.string().uuid() }).strict().parse(await request.json());
    return Response.json(await dispatchBrokerDemo(supabaseAdmin, input.broker_id));
  } catch (error) { return failure(error); }
}
