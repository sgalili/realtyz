import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
const ws = z.object({ workspace: z.string().uuid() });
export const readPersonalWaDrafts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace, true);
  const [drafts, previous] = await Promise.all([
    context.supabase.from('personal_whatsapp_campaign_drafts').select('id,name,body').eq('workspace_owner_id', data.workspace).eq('user_id', context.userId).order('created_at', { ascending: false }).limit(100),
    context.supabase.from('campaign_activity_queue').select('id,payload,status').eq('workspace_owner_id', data.workspace).eq('created_by', context.userId).not('wa_instance_id', 'is', null).in('status', ['completed','pending','processing','failed']).order('created_at', { ascending: false }).limit(100),
  ]);
  if (drafts.error || previous.error) throw new Error('טעינת ההודעות השמורות נכשלה');
  const sent: { id: string; ids: string[]; name: string; body: string; status: string }[] = [];
  const seen = new Map<string, { id: string; ids: string[]; name: string; body: string; status: string }>();
  for (const row of previous.data ?? []) {
    const payload = row.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) continue;
    const body = payload['body'];
    if (typeof body !== 'string' || !body) continue;
    const existing = seen.get(body);
    if (existing) { existing.ids.push(row.id); continue; }
    const item = { id: row.id, ids: [row.id], name: String(payload['campaign_name'] || body.split('\n')[0] || '').slice(0, 100), body, status: row.status };
    sent.push(item);
    seen.set(body, item);
  }
  return { drafts: drafts.data ?? [], sent };
});
export const savePersonalWaDraft = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => ws.extend({ name: z.string().trim().min(1).max(100), body: z.string().trim().min(1).max(4000) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const { error } = await context.supabase.from('personal_whatsapp_campaign_drafts').insert({ user_id: context.userId, workspace_owner_id: data.workspace, name: data.name, body: data.body });
  if (error) throw new Error('שמירת הטיוטה נכשלה');
  return { saved: true };
});
