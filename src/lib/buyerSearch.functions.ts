import { hasClientCity, officeServiceCity } from './officeServiceCity';
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { buyerMatchPage } from './buyerSearchPagination';
import { resolveBuyerLeadKind } from './buyerLeadKind';
import { rankBuyerProperties, type BuyerProperty } from './buyerMatching';
import type { Json } from '@/integrations/supabase/types';

const rankedMatches = (criteria:Json,matches:Json): Json[] => {
  const parsedCriteria = criteria && typeof criteria === 'object' && !Array.isArray(criteria) ? criteria as Record<string,unknown> : {};
  const parsedMatches = (Array.isArray(matches) ? matches : []) as unknown as BuyerProperty[];
  return JSON.parse(JSON.stringify(rankBuyerProperties(parsedCriteria,parsedMatches))) as Json[];
};

export const getBuyerSearches = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ workspaceId:z.string().uuid(),leadId:z.string().uuid().optional() }).parse(input))
  .handler(async ({ data,context }) => {
    const query = context.supabase.from('buyer_search_jobs').select('*').eq('workspace_owner_id',data.workspaceId).neq('status','cancelled').order('created_at',{ ascending:false }).limit(data.leadId ? 6 : 12);
    if (data.leadId) query.eq('lead_id',data.leadId);
    const result = await query;
    if (result.error) throw new Error('טעינת החיפוש נכשלה');
    const rows = result.data ?? [];
    if (!data.leadId) return rows;
    return rows.map((row,index) => {
      if (index !== 0) return row;
      const ranked = rankedMatches(row.criteria,row.matches);
      return { ...row,matches:buyerMatchPage(ranked,0).matches,matched_count:ranked.length };
    });
  });
export const getBuyerSearchMatches = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ jobId:z.string().uuid(),offset:z.number().int().min(0),limit:z.number().int().min(1).max(10) }).parse(input))
  .handler(async ({ data,context }) => {
    const result = await context.supabase.from('buyer_search_jobs').select('id,criteria,matches').eq('id',data.jobId).maybeSingle();
    if (result.error || !result.data) throw new Error('טעינת ההתאמות נכשלה');
    return buyerMatchPage(rankedMatches(result.data.criteria,result.data.matches),data.offset,data.limit);
  });
export const cancelBuyerSearch = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ jobId:z.string().uuid() }).parse(input))
  .handler(async ({ data,context }) => {
    // The caller must be able to read this exact job through workspace RLS.
    const job = await context.supabase.from('buyer_search_jobs').select('id,workspace_owner_id,status').eq('id',data.jobId).maybeSingle();
    if (job.error || !job.data) throw new Error('החיפוש אינו זמין במרחב העבודה');
    if (!['queued','searching'].includes(job.data.status)) return { cancelled:false };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { cancelBuyerSearchJob } = await import('./buyerSearch.server');
    return cancelBuyerSearchJob(supabaseAdmin,job.data.id,job.data.workspace_owner_id);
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
export const requestBuyerSearch = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown) => z.object({ leadId:z.string().uuid(),workspaceId:z.string().uuid(),kind:z.enum(['buyer','renter']).optional() }).parse(input))
  .handler(async ({ data,context }) => {
    // Caller RLS proves workspace access to this buyer before privileged queueing.
    const lead = await context.supabase.from('leads').select('id,workspace_owner_id,full_name,preferences,city,neighborhood,address,deal_type,is_demo,lead_category').eq('id',data.leadId).eq('workspace_owner_id',data.workspaceId).maybeSingle();
    if (lead.error || !lead.data) throw new Error('הלקוח אינו זמין במרחב העבודה');
    const row = lead.data as Record<string,unknown>;
    const prefs = row['preferences'] && typeof row['preferences'] === 'object' && !Array.isArray(row['preferences']) ? row['preferences'] as Record<string,unknown> : {};
    const kind = resolveBuyerLeadKind(prefs['lead_kind'],row['lead_category'],data.kind);
    if (row['is_demo'] === true || !kind) throw new Error('איתור נכסים זמין לקונים ולשוכרים בלבד');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Rapid repeat requests (double taps, save + button) reuse the fresh job
    // instead of cancelling it mid-search.
    const recent = await supabaseAdmin.from('buyer_search_jobs').select('id').eq('lead_id',data.leadId).eq('workspace_owner_id',data.workspaceId).in('status',['queued','searching']).gte('created_at',new Date(Date.now()-20000).toISOString()).limit(1).maybeSingle();
    if (recent.data) return { jobId:recent.data.id };
    await supabaseAdmin.from('buyer_search_jobs').update({ status:'cancelled',updated_at:new Date().toISOString() }).eq('lead_id',data.leadId).eq('workspace_owner_id',data.workspaceId).in('status',['queued','searching']);
    const extra = Object.fromEntries(['city','neighborhood','address','deal_type'].filter(k => row[k] != null && row[k] !== '').map(k => [k,row[k]]));
    // No city on the card: assume the broker's own service city instead of refusing to search.
    if (!hasClientCity(prefs, row['city'] as string | null)) {
      const [profile, office] = await Promise.all([
        supabaseAdmin.from('profiles').select('service_areas').eq('id',data.workspaceId).maybeSingle(),
        supabaseAdmin.from('white_label_settings').select('office_city').eq('user_id',data.workspaceId).maybeSingle(),
      ]);
      const inferred = officeServiceCity((profile.data as { service_areas?: unknown } | null)?.service_areas, (office.data as { office_city?: unknown } | null)?.office_city);
      if (inferred) Object.assign(extra, { city:inferred, city_inferred:true });
    }
    const inserted = await supabaseAdmin.from('buyer_search_jobs').insert({ workspace_owner_id:data.workspaceId,lead_id:data.leadId,buyer_name:String(row['full_name'] ?? ''),criteria:JSON.parse(JSON.stringify({ ...prefs,lead_kind:kind,...extra,deal_type:kind === 'renter' ? 'rent' : 'sale' })) }).select('id').single();
    if (inserted.error) throw new Error('לא ניתן להתחיל חיפוש');
    return { jobId:inserted.data.id };
  });
