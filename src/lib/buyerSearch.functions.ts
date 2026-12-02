import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
export const getBuyerSearches = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ workspaceId:z.string().uuid(),leadId:z.string().uuid().optional() }).parse(input))
  .handler(async ({ data,context }) => {
    const query = context.supabase.from('buyer_search_jobs').select('*').eq('workspace_owner_id',data.workspaceId).neq('status','cancelled').order('created_at',{ ascending:false }).limit(data.leadId ? 1 : 12);
    if (data.leadId) query.eq('lead_id',data.leadId);
    const result = await query;
    if (result.error) throw new Error('טעינת החיפוש נכשלה');
    return result.data ?? [];
  });
export const startBuyerSearch = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ jobId:z.string().uuid() }).parse(input))
  .handler(async ({ data,context }) => {
    // Read under caller RLS before entering privileged durable work.
    const job = await context.supabase.from('buyer_search_jobs').select('id').eq('id',data.jobId).maybeSingle();
    if (job.error || !job.data) throw new Error('החיפוש אינו זמין במרחב העבודה');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { runBuyerSearch } = await import('./buyerSearch.server');
    return runBuyerSearch(supabaseAdmin,job.data.id);
  });
export async function handleBuyerSearchRequest(request:Request) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const secret = request.headers.get('x-cron-secret') ?? '';
  const allowed = await supabaseAdmin.rpc('verify_internal_secret',{ _secret:secret });
  if (allowed.error || !allowed.data) return Response.json({ error:'Unauthorized' },{ status:401 });
  try {
    const input = z.object({ job_id:z.string().uuid() }).strict().parse(await request.json());
    const { runBuyerSearch } = await import('./buyerSearch.server');
    return Response.json(await runBuyerSearch(supabaseAdmin,input.job_id));
  } catch { return Response.json({ error:'החיפוש לא הושלם' },{ status:500 }); }
}