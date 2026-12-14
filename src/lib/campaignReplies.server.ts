import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { z } from 'zod';
import type { CampaignFollowup } from './campaignFollowup';
import { waMonitorConversationEnded } from './waMonitorConversationPolicy';
import { campaignReplyPrompt, CAMPAIGN_REPLY_DAILY_LIMIT, CAMPAIGN_REPLY_WINDOW_DAYS } from './campaignReplyPolicy';

type Client = SupabaseClient<Database>;
type Reply = Database['public']['Tables']['personal_wa_campaign_replies']['Row'];

/** Remembers the follow-up chosen for each launched batch, so a later reply knows what to do. */
export async function saveCampaignFollowups(admin: Client, workspace: string, instance: string, batches: string[], followup: CampaignFollowup) {
  const rows = batches.map(batch => ({ batch, workspace_owner_id: workspace, instance_id: instance, mode: followup.mode, identity: followup.identity }));
  const { error } = await admin.from('personal_wa_campaign_followups').upsert(rows, { onConflict: 'batch' });
  if (error) console.error('[campaign-replies] followup_save_failed', error.message);
}

/** Sends one reply after a final check; never resends an attempt whose result is unknown. */
export async function sendCampaignReply(admin: Client, reply: Reply, text: string) {
  const { loadPersonalConnectionByInstance } = await import('./personalWhatsAppCampaign.server');
  const { sendPersonalGreenCampaign } = await import('./personalWhatsAppProvider.server');
  const { requireWaActivityRunning } = await import('./waGroupMonitor.server');
  const claim = await admin.from('personal_wa_campaign_replies').update({ status: 'sending', reply: text, updated_at: new Date().toISOString() }).eq('id', reply.id).in('status', ['received', 'draft']).select('id').maybeSingle();
  if (claim.error || !claim.data) throw new Error('ההודעה כבר בטיפול');
  let attempted = false;
  try {
    await requireWaActivityRunning(admin, reply.workspace_owner_id, reply.instance_id);
    const connection = await loadPersonalConnectionByInstance(admin, reply.workspace_owner_id, reply.instance_id);
    if (connection.instance !== reply.instance_id) throw new Error('החיבור השתנה');
    attempted = true;
    const id = await sendPersonalGreenCampaign(connection, 'contact', reply.chat_id, text);
    await admin.from('personal_wa_campaign_replies').update({ status: 'sent', provider_id: typeof id === 'string' ? id : null, last_error: null, updated_at: new Date().toISOString() }).eq('id', reply.id);
  } catch (error) {
    await admin.from('personal_wa_campaign_replies').update({ status: attempted ? 'uncertain' : 'draft', last_error: attempted ? 'תוצאת השליחה לא ודאית. יש לבדוק בטלפון לפני שליחה נוספת' : 'השליחה נעצרה. אפשר לאשר שוב', updated_at: new Date().toISOString() }).eq('id', reply.id);
    throw error;
  }
}

async function writeReply(admin: Client, reply: Reply, incoming: string): Promise<{ reply: string; closed: boolean }> {
  const since = new Date(Date.now() - CAMPAIGN_REPLY_WINDOW_DAYS * 86_400_000).toISOString();
  const [job, history, lead, owner] = await Promise.all([
    admin.from('campaign_activity_queue').select('payload').eq('workspace_owner_id', reply.workspace_owner_id).eq('wa_instance_id', reply.instance_id).contains('payload', { wa_batch: reply.batch }).limit(1).maybeSingle(),
    admin.from('personal_whatsapp_message_log').select('body,direction,created_at').eq('workspace_owner_id', reply.workspace_owner_id).eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('direction', ['in', 'out']).gte('created_at', since).order('created_at', { ascending: false }).limit(20),
    admin.from('leads').select('full_name,preferences').eq('workspace_owner_id', reply.workspace_owner_id).in('phone_number', [reply.chat_id.split('@')[0]!, `0${reply.chat_id.slice(3).split('@')[0]}`]).limit(1).maybeSingle(),
    admin.from('profiles').select('full_name').eq('id', reply.workspace_owner_id).maybeSingle(),
  ]);
  const payload = job.data?.payload && typeof job.data.payload === 'object' && !Array.isArray(job.data.payload) ? job.data.payload : {};
  const preferences = lead.data?.preferences;
  const female = !!preferences && typeof preferences === 'object' && !Array.isArray(preferences) && preferences['gender'] === 'female';
  const { streamChatCompletion } = await import('@lovable.dev/ai-gateway');
  const stream = await streamChatCompletion({ model: 'google/gemini-3.8-flash', messages: [
    { role: 'system', content: campaignReplyPrompt({ identity: reply.identity === 'rita' ? 'rita' : 'self', female, brokerName: owner.data?.full_name ?? null }) },
    { role: 'user', content: JSON.stringify({ campaignMessage: typeof payload['body'] === 'string' ? payload['body'] : '', contactName: lead.data?.full_name ?? null, history: (history.data ?? []).reverse().map(row => ({ from: row.direction === 'in' ? 'contact' : 'me', text: row.body ?? '' })), incoming }) },
  ] });
  let output = '';
  for await (const event of stream) if ('choices' in event) for (const choice of event.choices ?? []) if (typeof choice.delta?.content === 'string') output += choice.delta.content;
  return z.object({ reply: z.string().trim().max(2000), closed: z.boolean() }).parse(JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/g, '')));
}

/**
 * A private reply arrived (forwarded by greenapi-webhook with the service key).
 * If the chat received a campaign with semi or auto follow-up, Rita drafts the answer;
 * in auto mode it is sent right away, in semi mode it waits for approval in the chat.
 */
export async function handleCampaignReply(request: Request) {
  const { requireServiceBearer } = await import('./ritaVoiceSecurity.server');
  try { requireServiceBearer(request); } catch { return Response.json({ ok: false }, { status: 401 }); }
  const parsed = z.object({ instance: z.string().regex(/^\d+$/), sender: z.string().regex(/^972\d{8,9}@c\.us$/), externalId: z.string().min(1).max(200), timestamp: z.number().int().positive(), text: z.string().trim().min(1).max(4000), group: z.string().regex(/^[\d-]+@g\.us$/).optional(), quotedId: z.string().min(1).max(200).optional() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false }, { status: 400 });
  const input = parsed.data;
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const since = new Date(Date.now() - CAMPAIGN_REPLY_WINDOW_DAYS * 86_400_000).toISOString();
  // The latest campaign message this chat received decides the follow-up.
  // In a group, only a reply that quotes our campaign post counts; the answer goes to the sender in private.
  let jobQuery = admin.from('campaign_activity_queue').select('workspace_owner_id,payload,completed_at').eq('wa_instance_id', input.instance).eq('status', 'completed').gte('completed_at', since);
  jobQuery = input.group ? (input.quotedId ? jobQuery.eq('target_ref', input.group).contains('payload', { provider_message_id: input.quotedId }) : jobQuery.eq('target_ref', '__none__')) : jobQuery.eq('target_ref', input.sender);
  const job = await jobQuery.order('completed_at', { ascending: false }).limit(1).maybeSingle();
  const batch = job.data?.payload && typeof job.data.payload === 'object' && !Array.isArray(job.data.payload) ? job.data.payload['wa_batch'] : null;
  if (job.error || !job.data || typeof batch !== 'string') return Response.json({ ok: true, managed: false });
  if (job.data.completed_at && input.timestamp * 1000 < Date.parse(job.data.completed_at)) return Response.json({ ok: true, ignored: 'before_campaign' });
  const followup = await admin.from('personal_wa_campaign_followups').select('mode,identity').eq('batch', batch).maybeSingle();
  if (followup.error || !followup.data || followup.data.mode === 'off') return Response.json({ ok: true, managed: false });
  const workspace = job.data.workspace_owner_id;
  const inserted = await admin.from('personal_wa_campaign_replies').insert({ workspace_owner_id: workspace, instance_id: input.instance, chat_id: input.sender, batch, incoming_external_id: input.externalId, incoming_text: input.group ? `(בקבוצה) ${input.text}` : input.text, mode: followup.data.mode, identity: followup.data.identity }).select('*').single();
  if (inserted.error?.code === '23505') return Response.json({ ok: true, duplicate: true });
  if (inserted.error) return Response.json({ ok: false }, { status: 500 });
  const reply = inserted.data;
  const close = () => admin.from('personal_wa_campaign_replies').update({ status: 'closed', updated_at: new Date().toISOString() }).eq('id', reply.id);
  if (waMonitorConversationEnded(input.text)) { await close(); return Response.json({ ok: true, closed: true }); }
  try {
    const result = await writeReply(admin, reply, input.text);
    if (result.closed || !result.reply) { await close(); return Response.json({ ok: true, closed: true }); }
    await admin.from('personal_wa_campaign_replies').update({ status: 'draft', reply: result.reply, updated_at: new Date().toISOString() }).eq('id', reply.id);
    if (reply.mode !== 'autopilot') return Response.json({ ok: true, draft: true });
    // Auto mode stops for review if a send is unverified or the daily cap for this chat is reached.
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const [open, sentToday] = await Promise.all([
      admin.from('personal_wa_campaign_replies').select('id').eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('status', ['sending', 'uncertain']).limit(1),
      admin.from('personal_wa_campaign_replies').select('id', { count: 'exact', head: true }).eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).eq('status', 'sent').gte('updated_at', dayAgo),
    ]);
    if (open.error || open.data?.length || (sentToday.count ?? 0) >= CAMPAIGN_REPLY_DAILY_LIMIT) return Response.json({ ok: true, review: true });
    await sendCampaignReply(admin, { ...reply, status: 'draft' }, result.reply);
    return Response.json({ ok: true, sent: true });
  } catch (error) {
    console.error('[campaign-replies] handling_failed', error instanceof Error ? error.message : String(error));
    await admin.from('personal_wa_campaign_replies').update({ last_error: 'הטיפול נעצר לבדיקה. ההודעה נשמרה', updated_at: new Date().toISOString() }).eq('id', reply.id).in('status', ['received']);
    return Response.json({ ok: true, review: true });
  }
}
