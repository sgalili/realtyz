import { phoneTail, withOptOutFooter } from '../../supabase/functions/_shared/waOptOut';
import { personalWaAccess } from '../../supabase/functions/_shared/personalWaTrialRuntime';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import type { PersonalWaCampaignInput } from './personalWhatsAppCampaignPolicy';
import { personalWaNextTime } from './personalWhatsAppCampaignPolicy';
import { personalGreenGroups, sendPersonalGreenCampaign, type PersonalGreenConnection } from './personalWhatsAppProvider.server';
import { waMediaSchema, type WaCampaignMedia } from './whatsappCampaignOptions';

type Client = SupabaseClient<Database>;
export async function authorizePersonalWa(client: Client, userId: string, workspace: string, readOwnAccount = false) {
  // Read-only account data follows the same exact-owner boundary as connection setup.
  if (readOwnAccount) { authorizeOwnPersonalWa(userId, workspace); return; }
  const { data: active, error } = await client.rpc('current_workspace_owner');
  const { data: allowed, error: accessError } = await client.rpc('ws_current_access', { _ws: workspace });
  if (error || accessError || !allowed || active !== workspace || workspace !== userId) throw new Error('קמפיין אישי זמין רק בחשבון שלך ובחיבור הוואטסאפ שלך');
}
/** Setup is always the user's own account, whichever workspace is currently open. */
export function authorizeOwnPersonalWa(userId: string, workspace: string) {
  if (workspace !== userId) throw new Error('הוואטסאפ האישי זמין רק במרחב העבודה שלך. יש לעבור למרחב שלך בתפריט המרחבים');
}
export async function loadPersonalConnection(admin: Client, owner: string, accountId?: string): Promise<PersonalGreenConnection> {
  const { data, error } = await admin.from('workspace_whatsapp_settings').select('id,green_api_instance_id,green_api_token,qr_phone,qr_status,connection_type').eq('workspace_owner_id', owner).maybeSingle();
  if (error) throw new Error('יש לחבר את הוואטסאפ האישי שלך תחת חיבורים');
  if (accountId && data?.id !== accountId) {
    const { loadAdditionalPersonalConnection } = await import('./personalWhatsAppAccounts.server');
    return loadAdditionalPersonalConnection(admin, owner, accountId);
  }
  if (!(await personalWaAccess(admin,owner))) throw new Error('הניסיון הסתיים. יש להפעיל מנוי של 59 ש״ח לחודש');
  if (data?.connection_type !== 'qr_session' || data.qr_status !== 'connected' || !data.green_api_instance_id || !data.green_api_token || !data.qr_phone) throw new Error('יש לחבר את הוואטסאפ האישי שלך תחת חיבורים');
  if (data.green_api_instance_id === process.env['GREEN_SCANNER_INSTANCE_ID']) throw new Error('מספר הסריקה אינו זמין לקמפיינים אישיים');
  const { count, error: duplicateError } = await admin.from('personal_whatsapp_accounts').select('id', { count: 'exact', head: true }).eq('green_api_instance_id', data.green_api_instance_id);
  if (duplicateError || count) throw new Error('החיבור האישי אינו ייחודי לחשבון שלך');
  if (!(await personalWaAccess(admin,owner,data.green_api_instance_id))) throw new Error('החיבור אינו כלול בניסיון או במנוי שלך');
  return { instance: data.green_api_instance_id, token: data.green_api_token, phone: data.qr_phone };
}

export async function loadPersonalConnectionByInstance(admin: Client, owner: string, instance: string): Promise<PersonalGreenConnection> {
  const { data: primary } = await admin.from('workspace_whatsapp_settings').select('id').eq('workspace_owner_id', owner).eq('green_api_instance_id', instance).maybeSingle();
  if (primary?.id) return loadPersonalConnection(admin, owner, primary.id);
  const { data: secondary, error } = await admin.from('personal_whatsapp_accounts').select('id').eq('workspace_owner_id', owner).eq('green_api_instance_id', instance).maybeSingle();
  if (error || !secondary) throw new Error('connection_changed');
  return loadPersonalConnection(admin, owner, secondary.id);
}
/**
 * Clears a safety pause the system set by itself (never one the user chose): checks the connection,
 * closes stale in-flight sends without resending them, and lets the queue and replies continue.
 */
export async function healPersonalPause(admin: Client, workspace: string, connection: PersonalGreenConnection): Promise<{ paused: boolean; byUser: boolean }> {
  const { data: limit } = await admin.from('personal_whatsapp_campaign_limits').select('paused,pause_reason').eq('workspace_owner_id', workspace).eq('instance_id', connection.instance).maybeSingle();
  if (!limit?.paused) return { paused: false, byUser: false };
  if (limit.pause_reason === 'user_paused') return { paused: true, byUser: true };
  const { checkPersonalGreen } = await import('./personalWhatsAppProvider.server');
  await checkPersonalGreen(connection);
  const now = new Date();
  await admin.from('campaign_activity_queue').update({ status: 'failed', last_error: 'uncertain_delivery_review' }).eq('workspace_owner_id', workspace).eq('wa_instance_id', connection.instance).eq('status', 'processing').or(`claim_expires_at.lt.${now.toISOString()},updated_at.lt.${new Date(now.getTime() - 10 * 60_000).toISOString()}`);
  const { count } = await admin.from('campaign_activity_queue').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', workspace).eq('wa_instance_id', connection.instance).eq('status', 'processing');
  if (count) return { paused: true, byUser: false };
  const { error } = await admin.from('personal_whatsapp_campaign_limits').update({ paused: false, pause_reason: null }).eq('workspace_owner_id', workspace).eq('instance_id', connection.instance).neq('pause_reason', 'user_paused');
  return { paused: !!error, byUser: false };
}
export async function readPersonalQueue(client: Client, workspace: string, instance?: string) {
  let limitsQuery = client.from('personal_whatsapp_campaign_limits').select('instance_id,next_send_at,paused,pause_reason,attempts,status_attempts,day').eq('workspace_owner_id', workspace);
  let jobsQuery = client.from('campaign_activity_queue').select('id,wa_instance_id,target_ref,target_label,status,scheduled_for,last_error,payload,completed_at,processed_at').eq('workspace_owner_id', workspace).not('wa_instance_id', 'is', null);
  if (instance) { limitsQuery = limitsQuery.eq('instance_id', instance); jobsQuery = jobsQuery.eq('wa_instance_id', instance); }
  const { data: limits, error: limitsError } = await limitsQuery.order('updated_at', { ascending: false }).limit(10);
  const { data: jobs, error } = await jobsQuery.order('created_at', { ascending: false }).limit(100);
  if (error || limitsError) throw new Error('טעינת תור הוואטסאפ נכשלה');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const ids = (jobs ?? []).flatMap(job => { const p = job.payload; return p && typeof p === 'object' && !Array.isArray(p) && typeof p['provider_message_id'] === 'string' ? [p['provider_message_id']] : []; });
  const { data: callbacks, error: callbackError } = ids.length ? await client.from('personal_whatsapp_message_log').select('external_id,delivery_status,provider_timestamp').eq('workspace_owner_id', workspace).eq('direction', 'status').in('external_id', ids).order('provider_timestamp', { ascending: false }).limit(500) : { data: [], error: null };
  if (callbackError) throw new Error('טעינת אישורי השליחה נכשלה');
  return { limits: (limits ?? []).map(limit => ({ ...limit, attempts: limit.day === today ? limit.attempts : 0, status_attempts: limit.day === today ? limit.status_attempts : 0 })), jobs: (jobs ?? []).map(job => {
    const p = job.payload && typeof job.payload === 'object' && !Array.isArray(job.payload) ? job.payload : {};
    const providerId = typeof p['provider_message_id'] === 'string' ? p['provider_message_id'] : null;
    return { id: job.id, targetRef: job.target_ref, instanceId: job.wa_instance_id, batch: typeof p['wa_batch'] === 'string' ? p['wa_batch'] : null, target: job.target_label ?? 'סטורי', status: job.status, scheduled: job.status === 'pending' ? personalWaNextTime(job.scheduled_for, limits?.find(limit => limit.instance_id === job.wa_instance_id)?.next_send_at ?? null) : job.processed_at ?? job.scheduled_for, error: job.last_error, body: typeof p['body'] === 'string' ? p['body'] : '', acceptedAt: job.completed_at, providerId, deliveryStatus: callbacks?.find(row => row.external_id === providerId)?.delivery_status ?? null };
  }) };
}
/** Campaign cards for every personal launch: queue rows, WhatsApp receipts and contact replies. */
export async function readPersonalCampaignCards(client: Client, workspace: string) {
  const { personalWaCampaignCards } = await import('./personalWaCampaignCards');
  const { data: rows, error } = await client.from('campaign_activity_queue').select('id,wa_instance_id,target_ref,target_label,status,scheduled_for,created_at,completed_at,last_error,payload').eq('workspace_owner_id', workspace).not('wa_instance_id', 'is', null).order('created_at', { ascending: false }).limit(1000);
  if (error) throw new Error('טעינת קמפייני הוואטסאפ נכשלה');
  const text = (payload: Json, key: string) => payload && typeof payload === 'object' && !Array.isArray(payload) && typeof payload[key] === 'string' ? payload[key] as string : null;
  // Cards the user removed from the list stay out of it.
  const jobs = (rows ?? []).filter(row => !text(row.payload, 'hidden_at')).map(row => ({ id: row.id, instanceId: row.wa_instance_id, targetRef: row.target_ref, target: row.target_label, status: row.status, scheduledFor: row.scheduled_for, createdAt: row.created_at, completedAt: row.completed_at, error: row.last_error, batch: text(row.payload, 'wa_batch'), kind: text(row.payload, 'wa_kind'), name: text(row.payload, 'campaign_name'), body: text(row.payload, 'body'), providerId: text(row.payload, 'provider_message_id') }));
  const providerIds = [...new Set(jobs.flatMap(job => job.providerId ? [job.providerId] : []))];
  const receipts: { providerId: string; status: string; at: string | null }[] = [];
  for (let index = 0; index < providerIds.length; index += 200) {
    const { data, error: receiptError } = await client.from('personal_whatsapp_message_log').select('external_id,delivery_status,provider_timestamp').eq('workspace_owner_id', workspace).eq('direction', 'status').in('external_id', providerIds.slice(index, index + 200)).limit(2000);
    if (receiptError) throw new Error('טעינת אישורי השליחה נכשלה');
    for (const row of data ?? []) receipts.push({ providerId: row.external_id, status: row.delivery_status, at: row.provider_timestamp });
  }
  const contacts = [...new Set(jobs.filter(job => job.kind !== 'group' && job.kind !== 'status' && job.completedAt && job.targetRef).map(job => job.targetRef as string))];
  const since = jobs.reduce<string | null>((min, job) => job.completedAt && (!min || job.completedAt < min) ? job.completedAt : min, null);
  const replies: { chatId: string; at: string }[] = [];
  for (let index = 0; since && index < contacts.length; index += 200) {
    const { data, error: replyError } = await client.from('personal_whatsapp_message_log').select('chat_id,provider_timestamp,created_at').eq('workspace_owner_id', workspace).eq('direction', 'in').in('chat_id', contacts.slice(index, index + 200)).gte('created_at', since).limit(2000);
    if (replyError) throw new Error('טעינת התגובות נכשלה');
    for (const row of data ?? []) if (row.chat_id) replies.push({ chatId: row.chat_id, at: row.provider_timestamp ?? row.created_at });
  }
  const cards = personalWaCampaignCards(jobs, receipts, replies);
  // Contacts that are leads open their lead card and TORAFF chat from the campaign card.
  const phones = [...new Set(cards.flatMap(card => card.kind === 'group' ? [] : card.recipients.map(recipient => recipient.ref)).filter(ref => ref.endsWith('@c.us')).map(ref => ref.split('@')[0]!))];
  const leadByPhone = new Map<string, string>();
  for (let index = 0; index < phones.length; index += 200) {
    const { data } = await client.from('leads').select('id,phone_number').eq('workspace_owner_id', workspace).in('phone_number', phones.slice(index, index + 200));
    for (const row of data ?? []) if (row.phone_number) leadByPhone.set(row.phone_number, row.id);
  }
  // A card for one contact shows the latest message of that chat, whoever sent it.
  const singleChats = [...new Set(cards.flatMap(card => card.kind === 'contact' && card.recipients.length === 1 ? [card.recipients[0]!.ref] : []))];
  const lastByChat = new Map<string, { body: string; at: string; incoming: boolean }>();
  for (let index = 0; index < singleChats.length; index += 100) {
    const { data } = await client.from('personal_whatsapp_message_log').select('instance_id,chat_id,body,direction,provider_timestamp,created_at').eq('workspace_owner_id', workspace).in('direction', ['in', 'out']).in('chat_id', singleChats.slice(index, index + 100)).order('created_at', { ascending: false }).limit(1000);
    for (const row of data ?? []) { const key = `${row.instance_id}:${row.chat_id}`; if (!lastByChat.has(key) && row.body?.trim()) lastByChat.set(key, { body: row.body, at: row.provider_timestamp ?? row.created_at, incoming: row.direction === 'in' }); }
  }
  // Rita's follow-up chosen for each campaign; a merged chat card follows its newest launch.
  const followups = new Map<string, { mode: 'off' | 'semi' | 'autopilot'; identity: 'self' | 'rita' }>();
  const batchIds = cards.map(card => card.batch);
  for (let index = 0; index < batchIds.length; index += 200) {
    const { data } = await client.from('personal_wa_campaign_followups').select('batch,mode,identity').eq('workspace_owner_id', workspace).in('batch', batchIds.slice(index, index + 200));
    for (const row of data ?? []) followups.set(row.batch, { mode: row.mode as 'off' | 'semi' | 'autopilot', identity: row.identity as 'self' | 'rita' });
  }
  return cards.map(card => {
    const followup = followups.get(card.batch) ?? null;
    const recipients = card.recipients.map(recipient => ({ ...recipient, leadId: recipient.ref.endsWith('@c.us') ? leadByPhone.get(recipient.ref.split('@')[0]!) ?? null : null }));
    const only = card.kind === 'contact' && recipients.length === 1 ? recipients[0] : undefined;
    const logged = only ? lastByChat.get(`${card.instanceId}:${only.ref}`) : undefined;
    // The campaign message itself counts too, so a chat with no newer message shows what was sent.
    const own = card.lastSentAt && card.body ? { body: card.body, at: card.lastSentAt, incoming: false } : null;
    const lastMessage = only ? (logged && (!own || logged.at >= own.at) ? logged : own) : null;
    return { ...card, recipients, lastMessage, followup };
  });
}
/** Saves Rita's follow-up for launches of this workspace; each batch keeps its own sending line. */
export async function setPersonalBatchFollowup(admin: Client, workspace: string, batches: string[], followup: { mode: 'off' | 'semi' | 'autopilot'; identity: 'self' | 'rita' }) {
  const { data: rows, error } = await admin.from('campaign_activity_queue').select('wa_instance_id,payload').eq('workspace_owner_id', workspace).not('wa_instance_id', 'is', null).in('payload->>wa_batch', batches).limit(1000);
  if (error) throw new Error('שמירת מצב ריטה נכשלה');
  const instanceByBatch = new Map<string, string>();
  for (const row of rows ?? []) { const payload = row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload) ? row.payload as Record<string, unknown> : {}; const batch = typeof payload['wa_batch'] === 'string' ? payload['wa_batch'] : null; if (batch && row.wa_instance_id) instanceByBatch.set(batch, row.wa_instance_id); }
  const upserts = [...instanceByBatch].map(([batch, instance]) => ({ batch, workspace_owner_id: workspace, instance_id: instance, mode: followup.mode, identity: followup.identity }));
  if (!upserts.length) throw new Error('הקמפיין לא נמצא');
  const { error: saveError } = await admin.from('personal_wa_campaign_followups').upsert(upserts, { onConflict: 'batch' });
  if (saveError) throw new Error('שמירת מצב ריטה נכשלה');
  return { saved: upserts.length };
}
/** Marks finished launches as hidden from the campaign cards; jobs still waiting or sending are never hidden. */
export async function hidePersonalBatches(admin: Client, workspace: string, batches: string[]) {
  const { data: rows, error } = await admin.from('campaign_activity_queue').select('id,payload,status').eq('workspace_owner_id', workspace).not('wa_instance_id', 'is', null).in('payload->>wa_batch', batches);
  if (error) throw new Error('הסרת הכרטיסייה נכשלה');
  const done = (rows ?? []).filter(row => row.status !== 'pending' && row.status !== 'processing');
  const at = new Date().toISOString();
  for (const row of done) {
    const payload = row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload) ? row.payload : {};
    const { error: updateError } = await admin.from('campaign_activity_queue').update({ payload: { ...payload, hidden_at: at } }).eq('id', row.id).eq('workspace_owner_id', workspace);
    if (updateError) throw new Error('הסרת הכרטיסייה נכשלה');
  }
  return { hidden: done.length };
}
/** Cancels only the not yet sent jobs of one launch; sent or in-flight messages are untouched. */
export async function cancelPersonalBatch(admin: Client, workspace: string, batch: string) {
  const { data, error } = await admin.from('campaign_activity_queue').update({ status: 'cancelled' }).eq('workspace_owner_id', workspace).not('wa_instance_id', 'is', null).eq('status', 'pending').contains('payload', { wa_batch: batch }).select('id');
  if (error) throw new Error('ביטול הקמפיין נכשל');
  return { cancelled: data?.length ?? 0 };
}
/** Groups the broker deleted from the system for one WhatsApp account. */
export async function blockedPersonalGroups(admin: Client, workspace: string, instance: string): Promise<Set<string>> {
  const { data, error } = await (admin as any).from('personal_wa_blocked_groups').select('chat_id').eq('workspace_owner_id', workspace).eq('instance_id', instance);
  if (error) return new Set();
  return new Set(((data ?? []) as { chat_id: string }[]).map(row => row.chat_id));
}

/** Deletes a group from the whole system at once: hidden from every list, removed from saved lists, and every waiting job to it cancelled. */
export async function deletePersonalGroup(admin: Client, workspace: string, instance: string, chat: string, reason: string | null) {
  if (!/^[\d-]+@g\.us$/.test(chat)) throw new Error('invalid_group');
  const { error } = await (admin as any).from('personal_wa_blocked_groups').upsert({ workspace_owner_id: workspace, instance_id: instance, chat_id: chat, reason }, { onConflict: 'workspace_owner_id,instance_id,chat_id' });
  if (error) throw new Error('מחיקת הקבוצה נכשלה');
  const { data: cancelled } = await admin.from('campaign_activity_queue').update({ status: 'cancelled', last_error: 'group_deleted', updated_at: new Date().toISOString() } as never)
    .eq('workspace_owner_id', workspace).eq('wa_instance_id', instance).eq('target_ref', chat).in('status', ['pending', 'ready', 'processing']).select('id');
  const { data: lists } = await (admin as any).from('personal_wa_group_lists').select('id,group_ids').eq('workspace_owner_id', workspace).eq('instance_id', instance).contains('group_ids', [chat]);
  for (const list of (lists ?? []) as { id: string; group_ids: string[] }[]) await (admin as any).from('personal_wa_group_lists').update({ group_ids: list.group_ids.filter(id => id !== chat), updated_at: new Date().toISOString() }).eq('id', list.id);
  return { cancelled: cancelled?.length ?? 0 };
}

export async function enqueuePersonalCampaign(admin: Client, input: PersonalWaCampaignInput) {
  const { requireMonitoringRunning } = await import('./monitoringActivity.server');
  await requireMonitoringRunning(admin, input.workspace);
  const connection = await loadPersonalConnection(admin, input.workspace, input.accountId);
  // Dispatch verifies the live state, linked number and backlog immediately before sending.
  // Repeating that probe here can consume the provider's connection-check quota before the send.
  if (input.kind === 'group') {
    const groups = await personalGreenGroups(connection);
    const blocked = await blockedPersonalGroups(admin, input.workspace, connection.instance);
    if (input.targets.some(target => blocked.has(target.id))) throw new Error('אחת הקבוצות נמחקה מהמערכת ולא ניתן לשלוח אליה');
    const missing = input.targets.filter(target => !groups.some(group => group.id === target.id));
    if (missing.length) throw new Error(`הקבוצה לא נמצאה בחיבור האישי שלך: ${missing.map(target => target.name).join(', ').slice(0, 300)}. ייתכן שיצאת ממנה או שהיא נמחקה. רעננו את רשימת הקבוצות`);
  }
  if (input.media) await signedPersonalMedia(admin, input.workspace, input.media);
  for (const item of input.repeat?.media ?? []) await signedPersonalMedia(admin, input.workspace, item);
  const { error: limitError } = await admin.from('personal_whatsapp_campaign_limits').upsert({ instance_id: connection.instance, workspace_owner_id: input.workspace }, { onConflict: 'instance_id', ignoreDuplicates: true });
  if (limitError) console.error('[personal-wa-campaign] limits_row_failed', limitError.message);
  // Voice or file without typed text: an invisible caption keeps the database text rule satisfied.
  const body = input.message.trim() ? input.message : '\u200f';
  // A story limited to chosen contacts keeps its viewer list beside each batch; no row means everyone.
  if (input.kind === 'status' && (input.statusParticipants?.length || input.statusGroups?.length)) {
    const viewers = new Set(input.statusParticipants ?? []);
    const { personalGreenRequest } = await import('./personalWhatsAppProvider.server');
    for (const groupId of input.statusGroups ?? []) {
      const group = await personalGreenRequest(connection, 'getGroupData', { groupId }).catch(() => null) as { participants?: { id?: unknown }[] } | null;
      for (const member of group?.participants ?? []) { const id = String(member?.id ?? ''); if (/^972\d{8,9}@c\.us$/.test(id) && id !== `${connection.phone}@c.us`) viewers.add(id); }
    }
    if (!viewers.size) throw new Error('לא נמצאו אנשי קשר לצפייה בסטורי בקבוצות שנבחרו');
    const rows = [input.batch, ...(input.repeat?.batches ?? [])].map(batch => ({ batch, workspace_owner_id: input.workspace, participants: [...viewers].slice(0, 5000) }));
    const { error: audienceError } = await admin.from('personal_wa_status_audiences').upsert(rows, { onConflict: 'batch' });
    if (audienceError) throw new Error('שמירת הנמענים לסטורי נכשלה');
  }
  const enqueueOne = async (batch: string, text: string = body, media = input.media) => {
    const call = await admin.rpc('enqueue_personal_wa_campaign_named', { _owner: input.workspace, _instance: connection.instance, _batch: batch, _kind: input.kind, _targets: input.targets, _message: text, _ack: input.acknowledged, _media: media ?? null, _name: input.campaignName ?? '' });
    return call;
  };
  const { data, error } = await enqueueOne(input.batch);
  if (error) { console.error('[personal-wa-campaign] enqueue_failed', { message: error.message, kind: input.kind, targets: input.targets.length, workspace: input.workspace }); throw new Error(personalEnqueueErrorText(error.message)); }
  if (input.repeat) {
    for (const [index, batch] of input.repeat.batches.entries()) {
      // Each repeat may carry its own AI wording so a group never receives the exact same text twice.
      // A property post shows a different photo of the property on each repeat.
      const next = await enqueueOne(batch, input.repeat.variations?.[index] ?? body, input.repeat.media?.[index] ?? input.media);
      if (next.error) throw new Error(`נוספו לתור ${index + 1} פרסומים מתוך ${input.repeat.batches.length + 1}. התור מלא או שהמכסה הושגה`);
      const shifted = await admin.rpc('shift_personal_wa_batch', { _owner: input.workspace, _instance: connection.instance, _batch: batch, _offset_minutes: input.repeat.everyHours * 60 * (index + 1) });
      if (shifted.error) throw new Error('תזמון החזרה נכשל');
    }
  }
  // Contacts and groups: the follow-up chosen here decides what Rita does when someone replies.
  if (input.followup && input.kind !== 'status') {
    const { saveCampaignFollowups } = await import('./campaignReplies.server');
    await saveCampaignFollowups(admin, input.workspace, connection.instance, [input.batch, ...(input.repeat?.batches ?? [])], input.followup);
  }
  // Send now: move this launch's first batch to the front and dispatch immediately; the per-number gap between messages stays.
  if (input.immediate) {
    const started = await admin.rpc('start_personal_wa_batch_now', { _owner: input.workspace, _instance: connection.instance, _batch: input.batch });
    if (started.error) throw new Error('לא ניתן להתחיל את השליחה המיידית');
    await dispatchPersonalCampaigns(admin, connection.instance, { owner: input.workspace, batch: input.batch });
  }
  const outcome = await admin.from('campaign_activity_queue').select('id,status,payload,last_error').eq('workspace_owner_id', input.workspace).eq('wa_instance_id', connection.instance).contains('payload', { wa_batch: input.batch });
  if (outcome.error) throw new Error('לא ניתן לאמת את תוצאת השליחה. אין לשלוח שוב לפני בדיקת הסיכום');
  return { launch: data, accepted: (outcome.data ?? []).filter(job => job.payload && typeof job.payload === 'object' && !Array.isArray(job.payload) && typeof job.payload['provider_message_id'] === 'string').length,
    failed: (outcome.data ?? []).filter(job => job.status === 'failed').length, pending: (outcome.data ?? []).filter(job => job.status === 'pending' || job.status === 'processing').length };
}
export async function dispatchPersonalCampaigns(admin: Client, onlyInstance?: string, immediate?: { owner: string; batch: string }) {
  let dueQuery = admin.from('campaign_activity_queue').select('wa_instance_id').not('wa_instance_id', 'is', null).in('status', ['pending', 'processing']);
  // Immediate claims use the database clock after start; a local clock cutoff can miss the just-started job.
  if (!immediate) dueQuery = dueQuery.lte('scheduled_for', new Date().toISOString());
  if (onlyInstance) dueQuery = dueQuery.eq('wa_instance_id', onlyInstance);
  if (immediate) dueQuery = dueQuery.eq('workspace_owner_id', immediate.owner).contains('payload', { wa_batch: immediate.batch });
  const { data: due, error } = await dueQuery.order('scheduled_for').limit(100);
  if (error) throw new Error('Queue unavailable');
  const instances = [...new Set((due ?? []).map(job => job.wa_instance_id).filter((id): id is string => Boolean(id)))].slice(0, 5);
  let processed = 0;
  for (const instance of instances) {
    const { data, error: claimError } = immediate
      ? await admin.rpc('claim_personal_wa_batch_job', { _owner: immediate.owner, _instance: instance, _batch: immediate.batch })
      : await admin.rpc('claim_personal_wa_job', { _instance: instance });
    if (claimError) throw new Error(immediate ? 'השליחה לא התחילה. בדקו את החיבור, המכסה ומצב השליחה בחלונית ההגדרות' : 'Claim failed');
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    const job = data as Record<string, Json | undefined>;
    const payload = job['payload'];
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof job['id'] !== 'string' || typeof job['claimed_by'] !== 'string' || typeof job['workspace_owner_id'] !== 'string') throw new Error('Invalid claimed job');
    let providerId = ''; let failure = '';
    try {
      const connection = await loadPersonalConnectionByInstance(admin, job['workspace_owner_id'], instance);
      if (connection.instance !== instance) throw new Error('connection_changed');
      const kind = payload['wa_kind']; const message = payload['body'];
      // Group posts keep to the group days and hours the broker set (default any time); "send now" is the broker's own choice.
      if (kind === 'group' && !immediate) {
        const { data: perms } = await admin.from('personal_wa_reply_permissions').select('*').eq('workspace_owner_id', job['workspace_owner_id']).eq('instance_id', instance).maybeSingle();
        const { personalWaGroupHoursSchema, personalWaGroupWindowOpen, personalWaNextGroupWindow } = await import('./personalWaReplyPolicy');
        const parsed = personalWaGroupHoursSchema.safeParse((perms as any)?.group_hours ?? null);
        const hours = parsed.success ? parsed.data : null;
        if (!personalWaGroupWindowOpen(hours)) {
          const next = personalWaNextGroupWindow(hours);
          await admin.from('campaign_activity_queue').update({ status: 'pending', claimed_by: null, claim_expires_at: null, ...(next ? { scheduled_for: next.toISOString() } : {}) }).eq('id', job['id']);
          continue;
        }
      }
      if ((kind !== 'group' && kind !== 'status' && kind !== 'contact') || typeof message !== 'string' || typeof job['target_ref'] !== 'string') throw new Error('invalid_campaign');
      const media = payload['media'] ? waMediaSchema.parse(payload['media']) : undefined;
      const signed = media ? await signedPersonalMedia(admin, job['workspace_owner_id'], media) : undefined;
      const { requireMonitoringRunning } = await import('./monitoringActivity.server');
      await requireMonitoringRunning(admin, job['workspace_owner_id']);
      let participants: string[] = [];
      if (kind === 'status' && typeof payload['wa_batch'] === 'string') {
        const { data: audience, error: audienceError } = await admin.from('personal_wa_status_audiences').select('participants').eq('batch', payload['wa_batch']).eq('workspace_owner_id', job['workspace_owner_id']).maybeSingle();
        if (audienceError) throw new Error('status_audience_unavailable');
        participants = audience?.participants ?? [];
      }
      // A private contact who asked for removal never gets a campaign; every private campaign message offers removal.
      let outgoing = message;
      if (kind === 'contact' && !/@g\.us$/.test(job['target_ref'])) {
        const tail = phoneTail(job['target_ref']);
        const { data: leads } = await admin.from('leads').select('phone_number').eq('workspace_owner_id', job['workspace_owner_id']).eq('wa_opt_out', true).ilike('phone_number', `%${tail.slice(-4)}%`).limit(200);
        if ((leads ?? []).some(l => phoneTail(l.phone_number) === tail)) throw new Error('opted_out');
        outgoing = withOptOutFooter(message);
      }
      providerId = await sendPersonalGreenCampaign(connection, kind, job['target_ref'], outgoing, fetch, signed, participants);
    } catch (error) {
      const reason = error && typeof error === 'object' && 'reason' in error ? String((error as { reason: unknown }).reason) : '';
      failure = error instanceof Error ? `${error.message}${reason ? ` (${reason})` : ''}` : 'uncertain_delivery_review';
      console.error('[personal-wa-campaign] send_failed', { job: job['id'], target: job['target_ref'], reason: reason || failure });
    }
    const { data: finished, error: finishError } = await admin.rpc('finish_personal_wa_job', { _job: job['id'], _claim: job['claimed_by'], _provider_id: providerId, _error: failure });
    if (finishError || finished !== true) throw new Error('לא ניתן לשמור אישור שליחה. יש לבדוק את הסיכום לפני ניסיון נוסף');
    processed++;
  }
  return { processed };
}

async function signedPersonalMedia(admin: Client, owner: string, media: WaCampaignMedia) {
  if (!media.path.startsWith(`${owner}/`)) throw new Error('invalid_owned_media');
  const [folder, name] = media.path.split('/');
  if (!folder || !name) throw new Error('invalid_owned_media');
  const { data: files, error } = await admin.storage.from('personal-wa-media').list(folder, { search: name, limit: 2 });
  const file = files?.find(row => row.name === name);
  if (error || !file || Number(file.metadata?.['size']) !== media.size || file.metadata?.['mimetype'] !== media.mime) throw new Error('attachment_missing_or_changed');
  const { data, error: signError } = await admin.storage.from('personal-wa-media').createSignedUrl(media.path, 900);
  if (signError || !data?.signedUrl) throw new Error('attachment_unavailable');
  // WhatsApp plays MP4 videos inline; an iPhone MOV (same container family) is sent under an .mp4 name so it shows as a video, not a file.
  const fileName = media.mime === 'video/quicktime' ? media.name.replace(/\.mov$/i, '') + '.mp4' : media.name;
  return { urlFile: data.signedUrl, fileName };
}
export function personalEnqueueErrorText(raw: string): string {
  const reasons: [RegExp, string][] = [
    [/own connected personal WhatsApp/i, 'החיבור האישי מנותק או אינו פעיל בחשבון הזה. חברו מחדש את הוואטסאפ האישי בחלונית חיבורים'],
    [/another workspace/i, 'המספר האישי מחובר לחשבון אחר ולכן אי אפשר לשלוח ממנו כאן'],
    [/paused/i, 'שליחת הקמפיינים מהוואטסאפ האישי מושהית. חדשו אותה ונסו שוב'],
    [/Maximum (20|100) queued/i, 'חריגה ממכסה: כבר ממתינים עד 100 יעדים. המתינו לסיום השליחות הקודמות'],
    [/Maximum (10|25) targets/i, 'חריגה ממכסה: אפשר לבחור עד 25 יעדים בכל קמפיין'],
    [/Invalid or duplicate targets/i, 'קבוצה לא נמצאה או שמזהה היעד אינו תקין. רעננו את רשימת הקבוצות'],
    [/missing risk acknowledgement/i, 'תוכן ההודעה ריק או ארוך מדי, או שלא אושר הסיכון'],
    [/invalid_owned_media/i, 'הקובץ המצורף אינו שייך לחשבון. צרפו אותו מחדש'],
    [/invalid_campaign_name/i, 'שם הקמפיין ארוך מדי'],
    [/Invalid personal WhatsApp job/i, 'השליחה נחסמה בבדיקת הבטיחות של התור. לא נשלחה אף הודעה. הפרטים נשמרו לבדיקת מנהל המערכת'],
  ];
  return reasons.find(([pattern]) => pattern.test(raw))?.[1] ?? `לא ניתן להוסיף לתור (${raw.slice(0, 120)})`;
}
