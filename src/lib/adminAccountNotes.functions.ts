import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const saveAdminAccountNote = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.discriminatedUnion('action', [
    z.object({ action: z.literal('save'), userId: z.string().uuid(), note: z.string().trim().max(20000) }),
    z.object({ action: z.literal('complete'), userId: z.string().uuid(), completed: z.boolean() }),
  ]).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (roleError || !allowed) throw new Error('הפעולה זמינה לסופר אדמין בלבד');
    const { data: old, error: readError } = await context.supabase.from('admin_account_notes').select('note,completed').eq('user_id', data.userId).maybeSingle();
    if (readError) throw new Error('קריאת ההערה נכשלה');
    const changes = { updated_by: context.userId, updated_at: new Date().toISOString() };
    const query = data.action === 'save'
      ? context.supabase.from('admin_account_notes').upsert({ ...changes, user_id: data.userId, note: data.note, completed: data.note === old?.note ? old.completed : false })
      : context.supabase.from('admin_account_notes').update({ ...changes, completed: data.completed }).eq('user_id', data.userId);
    const { data: saved, error } = await query.select('user_id,note,completed').single();
    if (error) throw new Error('שמירת ההערה נכשלה');
    return saved;
  });