import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { z } from 'zod';
import type { CampaignFollowup } from './campaignFollowup';
import { waMonitorConversationEnded } from './waMonitorConversationPolicy';
import { campaignReplyPrompt, CAMPAIGN_REPLY_DAILY_LIMIT, CAMPAIGN_REPLY_WINDOW_DAYS } from './campaignReplyPolicy';
import { decidePersonalReply, LEAD_REPLY_BATCH_PREFIX, phoneLast9, phoneLast9Pattern, userIsChatting, type PersonalReplyLead } from './personalReplyRouting';

type Client = SupabaseClient<Database>;
type Reply = Database['public']['Tables']['personal_wa_campaign_replies']['Row'];

/** Remembers the follow-up chosen for each launched batch, so a later reply knows what to do. */
export async function saveCampaignFollowups(admin: Client, workspace: string, instance: string, batches: string[], followup: CampaignFollowup) {
  const rows = batches.map(batch => ({ batch, workspace_owner_id: workspace, instance_id: instance, mode: followup.mode, identity: followup.identity }));
  const { error } = await admin.from('personal_wa_campaign_followups').upsert(rows, { onConflict: 'batch' });
  if (error) console.error('[campaign-replies] followup_save_failed', error.message);
}

/**
 * Sends one reply after a final check; never resends an attempt whose result is unknown.
 * An automatic answer first clears a safety pause the system set; only a pause the user chose stops it.
 * An answer the user approved is sent as is.
 */
export async function sendCampaignReply(admin: Client, reply: Reply, text: string, approved = false) {
  const { loadPersonalConnectionByInstance, healPersonalPause } = await import('./personalWhatsAppCampaign.server');
  const { sendPersonalGreenCampaign, personalTypingBeforeReply } = await import('./personalWhatsAppProvider.server');
  const claim = await admin.from('personal_wa_campaign_replies').update({ status: 'sending', reply: text, updated_at: new Date().toISOString() }).eq('id', reply.id).in('status', ['received', 'draft']).select('id').maybeSingle();
  if (claim.error || !claim.data) throw new Error('ההודעה כבר בטיפול');
  let attempted = false;
  try {
    const connection = await loadPersonalConnectionByInstance(admin, reply.workspace_owner_id, reply.instance_id);
    if (connection.instance !== reply.instance_id) throw new Error('החיבור השתנה');
    if (!approved && (await healPersonalPause(admin, reply.workspace_owner_id, connection)).byUser) throw new Error('השליחה בהשהיה שבחרת. אפשר לאשר את הטיוטה ידנית');
    await personalTypingBeforeReply(connection, reply.chat_id, text);
    attempted = true;
    const id = await sendPersonalGreenCampaign(connection, 'contact', reply.chat_id, text);
    await admin.from('personal_wa_campaign_replies').update({ status: 'sent', provider_id: typeof id === 'string' ? id : null, last_error: null, updated_at: new Date().toISOString() }).eq('id', reply.id);
  } catch (error) {
    await admin.from('personal_wa_campaign_replies').update({ status: attempted ? 'uncertain' : 'draft', last_error: attempted ? 'תוצאת השליחה לא ודאית. יש לבדוק בטלפון לפני שליחה נוספת' : 'השליחה נעצרה. אפשר לאשר שוב', updated_at: new Date().toISOString() }).eq('id', reply.id);
    throw error;
  }
}

/** On the Super Admin's own line: a human representative. What Rita can do or explain goes to Rita. */
const PERSONAL_SUPPORT_RULES = 'זו חלונית של נציג אנושי בTORAFF, שמטפל בבעיות כלליות שריטה לא מצליחה לפתור. כששואלים על המערכת, על פעולה בה או על הצעד הבא, ענה בקצרה והפנה להמשך השיחה עם ריטה: בתפריט הצדדי באפליקציה או במספר הוואטסאפ הרשמי של TORAFF, והסבר בעדינות שכאן נציג אנושי לבעיות שריטה לא פותרת. בעיה שריטה לא פתרה, תקלה או בקשה מיוחדת: הבטח בדיקה אישית והמשך כאן.';

async function writeReply(admin: Client, reply: Reply, incoming: string): Promise<{ reply: string; closed: boolean }> {
  const since = new Date(Date.now() - CAMPAIGN_REPLY_WINDOW_DAYS * 86_400_000).toISOString();
  // A reply that follows the client card (no campaign) has no campaign message; the chat history carries the context.
  const leadId = reply.batch.startsWith(LEAD_REPLY_BATCH_PREFIX) ? reply.batch.slice(LEAD_REPLY_BATCH_PREFIX.length) : null;
  const [job, history, lead, owner] = await Promise.all([
    leadId ? Promise.resolve({ data: null }) : admin.from('campaign_activity_queue').select('payload').eq('workspace_owner_id', reply.workspace_owner_id).eq('wa_instance_id', reply.instance_id).contains('payload', { wa_batch: reply.batch }).limit(1).maybeSingle(),
    admin.from('personal_whatsapp_message_log').select('body,direction,created_at').eq('workspace_owner_id', reply.workspace_owner_id).eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('direction', ['in', 'out']).gte('created_at', since).order('created_at', { ascending: false }).limit(20),
    leadId
      ? admin.from('leads').select('full_name,preferences').eq('id', leadId).eq('workspace_owner_id', reply.workspace_owner_id).maybeSingle()
      : admin.from('leads').select('full_name,preferences').eq('workspace_owner_id', reply.workspace_owner_id).in('phone_number', [reply.chat_id.split('@')[0]!, `0${reply.chat_id.slice(3).split('@')[0]}`]).limit(1).maybeSingle(),
    admin.from('profiles').select('full_name').eq('id', reply.workspace_owner_id).maybeSingle(),
  ]);
  const superAdmin = await admin.from('user_roles').select('user_id').eq('user_id', reply.workspace_owner_id).eq('role', 'super_admin').maybeSingle();
  const payload = job.data?.payload && typeof job.data.payload === 'object' && !Array.isArray(job.data.payload) ? job.data.payload : {};
  const preferences = lead.data?.preferences;
  const female = !!preferences && typeof preferences === 'object' && !Array.isArray(preferences) && preferences['gender'] === 'female';
  const { streamChatCompletion } = await import('@lovable.dev/ai-gateway');
  const stream = await streamChatCompletion({ model: 'google/gemini-3.8-flash', messages: [
    { role: 'system', content: campaignReplyPrompt({ identity: reply.identity === 'rita' ? 'rita' : 'self', female, brokerName: owner.data?.full_name ?? null }) + (superAdmin.data ? `\n\n${PERSONAL_SUPPORT_RULES}` : '') },
    { role: 'user', content: JSON.stringify({ campaignMessage: typeof payload['body'] === 'string' ? payload['body'] : '', contactName: lead.data?.full_name ?? null, history: (history.data ?? []).reverse().map(row => ({ from: row.direction === 'in' ? 'contact' : 'me', text: row.body ?? '' })), incoming }) },
  ] });
  let output = '';
  for await (const event of stream) if ('choices' in event) for (const choice of event.choices ?? []) if (typeof choice.delta?.content === 'string') output += choice.delta.content;
  return z.object({ reply: z.string().trim().max(2000), closed: z.boolean() }).parse(JSON.parse(output.replace(/^```(?:json)?\s*|\s*```$/g, '')));
}

type IncomingReply = { instance: string; sender: string; externalId: string; timestamp: number; text: string; group?: string; quotedId?: string };
const incomingSchema = z.object({ instance: z.string().regex(/^\d+$/), sender: z.string().regex(/^972\d{8,9}@c\.us$/), externalId: z.string().min(1).max(200), timestamp: z.number().int().positive(), text: z.string().trim().min(1).max(4000), group: z.string().regex(/^[\d-]+@g\.us$/).optional(), quotedId: z.string().min(1).max(200).optional() });

/**
 * A private reply arrived (forwarded by greenapi-webhook with the service key).
 * If the chat received a campaign with semi or auto follow-up, Rita drafts the answer;
 * in auto mode it is sent right away, in semi mode it waits for approval in the chat.
 */
export async function handleCampaignReply(request: Request) {
  const { requireServiceBearer } = await import('./ritaVoiceSecurity.server');
  try { requireServiceBearer(request); } catch { return Response.json({ ok: false }, { status: 401 }); }
  const parsed = incomingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false }, { status: 400 });
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  const result = await processCampaignReply(admin, parsed.data);
  return Response.json(result, { status: result.ok ? 200 : 500 });
}

async function processCampaignReply(admin: Client, input: IncomingReply): Promise<Record<string, unknown> & { ok: boolean }> {
  const since = new Date(Date.now() - CAMPAIGN_REPLY_WINDOW_DAYS * 86_400_000).toISOString();
  // The latest campaign message this chat received decides the follow-up.
  // In a group, only a reply that quotes our campaign post counts; the answer goes to the sender in private.
  let jobQuery = admin.from('campaign_activity_queue').select('workspace_owner_id,payload,completed_at').eq('wa_instance_id', input.instance).eq('status', 'completed').gte('completed_at', since);
  jobQuery = input.group ? (input.quotedId ? jobQuery.eq('target_ref', input.group).contains('payload', { provider_message_id: input.quotedId }) : jobQuery.eq('target_ref', '__none__')) : jobQuery.eq('target_ref', input.sender);
  // Only campaigns sent before this reply count, so an older reply never answers a newer campaign.
  jobQuery = jobQuery.lte('completed_at', new Date(input.timestamp * 1000 + 60_000).toISOString());
  const job = await jobQuery.order('completed_at', { ascending: false }).limit(1).maybeSingle();
  const jobBatch = job.data?.payload && typeof job.data.payload === 'object' && !Array.isArray(job.data.payload) ? job.data.payload['wa_batch'] : null;
  if (job.error) return { ok: false, error: 'job_read_failed' };
  const batch = job.data && typeof jobBatch === 'string' ? jobBatch : null;
  // A group reply only counts when it quotes our campaign post; a private one may also follow a single send or the client card's mode.
  if (input.group && !batch) return { ok: true, managed: false };
  const followup = batch ? await admin.from('personal_wa_campaign_followups').select('mode,identity').eq('batch', batch).maybeSingle() : { data: null, error: null };
  if (followup.error) { console.error('[campaign-replies] followup_read_failed', followup.error.message); return { ok: false, error: 'followup_read_failed' }; }
  if (input.group && !followup.data) return { ok: true, managed: false };
  const workspace = job.data && batch ? job.data.workspace_owner_id : await personalLineOwner(admin, input.instance);
  if (!workspace) return { ok: true, managed: false };
  const [lead, settings] = await Promise.all([findReplyLead(admin, workspace, input.sender), admin.from('platform_settings').select('rita_mode,enable_ai_autopilot,ai_paused,extra').eq('user_id', workspace).maybeSingle()]);
  if (lead === 'failed' || settings.error) return { ok: false, error: 'choice_read_failed' };
  const decision = decidePersonalReply({ campaign: batch && followup.data ? { batch, ...followup.data } : null, lead, settings: settings.data, chatKey: input.sender.split('@')[0] });
  if (!decision.act) return { ok: true, managed: false, reason: decision.reason };
  // Without a campaign the line must still be inside the trial or subscription before Rita writes anything.
  if (decision.source === 'lead' || decision.source === 'inbox') {
    const { personalWaAccess } = await import('../../supabase/functions/_shared/personalWaTrialRuntime');
    if (!(await personalWaAccess(admin, workspace, input.instance).catch(() => false))) return { ok: true, managed: false, reason: 'no_access' };
  }
  // Once the user writes in this chat himself, Rita stops answering on her own: answers wait for approval.
  let mode = decision.mode;
  if (mode === 'autopilot' && !input.group && decision.source === 'campaign' && job.data?.completed_at) {
    const typed = await admin.from('personal_whatsapp_message_log').select('id').eq('instance_id', input.instance).eq('chat_id', input.sender).eq('event_type', 'outgoingMessageReceived').gt('created_at', job.data.completed_at).limit(1);
    if (typed.error || typed.data?.length) mode = 'semi';
  }
  if (mode === 'autopilot' && (decision.source === 'lead' || decision.source === 'inbox')) {
    const incomingAt = new Date(input.timestamp * 1000).toISOString();
    const recent = await admin.from('personal_whatsapp_message_log').select('direction,event_type,created_at').eq('instance_id', input.instance).eq('chat_id', input.sender).in('direction', ['in', 'out']).gte('created_at', new Date(input.timestamp * 1000 - 12 * 3_600_000).toISOString()).neq('external_id', input.externalId).order('created_at', { ascending: false }).limit(50);
    if (recent.error || userIsChatting(recent.data ?? [], incomingAt)) mode = 'semi';
  }
  const inserted = await admin.from('personal_wa_campaign_replies').insert({ workspace_owner_id: workspace, instance_id: input.instance, chat_id: input.sender, batch: decision.batch, incoming_external_id: input.externalId, incoming_text: input.group ? `(בקבוצה) ${input.text}` : input.text, mode, identity: decision.identity }).select('*').single();
  if (inserted.error?.code === '23505') return { ok: true, duplicate: true };
  if (inserted.error) { console.error('[campaign-replies] insert_failed', inserted.error.message); return { ok: false, error: 'insert_failed' }; }
  return answerReply(admin, inserted.data, input.text);
}

/** The workspace whose personal line this is (main or additional connected account); never the scanner line. */
async function personalLineOwner(admin: Client, instance: string): Promise<string | null> {
  if (instance === process.env['GREEN_SCANNER_INSTANCE_ID']) return null;
  const primary = await admin.from('workspace_whatsapp_settings').select('workspace_owner_id').eq('green_api_instance_id', instance).eq('connection_type', 'qr_session').maybeSingle();
  if (primary.data?.workspace_owner_id) return primary.data.workspace_owner_id;
  const secondary = await admin.from('personal_whatsapp_accounts').select('workspace_owner_id').eq('green_api_instance_id', instance).eq('qr_status', 'connected').maybeSingle();
  return secondary.data?.workspace_owner_id ?? null;
}

/** The contact's client card in this workspace, matched by the last 9 digits of the phone (the newest card when there are several). */
async function findReplyLead(admin: Client, workspace: string, chat: string): Promise<PersonalReplyLead | null | 'failed'> {
  const last9 = phoneLast9(chat);
  if (!last9) return null;
  const { data, error } = await admin.from('leads').select('id,rita_mode,ai_autopilot,wa_opt_out,phone_number').eq('workspace_owner_id', workspace).ilike('phone_number', phoneLast9Pattern(last9)).order('created_at', { ascending: false }).limit(20);
  if (error) { console.error('[campaign-replies] lead_read_failed', error.message); return 'failed'; }
  return (data ?? []).find(row => phoneLast9(row.phone_number) === last9) ?? null;
}

/** Drafts Rita's answer for a saved reply; in auto mode sends it unless a safety check asks for review. */
async function answerReply(admin: Client, reply: Reply, incoming: string): Promise<Record<string, unknown> & { ok: boolean }> {
  const close = () => admin.from('personal_wa_campaign_replies').update({ status: 'closed', updated_at: new Date().toISOString() }).eq('id', reply.id);
  if (waMonitorConversationEnded(incoming)) { await close(); return { ok: true, closed: true }; }
  // One answer per turn: a newer message replaces older drafts, and a message already answered is not answered again.
  await admin.from('personal_wa_campaign_replies').update({ status: 'dismissed', last_error: 'הוחלפה בהודעה חדשה יותר', updated_at: new Date().toISOString() }).eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('status', ['received', 'draft']).lt('created_at', reply.created_at);
  if (await answeredOrReplaced(admin, reply)) { await dismiss(admin, reply.id); return { ok: true, answered: true }; }
  let drafted: { reply: string; closed: boolean };
  try { drafted = await writeReply(admin, reply, incoming); }
  catch (error) {
    // Kept as received: the next sync writes the draft again.
    console.error('[campaign-replies] draft_failed', error instanceof Error ? error.message : String(error));
    await admin.from('personal_wa_campaign_replies').update({ last_error: 'כתיבת הטיוטה תנסה שוב בעוד רגע', updated_at: new Date().toISOString() }).eq('id', reply.id).eq('status', 'received');
    return { ok: true, retry: true };
  }
  if (drafted.closed || !drafted.reply) { await close(); return { ok: true, closed: true }; }
  // The chat may have moved on while the answer was being written.
  if (await answeredOrReplaced(admin, reply)) { await dismiss(admin, reply.id); return { ok: true, answered: true }; }
  await admin.from('personal_wa_campaign_replies').update({ status: 'draft', reply: drafted.reply, last_error: null, updated_at: new Date().toISOString() }).eq('id', reply.id).in('status', ['received']);
  if (reply.mode !== 'autopilot') return { ok: true, draft: true };
  // Auto mode stops for review if a send is unverified or the daily cap for this chat is reached.
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [open, sentToday] = await Promise.all([
    admin.from('personal_wa_campaign_replies').select('id').eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('status', ['sending', 'uncertain']).limit(1),
    admin.from('personal_wa_campaign_replies').select('id', { count: 'exact', head: true }).eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).eq('status', 'sent').gte('updated_at', dayAgo),
  ]);
  if (open.error || open.data?.length || (sentToday.count ?? 0) >= CAMPAIGN_REPLY_DAILY_LIMIT) return { ok: true, review: true };
  try { await sendCampaignReply(admin, { ...reply, status: 'draft' }, drafted.reply); return { ok: true, sent: true }; }
  catch (error) { console.error('[campaign-replies] auto_send_failed', error instanceof Error ? error.message : String(error)); return { ok: true, review: true }; }
}

function dismiss(admin: Client, id: string) {
  return admin.from('personal_wa_campaign_replies').update({ status: 'dismissed', updated_at: new Date().toISOString() }).eq('id', id).in('status', ['received', 'draft']);
}

/** True when the contact wrote again, or a message went out to the chat, after this reply came in. */
async function answeredOrReplaced(admin: Client, reply: Reply) {
  const incoming = await admin.from('personal_whatsapp_message_log').select('created_at').eq('instance_id', reply.instance_id).eq('direction', 'in').eq('external_id', reply.incoming_external_id).limit(1).maybeSingle();
  const at = incoming.data?.created_at ?? reply.created_at;
  const [later, newer] = await Promise.all([
    admin.from('personal_whatsapp_message_log').select('id').eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).in('direction', ['in', 'out']).neq('external_id', reply.incoming_external_id).gt('created_at', at).limit(1),
    admin.from('personal_wa_campaign_replies').select('id').eq('instance_id', reply.instance_id).eq('chat_id', reply.chat_id).neq('id', reply.id).gt('created_at', reply.created_at).limit(1),
  ]);
  return !!later.data?.length || !!newer.data?.length;
}

/**
 * Safety net for replies the webhook could not hand over (site busy, network, AI down):
 * reads recent incoming messages from the personal log for chats that got a campaign with follow-up,
 * handles any that have no reply row yet, and writes again drafts that failed. Runs from the queue tick and the campaigns page.
 */
export async function syncCampaignReplies(admin: Client, workspace?: string, budgetMs = 20_000) {
  const started = Date.now();
  const recent = new Date(Date.now() - 24 * 3_600_000).toISOString();
  let handled = 0;
  // 1. Drafts that failed to write.
  let stuckQuery = admin.from('personal_wa_campaign_replies').select('*').eq('status', 'received').gte('created_at', recent).lt('updated_at', new Date(Date.now() - 60_000).toISOString()).order('created_at').limit(10);
  if (workspace) stuckQuery = stuckQuery.eq('workspace_owner_id', workspace);
  const stuck = await stuckQuery;
  for (const row of stuck.data ?? []) {
    if (Date.now() - started > budgetMs) return { handled };
    const claimed = await admin.from('personal_wa_campaign_replies').update({ updated_at: new Date().toISOString() }).eq('id', row.id).eq('status', 'received').eq('updated_at', row.updated_at).select('*').maybeSingle();
    if (!claimed.data) continue;
    await answerReply(admin, claimed.data, row.incoming_text.replace(/^\(בקבוצה\) /, ''));
    handled++;
  }
  // 2. Private replies that never reached the handler.
  const since = new Date(Date.now() - CAMPAIGN_REPLY_WINDOW_DAYS * 86_400_000).toISOString();
  let followQuery = admin.from('personal_wa_campaign_followups').select('batch,workspace_owner_id,instance_id').neq('mode', 'off').gte('created_at', since).limit(500);
  if (workspace) followQuery = followQuery.eq('workspace_owner_id', workspace);
  const follows = await followQuery;
  const batches = (follows.data ?? []).map(row => row.batch);
  if (!batches.length) return { handled };
  const jobs = await admin.from('campaign_activity_queue').select('workspace_owner_id,wa_instance_id,target_ref,completed_at').eq('status', 'completed').gte('completed_at', since).like('target_ref', '%@c.us').in('payload->>wa_batch', batches).limit(2000);
  const chats = new Map<string, { workspace: string; instance: string; chat: string; after: string }>();
  for (const job of jobs.data ?? []) {
    if (!job.wa_instance_id || !job.target_ref || !job.completed_at) continue;
    const key = `${job.wa_instance_id}:${job.target_ref}`;
    const known = chats.get(key);
    if (!known || job.completed_at < known.after) chats.set(key, { workspace: job.workspace_owner_id, instance: job.wa_instance_id, chat: job.target_ref, after: job.completed_at });
  }
  const list = [...chats.values()];
  for (let index = 0; index < list.length; index += 100) {
    const part = list.slice(index, index + 100);
    const incoming = await admin.from('personal_whatsapp_message_log').select('instance_id,chat_id,external_id,body,provider_timestamp,created_at').eq('direction', 'in').in('chat_id', [...new Set(part.map(item => item.chat))]).in('instance_id', [...new Set(part.map(item => item.instance))]).gte('created_at', recent).order('created_at').limit(500);
    const rows = (incoming.data ?? []).filter(row => row.chat_id && row.body?.trim() && row.external_id && (() => { const chat = chats.get(`${row.instance_id}:${row.chat_id}`); return !!chat && (row.provider_timestamp ?? row.created_at) >= chat.after; })());
    // Only the newest message of each chat needs an answer; older ones were answered or are covered by it.
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) latest.set(`${row.instance_id}:${row.chat_id}`, row);
    rows.splice(0, rows.length, ...latest.values());
    if (!rows.length) continue;
    const done = await admin.from('personal_wa_campaign_replies').select('instance_id,incoming_external_id').in('incoming_external_id', rows.map(row => row.external_id));
    const seen = new Set((done.data ?? []).map(row => `${row.instance_id}:${row.incoming_external_id}`));
    for (const row of rows) {
      if (seen.has(`${row.instance_id}:${row.external_id}`)) continue;
      if (Date.now() - started > budgetMs) return { handled };
      const at = Date.parse(row.provider_timestamp ?? row.created_at);
      await processCampaignReply(admin, { instance: row.instance_id, sender: row.chat_id!, externalId: row.external_id, timestamp: Math.floor(at / 1000), text: row.body!.trim().slice(0, 4000) });
      handled++;
    }
  }
  return { handled };
}
