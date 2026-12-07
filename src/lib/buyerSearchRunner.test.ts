import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { cancelBuyerSearchJob, runBuyerSearch } from './buyerSearch.server';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('live buyer search', () => {
  it('supplies the saved workspace owner and persists matching results before completion', async () => {
    vi.stubEnv('SUPABASE_URL','https://backend.test'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test-private-key');
    const patches: Record<string, unknown>[] = [];
    const job = { id:'job',lead_id:'lead',workspace_owner_id:'owner',criteria:{city:'הרצליה',budget_range:'3,000,000-4,000,000'} };
    const db = {
      rpc: async (name:string) => ({error:null,data:name === 'claim_buyer_search' ? [job] : [{platform_mode:'brokers_only'}]}),
      from: (table:string) => {
        let updating = false;
        const chain: Record<string, any> = {};
        for (const method of ['select','eq','neq','order','range','gte']) chain[method] = () => chain;
        chain['update'] = (patch:Record<string,unknown>) => { updating=true; patches.push(patch); return chain; };
        chain['maybeSingle'] = async () => ({error:null,data:{id:'lead',is_demo:false,preferences:{lead_kind:'buyer'}}});
        chain['abortSignal'] = async () => ({error:null,data:[]});
        chain['then'] = (resolve:(value:unknown) => unknown) => resolve({error:null,data:updating ? [{id:'job'}] : []});
        return chain;
      },
    } as unknown as SupabaseClient<Database>;
    const fetcher = vi.fn(async (_url:unknown, init:RequestInit | undefined) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({owner_id:'owner',buyer_search_job_id:'job',min_price:3000000,max_price:4000000});
      return Response.json({results:[{external_id:'yad2-one',city:'הרצליה',price:3500000,source_url:'https://www.yad2.co.il/realestate/item/one'}]});
    });
    vi.stubGlobal('fetch',fetcher);
    expect(await runBuyerSearch(db,'job')).toMatchObject({claimed:true,matched:1,scanned:1});
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(patches.some(patch => patch['matched_count'] === 1)).toBe(true);
    expect(patches.at(-1)?.['status']).toBe('complete');
  });

  it('cancels only the authorized active job and clears its lease', async () => {
    const patches: Record<string, unknown>[] = [];
    const filters: [string, unknown][] = [];
    let statusFilter: string[] = [];
    const query = {
      update(patch: Record<string, unknown>) { patches.push(patch); return this; },
      eq(key: string, value: unknown) { filters.push([key, value]); return this; },
      in(key: string, values: string[]) { expect(key).toBe('status'); statusFilter = values; return this; },
      select: async () => ({ error: null, data: [{ id: 'job' }] }),
    };
    const db = { from: (table: string) => { expect(table).toBe('buyer_search_jobs'); return query; } } as unknown as SupabaseClient<Database>;

    await expect(cancelBuyerSearchJob(db, 'job', 'owner')).resolves.toEqual({ cancelled: true });
    expect(patches[0]).toMatchObject({ status: 'cancelled', step: 'החיפוש בוטל', lease_until: null, error: null });
    expect(filters).toEqual(expect.arrayContaining([['id', 'job'], ['workspace_owner_id', 'owner']]));
    expect(statusFilter).toEqual(['queued', 'searching']);
  });

  it('stops after cancellation without overwriting the job with failure or results', async () => {
    const patches: Record<string, unknown>[] = [];
    let saves = 0;
    const job = { id: 'job', lead_id: 'lead', workspace_owner_id: 'owner', criteria: { city: 'הרצליה', budget_max: 4000000 } };
    const db = {
      rpc: async (name: string) => ({ error: null, data: name === 'claim_buyer_search' ? [job] : [{ platform_mode: 'brokers_only' }] }),
      from: () => {
        let updating = false;
        const chain: Record<string, any> = {};
        for (const method of ['select', 'eq', 'neq', 'order', 'range', 'gte']) chain[method] = () => chain;
        chain['update'] = (patch: Record<string, unknown>) => { updating = true; saves++; patches.push(patch); return chain; };
        chain['maybeSingle'] = async () => ({ error: null, data: { id: 'lead', is_demo: false, preferences: { lead_kind: 'buyer' } } });
        chain['abortSignal'] = async () => ({ error: null, data: [] });
        chain['then'] = (resolve: (value: unknown) => unknown) => resolve({ error: null, data: updating ? (saves === 1 ? [{ id: 'job' }] : []) : [] });
        return chain;
      },
    } as unknown as SupabaseClient<Database>;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    await expect(runBuyerSearch(db, 'job')).resolves.toMatchObject({ claimed: true, cancelled: true });
    expect(patches.some(patch => patch['status'] === 'failed' || patch['status'] === 'complete')).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});