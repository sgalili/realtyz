import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const scope = z.object({ workspace: z.string().uuid() });
export const readMonitoringActivity = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.parse(input)).handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('monitoring_activity_paused', { _ws: data.workspace });
    if (result.error || typeof result.data !== 'boolean') throw new Error('לא ניתן לבדוק את מצב הניטור');
    return { paused: result.data };
  });
export const controlMonitoringActivity = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scope.extend({ paused: z.boolean(), confirmed: z.boolean().default(false) }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('control_monitoring_activity', { _ws: data.workspace, _paused: data.paused, _confirmed: data.confirmed });
    if (result.error || typeof result.data !== 'boolean') throw new Error(result.error?.message ?? 'עדכון הפעילות נכשל');
    return { paused: result.data };
  });