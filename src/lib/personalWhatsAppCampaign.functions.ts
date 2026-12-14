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
  return personalGreenGroups(connection);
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
  const { data: limit } = await supabaseAdmin.from('personal_whatsapp_campaign_limits').select('paused,pause_reason').eq('workspace_owner_id', data.workspace).eq('instance_id', connection.instance).maybeSingle();
  if (!limit?.paused || limit.pause_reason === 'user_paused') return { paused: !!limit?.paused };
  const { checkPersonalGreen } = await import('./personalWhatsAppProvider.server');
  await checkPersonalGreen(connection);
  const now = new Date();
  await supabaseAdmin.from('campaign_activity_queue').update({ status: 'failed', last_error: 'uncertain_delivery_review' }).eq('workspace_owner_id', data.workspace).eq('wa_instance_id', connection.instance).eq('status', 'processing').or(`claim_expires_at.lt.${now.toISOString()},updated_at.lt.${new Date(now.getTime() - 10 * 60_000).toISOString()}`);
  const { count } = await supabaseAdmin.from('campaign_activity_queue').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', data.workspace).eq('wa_instance_id', connection.instance).eq('status', 'processing');
  if (count) return { paused: true };
  const { error } = await supabaseAdmin.from('personal_whatsapp_campaign_limits').update({ paused: false, pause_reason: null }).eq('workspace_owner_id', data.workspace).eq('instance_id', connection.instance).neq('pause_reason', 'user_paused');
  return { paused: !!error };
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
  try { return Response.json(await dispatchPersonalCampaigns(supabaseAdmin)); }
  catch { return Response.json({ error: 'Personal WhatsApp queue requires review' }, { status: 503 }); }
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
