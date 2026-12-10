import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { personalWaCampaignInput } from './personalWhatsAppCampaignPolicy';

const workspaceInput = z.object({ workspace: z.string().uuid() });
export const getPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, readPersonalQueue } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  return readPersonalQueue(context.supabase, data.workspace);
});
export const getPersonalWaGroups = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace);
  const { checkPersonalGreenReadable, personalGreenGroups } = await import('./personalWhatsAppProvider.server');
  await checkPersonalGreenReadable(connection);
  return personalGreenGroups(connection);
});
export const getPersonalWaGroupDetails = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ ids: z.array(z.string().regex(/^[\d-]+@g\.us$/)).min(1).max(40) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace);
  const { personalGreenGroupDetails } = await import('./personalWhatsAppProvider.server');
  return personalGreenGroupDetails(connection, data.ids);
});
export const getPersonalWaContacts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace);
  const { checkPersonalGreenReadable, personalGreenContacts } = await import('./personalWhatsAppProvider.server');
  await checkPersonalGreenReadable(connection);
  return personalGreenContacts(connection);
});
export const getPersonalWaContactDetails = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ ids: z.array(z.string().regex(/^972\d{8,9}@c\.us$/)).min(1).max(40) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const connection = await loadPersonalConnection(supabaseAdmin, data.workspace);
  const { personalGreenContactDetails } = await import('./personalWhatsAppProvider.server');
  return personalGreenContactDetails(connection, data.ids);
});
export const launchPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => personalWaCampaignInput.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, enqueuePersonalCampaign } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return enqueuePersonalCampaign(supabaseAdmin, data);
});
export const controlPersonalWaCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => workspaceInput.extend({ action: z.enum(['pause', 'resume', 'cancel']), acknowledged: z.boolean() }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa, loadPersonalConnection } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.action === 'resume') {
    if (!data.acknowledged) throw new Error('נדרש אישור הסיכון מחדש');
    const { checkPersonalGreen } = await import('./personalWhatsAppProvider.server');
    await checkPersonalGreen(await loadPersonalConnection(supabaseAdmin, data.workspace));
    // Unknown sends stay failed and are never retried automatically.
    const { error } = await supabaseAdmin.from('campaign_activity_queue').update({ status: 'failed', last_error: 'uncertain_delivery_review' }).eq('workspace_owner_id', data.workspace).not('wa_instance_id', 'is', null).eq('status', 'processing').lt('claim_expires_at', new Date().toISOString());
    if (error) throw new Error('לא ניתן לבדוק את השליחות הקודמות');
    const { count, error: processingError } = await supabaseAdmin.from('campaign_activity_queue').select('id', { count: 'exact', head: true }).eq('workspace_owner_id', data.workspace).not('wa_instance_id', 'is', null).eq('status', 'processing');
    if (processingError) throw new Error('לא ניתן לבדוק את השליחות הקודמות');
    if (count) throw new Error('שליחה עדיין מתבצעת; יש להמתין');
  }
  // Create the pause row even before the first campaign; never change connection credentials.
  const setting = await supabaseAdmin.from('workspace_whatsapp_settings').select('green_api_instance_id').eq('workspace_owner_id', data.workspace).maybeSingle();
  if (setting.error || !setting.data?.green_api_instance_id) throw new Error('לא נמצא חיבור אישי לניהול הפעילות');
  const ensured = await supabaseAdmin.from('personal_whatsapp_campaign_limits').upsert({ instance_id: setting.data.green_api_instance_id, workspace_owner_id: data.workspace, paused: data.action !== 'resume', pause_reason: data.action === 'resume' ? null : 'user_paused' }, { onConflict: 'instance_id', ignoreDuplicates: true });
  if (ensured.error) throw new Error('שמירת מצב הפעילות נכשלה');
  const { error } = await supabaseAdmin.from('personal_whatsapp_campaign_limits').update({ paused: data.action !== 'resume', pause_reason: data.action === 'resume' ? null : 'user_paused' }).eq('workspace_owner_id', data.workspace);
  if (error) throw new Error('עדכון ההשהיה נכשל');
  if (data.action === 'cancel') {
    const { error: cancelError } = await supabaseAdmin.from('campaign_activity_queue').update({ status: 'cancelled' }).eq('workspace_owner_id', data.workspace).not('wa_instance_id', 'is', null).eq('status', 'pending');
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