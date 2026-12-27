import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { defaultPersonalWaReplySettings, personalWaReplySchema, personalWaReplyWindow } from './personalWaReplyPolicy';
type Client = SupabaseClient<Database>;

export async function requirePersonalReplyAccount(client: Client, user: string, workspace: string, instance: string) {
  if (user !== workspace) throw new Error('רק בעל חשבון הוואטסאפ יכול לעדכן את הרשאות המענה');
  const result = await client.from('workspace_whatsapp_settings').select('green_api_instance_id,qr_status').eq('workspace_owner_id', workspace).maybeSingle();
  if (!result.error && result.data?.green_api_instance_id === instance && result.data.qr_status === 'connected') return;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const secondary = await supabaseAdmin.from('personal_whatsapp_accounts').select('id').eq('workspace_owner_id', workspace).eq('green_api_instance_id', instance).eq('qr_status', 'connected').maybeSingle();
  if (secondary.error || !secondary.data) throw new Error('חשבון הוואטסאפ השתנה או אינו מחובר');
}

export async function readPersonalReplyPermissions(client: Client, workspace: string, instance: string) {
  const result = await client.from('personal_wa_reply_permissions').select('*').eq('workspace_owner_id', workspace).eq('instance_id', instance).maybeSingle();
  if (result.error) throw new Error('טעינת הרשאות המענה נכשלה');
  if (!result.data) return null;
  return personalWaReplySchema.parse({ days: result.data.days, start: result.data.start_time.slice(0, 5), end: result.data.end_time.slice(0, 5), identity: result.data.identity, mode: result.data.mode, ...(result.data.daily_hours ? { dailyHours: result.data.daily_hours } : {}), groupHours: (result.data as any).group_hours ?? null });
}

export async function updatePersonalReplyIdentity(client: Client, workspace: string, instance: string, identity: 'self' | 'rita') {
  const existing = await readPersonalReplyPermissions(client, workspace, instance);
  const result = existing
    ? await client.from('personal_wa_reply_permissions').update({ identity, updated_at: new Date().toISOString() }).eq('workspace_owner_id', workspace).eq('instance_id', instance)
    : await client.from('personal_wa_reply_permissions').insert({ workspace_owner_id: workspace, instance_id: instance, days: defaultPersonalWaReplySettings.days, start_time: defaultPersonalWaReplySettings.start, end_time: defaultPersonalWaReplySettings.end, mode: 'notify', identity });
  if (result.error) throw new Error('שמירת זהות המענה נכשלה');
  return readPersonalReplyPermissions(client, workspace, instance);
}

export async function requirePersonalReplyWindow(client: Client, workspace: string, instance: string) {
  const settings = await readPersonalReplyPermissions(client, workspace, instance);
  if (settings && !personalWaReplyWindow(settings)) throw new Error('המענה האישי אינו פעיל ביום או בשעה הנוכחיים');
  return settings;
}