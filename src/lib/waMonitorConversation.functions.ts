import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const scope = z.object({ workspace: z.string().uuid() });
export const readWaMonitorConversations = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => scope.parse(input)).handler(async ({ data, context }) => {
  const access = await context.supabase.rpc('ws_current_access', { _ws: data.workspace });
  if (access.error || !access.data) throw new Error('אין הרשאה לסביבת העבודה');
  const conversations = await context.supabase.from('wa_monitor_conversations').select('*').eq('workspace_owner_id', data.workspace).order('created_at', { ascending: false }).limit(100);
  if (conversations.error) throw new Error('טעינת השיחות נכשלה');
  const ids = conversations.data.map(c => c.id);
  const turns = ids.length ? await context.supabase.from('wa_monitor_conversation_turns').select('*').eq('workspace_owner_id', data.workspace).in('conversation_id', ids).order('created_at').limit(1000) : { data: [], error: null };
  if (turns.error) throw new Error('טעינת הודעות השיחה נכשלה');
  return { conversations: conversations.data, turns: turns.data ?? [] };
});
export const actOnWaMonitorConversation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => scope.extend({ id: z.string().uuid(), action: z.enum(['close', 'mode', 'send']), mode: z.enum(['manual', 'copilot']).optional(), turn: z.string().uuid().optional(), text: z.string().trim().min(1).max(2000).optional(), confirmed: z.boolean().default(false) }).parse(input)).handler(async ({ data, context }) => {
  const { authorizePersonalWa } = await import('./personalWhatsAppCampaign.server');
  await authorizePersonalWa(context.supabase, context.userId, data.workspace);
  const own = await context.supabase.from('wa_monitor_conversations').select('*').eq('id', data.id).eq('workspace_owner_id', data.workspace).single();
  if (own.error || !own.data) throw new Error('השיחה אינה זמינה');
  const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server');
  if (data.action === 'close') {
    const saved = await admin.from('wa_monitor_conversations').update({ status: 'closed', closed_at: new Date().toISOString(), mode: 'manual' }).eq('id', data.id);
    if (saved.error) throw new Error('סיום השיחה נכשל');
    return { ok: true };
  }
  if (own.data.status !== 'active') throw new Error('השיחה הסתיימה. שיחה חדשה דורשת אישור חדש');
  if (data.action === 'mode') {
    if (!data.mode) throw new Error('יש לבחור אופן טיפול');
    const saved = await admin.from('wa_monitor_conversations').update({ mode: data.mode }).eq('id', data.id);
    if (saved.error) throw new Error('עדכון הטיפול נכשל');
    return { ok: true };
  }
  if (!data.confirmed || !data.turn || !data.text) throw new Error('נדרש אישור מפורש לשליחה');
  const turn = await admin.from('wa_monitor_conversation_turns').select('*').eq('id', data.turn).eq('conversation_id', data.id).eq('workspace_owner_id', data.workspace).single();
  if (turn.error || !turn.data) throw new Error('ההודעה אינה זמינה');
  const { sendConversationTurn } = await import('./waMonitorConversation.server');
  await sendConversationTurn(admin, own.data, turn.data, data.text, true);
  return { ok: true };
});
