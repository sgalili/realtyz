import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const chatInput = z.object({ instance: z.string().regex(/^\d+$/), chat: z.string().regex(/^972\d{8,9}@c\.us$/) });

/** Rita's drafts and answers for one chat, newest last. RLS limits rows to workspaces the caller may access. */
export const listCampaignReplies = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((value: unknown) => chatInput.parse(value)).handler(async ({ data, context }) => {
  const rows = await context.supabase.from('personal_wa_campaign_replies').select('id,batch,incoming_text,reply,status,mode,identity,last_error,created_at').eq('instance_id', data.instance).eq('chat_id', data.chat).order('created_at', { ascending: false }).limit(20);
  if (rows.error) throw new Error('לא ניתן לטעון את טיוטות ריטה');
  return rows.data.reverse();
});

/** Team members of the workspace may act on its drafts: row access is checked under the caller's own RLS. */
async function ownReply(caller: { from: (table: 'personal_wa_campaign_replies') => any }, id: string) {
  const visible = await caller.from('personal_wa_campaign_replies').select('id').eq('id', id).maybeSingle();
  if (visible.error || !visible.data) throw new Error('הטיוטה לא נמצאה');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const row = await supabaseAdmin.from('personal_wa_campaign_replies').select('*').eq('id', id).maybeSingle();
  if (row.error || !row.data) throw new Error('הטיוטה לא נמצאה');
  return { admin: supabaseAdmin, row: row.data };
}

/** The user approved this exact text: send it once. */
export const approveCampaignReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((value: unknown) => z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(2000) }).parse(value)).handler(async ({ data, context }) => {
  const { admin, row } = await ownReply(context.supabase, data.id);
  if (row.status !== 'draft' && row.status !== 'received') throw new Error('הטיוטה כבר טופלה');
  const { sendCampaignReply } = await import('./campaignReplies.server');
  await sendCampaignReply(admin, row, data.text, true);
  return { ok: true };
});

export const dismissCampaignReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((value: unknown) => z.object({ id: z.string().uuid() }).parse(value)).handler(async ({ data, context }) => {
  const { admin, row } = await ownReply(context.supabase, data.id);
  const saved = await admin.from('personal_wa_campaign_replies').update({ status: 'dismissed', updated_at: new Date().toISOString() }).eq('id', row.id).in('status', ['draft', 'received']);
  if (saved.error) throw new Error('לא ניתן לבטל את הטיוטה');
  return { ok: true };
});

/** Picks up replies the webhook could not hand over, so no reply waits without a draft. */
export const syncMyCampaignReplies = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { syncCampaignReplies } = await import('./campaignReplies.server');
  return syncCampaignReplies(supabaseAdmin, context.userId, 15_000);
});

/** Open drafts per chat for the campaign cards: one line with the newest draft. */
export const listCampaignDrafts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const rows = await context.supabase.from('personal_wa_campaign_replies').select('instance_id,chat_id,status').eq('workspace_owner_id', context.userId).in('status', ['draft', 'uncertain']).order('created_at', { ascending: false }).limit(200);
  if (rows.error) return [];
  return rows.data.map(row => `${row.instance_id}:${row.chat_id}`);
});
