import { createServerOnlyFn } from '@tanstack/react-start';
import { z } from 'zod';

export const handleContactSync = createServerOnlyFn(async (request: Request) => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const allowed = await supabaseAdmin.rpc('verify_internal_secret', { _secret: request.headers.get('x-cron-secret') ?? '' });
  if (allowed.error || !allowed.data) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const input = z.object({ owner: z.string().uuid(), instance: z.string().regex(/^\d+$/) }).strict().parse(await request.json());
    const { runContactSync } = await import('./personalWaContactSync.server');
    return Response.json(await runContactSync(supabaseAdmin, input.owner, input.instance));
  } catch { return Response.json({ error: 'סנכרון אנשי הקשר לא הושלם' }, { status: 503 }); }
});