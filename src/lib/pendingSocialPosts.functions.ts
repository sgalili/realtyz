import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { pendingSocialPayload, type PendingSocialPost } from './pendingSocialPosts';

const scopeInput = z.object({ workspace: z.string().uuid() });
const saveInput = scopeInput.extend({ id: z.string().uuid().optional(), channel: z.enum(['facebook', 'instagram']), payload: pendingSocialPayload });

// RLS remains authoritative; the current-workspace check also rejects stale browser scope.
export const savePendingSocialPost = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator(input => saveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: owner, error } = await context.supabase.rpc('current_workspace_owner');
    if (error || owner !== data.workspace) throw new Error('סביבת העבודה השתנתה. יש לפתוח את הפוסט מחדש.');
    const id = data.id ?? crypto.randomUUID();
    const { data: row, error: saveError } = await context.supabase.from('campaign_composer_sessions').upsert({
      id, user_id: context.userId, workspace_owner_id: data.workspace,
      channel: `pending:${data.channel}:${id}`, payload: data.payload, updated_at: new Date().toISOString(),
    }, { onConflict: 'workspace_owner_id,channel' }).select('id').single();
    if (saveError) throw new Error('שמירת הפוסט הממתין נכשלה. התוכן נשאר בחלון העריכה.');
    return { id: row.id };
  });

export const listPendingSocialPosts = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator(input => scopeInput.extend({ page: z.number().int().min(0).default(0) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: owner, error } = await context.supabase.rpc('current_workspace_owner');
    if (error || owner !== data.workspace) throw new Error('סביבת העבודה אינה זמינה.');
    const { data: rows, error: readError } = await context.supabase.from('campaign_composer_sessions')
      .select('id,channel,payload,updated_at').eq('workspace_owner_id', data.workspace).like('channel', 'pending:%')
      .order('updated_at', { ascending: false }).range(data.page * 20, data.page * 20 + 19);
    if (readError) throw new Error('לא ניתן לטעון את הפוסטים הממתינים כרגע.');
    return (rows ?? []).flatMap(row => {
      const channel = row.channel.split(':')[1];
      const parsed = pendingSocialPayload.safeParse(row.payload);
      return parsed.success && (channel === 'facebook' || channel === 'instagram')
        ? [{ id: row.id, channel, payload: parsed.data, updated_at: row.updated_at } satisfies PendingSocialPost] : [];
    });
  });

export const removePendingSocialPost = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator(input => scopeInput.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: owner, error } = await context.supabase.rpc('current_workspace_owner');
    if (error || owner !== data.workspace) throw new Error('סביבת העבודה השתנתה.');
    const { error: removeError } = await context.supabase.from('campaign_composer_sessions').delete()
      .eq('id', data.id).eq('workspace_owner_id', data.workspace).like('channel', 'pending:%');
    if (removeError) throw new Error('לא ניתן להסיר את הפוסט מהתור כרגע.');
    return { success: true };
  });