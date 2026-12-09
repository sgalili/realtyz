import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { personalWaReplySchema } from './personalWaReplyPolicy';

const scope = z.object({ workspace: z.string().uuid(), instance: z.string().regex(/^\d+$/) });

export const readPersonalWaReplyPermissions = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.parse(input)).handler(async ({ data, context }) => {
    const { requirePersonalReplyAccount, readPersonalReplyPermissions } = await import('./personalWaReplyPermissions.server');
    await requirePersonalReplyAccount(context.supabase, context.userId, data.workspace, data.instance);
    return readPersonalReplyPermissions(context.supabase, data.workspace, data.instance);
  });

export const savePersonalWaReplyIdentity = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.extend({ identity: z.enum(['self', 'rita']) }).parse(input))
  .handler(async ({ data, context }) => {
    const { requirePersonalReplyAccount, updatePersonalReplyIdentity } = await import('./personalWaReplyPermissions.server');
    await requirePersonalReplyAccount(context.supabase, context.userId, data.workspace, data.instance);
    return updatePersonalReplyIdentity(context.supabase, data.workspace, data.instance, data.identity);
  });

export const savePersonalWaReplyPermissions = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.extend({ settings: personalWaReplySchema, confirmed: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { requirePersonalReplyAccount, readPersonalReplyPermissions } = await import('./personalWaReplyPermissions.server');
    await requirePersonalReplyAccount(context.supabase, context.userId, data.workspace, data.instance);
    if (data.settings.mode !== 'notify' && !data.confirmed) throw new Error('יש לאשר את גבולות המענה');
    const saved = await context.supabase.from('personal_wa_reply_permissions').upsert({
      workspace_owner_id: data.workspace, instance_id: data.instance, days: data.settings.days,
      start_time: data.settings.start, end_time: data.settings.end, identity: data.settings.identity,
      mode: data.settings.mode, daily_hours: data.settings.dailyHours ?? null, updated_at: new Date().toISOString(),
    }, { onConflict: 'workspace_owner_id,instance_id' });
    if (saved.error) throw new Error('שמירת ההרשאות נכשלה');
    return readPersonalReplyPermissions(context.supabase, data.workspace, data.instance);
  });