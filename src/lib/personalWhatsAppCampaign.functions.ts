import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { personalWaCampaignInput } from './personalWhatsAppCampaignPolicy';

const workspaceInput = z.object({ workspace: z.string().uuid(), accountId: z.string().uuid().optional() });
export const getPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, readPersonalQueue, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  let instance: string | undefined;
  if (data.accountId) {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    instance = (await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId)).instance;
  }
  return readPersonalQueue(context.supabase, data.workspace, instance);
});
export const getPersonalWaGroups = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  // Saved verified connection plus the provider list response is sufficient for read-only choices.
  const { personalGreenGroups } = await import('./personalWhatsAppProvider.server');
  const { blockedPersonalGroups } = await import('./personalWhatsAppCampaign.server');
  // Groups deleted from the system never show again in any list.
  const [groups, blocked] = await Promise.all([personalGreenGroups(connection), blockedPersonalGroups(supabaseAdmin, data.workspace, connection.instance)]);
  return groups.filter(group => !blocked.has(group.id));
});
export const deletePersonalWaGroup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ chat: z.string().regex(/^[\d-]+@g\.us$/), reason: z.string().max(60).nullable().optional() }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection, deletePersonalGroup } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  return deletePersonalGroup(supabaseAdmin, data.workspace, connection.instance, data.chat, data.reason ?? null);
});
export const getPersonalWaGroupDetails = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ ids: z.array(z.string().regex(/^[\d-]+@g\.us$/)).min(1).max(40) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const { personalGreenGroupDetails } = await import('./personalWhatsAppProvider.server');
  return personalGreenGroupDetails(connection, data.ids);
});
export const getPersonalWaContacts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const { savedPersonalContacts, queueContactSync } = await import('./personalWaContactSync.server');
  const rows = await savedPersonalContacts(supabaseAdmin, data.workspace, connection.instance);
  await queueContactSync(supabaseAdmin, data.workspace, connection.instance);
  return rows;
});
export const getPersonalWaContactDetails = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ ids: z.array(z.string().regex(/^972\d{8,9}@c\.us$/)).min(1).max(40) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const { personalGreenContactDetails } = await import('./personalWhatsAppProvider.server');
  return personalGreenContactDetails(connection, data.ids);
});
export const launchPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => personalWaCampaignInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, enqueuePersonalCampaign } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return enqueuePersonalCampaign(supabaseAdmin, data);
});
/**
 * Clears a safety pause on its own so sending never stays stuck: after an unverified send,
 * the connection is checked, stale sends are closed as failed (never sent again), and sending resumes.
 * A pause the user chose is left alone.
 */
export const healPersonalWaPause = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const { healPersonalPause } = await import('./personalWhatsAppCampaign.server');
  return { paused: (await healPersonalPause(supabaseAdmin, data.workspace, connection)).paused };
});
export const controlPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ action: z.enum(['pause', 'resume', 'cancel']), acknowledged: z.boolean() }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.action === 'resume') {
    if (!data.acknowledged) throw new Error('נדרש אישור הסיכון מחדש');
    const { checkPersonalGreen } = await import('./personalWhatsAppProvider.server');
    await checkPersonalGreen(await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId));
    // Unknown sends stay failed and are never retried automatically.
    const instance = (await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId)).instance;
    const { error } = await supabaseAdmin.from('campaign_activity_queue').update({ status: 'failed', last_error: 'uncertain_delivery_review' }).eq('workspace_owner_id', data.workspace).eq('wa_instance_id', instance).eq('status', 'processing').or(`claim_expires_at.lt.${new Date().toISOString()},updated_at.lt.${new Date(Date.now() - 10 * 60_000).toISOString()}`);
    if (error) throw new Error('לא ניתן לבדוק את השליחות הקודמות');
    const { count, error: processingError } = await supabaseAdmin.from('campaign_activity_queue').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', data.workspace).eq('wa_instance_id', instance).eq('status', 'processing');
    if (processingError) throw new Error('לא ניתן לבדוק את השליחות הקודמות');
    if (count) throw new Error('שליחה עדיין מתבצעת; יש להמתין');
  }
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace, data.accountId);
  const ensured = await supabaseAdmin.from('personal_whatsapp_campaign_limits').upsert({ instance_id: connection.instance, workspace_owner_id: data.workspace, paused: data.action !== 'resume', pause_reason: data.action === 'resume' ? null : 'user_paused' }, { onConflict: 'instance_id', ignoreDuplicates: true });
  if (ensured.error) throw new Error('שמירת מצב הפעילות נכשלה');
  const { error } = await supabaseAdmin.from('personal_whatsapp_campaign_limits').update({ paused: data.action !== 'resume', pause_reason: data.action === 'resume' ? null : 'user_paused' }).eq('workspace_owner_id', data.workspace).eq('instance_id', connection.instance);
  if (error) throw new Error('עדכון ההשהיה נכשל');
  if (data.action === 'cancel') {
    const { error: cancelError } = await supabaseAdmin.from('campaign_activity_queue').update({ status: 'cancelled' }).eq('workspace_owner_id', data.workspace).eq('wa_instance_id', connection.instance).eq('status', 'pending');
    if (cancelError) throw new Error('ביטול התור נכשל');
  }
  return { ok: true };
});
export const handlePersonalWaTick = createServerOnlyFn(async (request: Request) => {
  const { requireServiceBearer } = await import('./ritaVoiceSecurity.server');
  try { requireServiceBearer(request); } catch { return Response.json({ error: 'Unauthorized' }, { status: 401 }); }
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { dispatchPersonalCampaigns } = await import('./personalWhatsAppCampaign.server');
  // Replies to campaigns that the webhook could not hand over get their draft or answer here.
  const { syncCampaignReplies } = await import('./campaignReplies.server');
  const replies = syncCampaignReplies(supabaseAdmin).catch(error => { console.error('[personal-wa-tick] replies_sync_failed', error instanceof Error ? error.message : String(error)); return null; });
  try { const result = await dispatchPersonalCampaigns(supabaseAdmin); return Response.json({ ...result, replies: await replies }); }
  catch { await replies; return Response.json({ error: 'Personal WhatsApp queue requires review' }, { status: 503 }); }
});
export const getPersonalWaCampaignCards = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ workspace: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, readPersonalCampaignCards } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  return readPersonalCampaignCards(context.supabase, data.workspace);
});
export const cancelPersonalWaBatch = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ workspace: z.string().uuid(), batch: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, cancelPersonalBatch } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return cancelPersonalBatch(supabaseAdmin, data.workspace, data.batch);
});

/** Removes sent cards from the campaigns list only; the messages and the chat history stay. */
export const hidePersonalWaBatches = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ workspace: z.string().uuid(), batches: z.array(z.string().uuid()).min(1).max(200) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, hidePersonalBatches } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return hidePersonalBatches(supabaseAdmin, data.workspace, data.batches);
});

/** Rita's follow-up for one campaign card (all its launches), changeable after sending, in the queue or scheduled. */
export const setPersonalWaBatchFollowup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ workspace: z.string().uuid(), batches: z.array(z.string().uuid()).min(1).max(200), mode: z.enum(['off', 'semi', 'autopilot']), identity: z.enum(['self', 'rita']) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, setPersonalBatchFollowup } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return setPersonalBatchFollowup(supabaseAdmin, data.workspace, data.batches, { mode: data.mode, identity: data.identity });
});
