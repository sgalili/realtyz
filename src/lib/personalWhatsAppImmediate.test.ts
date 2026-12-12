import { expect, it, vi } from 'vitest';
import { dispatchPersonalCampaigns } from './personalWhatsAppCampaign.server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

function client(rpc: ReturnType<typeof vi.fn>) {
  const filters: unknown[] = [];
  const query = { select: () => query, not: () => query, in: () => query, lte: (...args: unknown[]) => { filters.push(['clock-cutoff', ...args]); return query; },
    eq: (...args: unknown[]) => { filters.push(args); return query; },
    contains: (...args: unknown[]) => { filters.push(args); return query; },
    order: () => query, limit: async () => ({ data: [{ wa_instance_id: '123' }], error: null }) };
  return { admin: { from: () => query, rpc } as unknown as SupabaseClient<Database>, filters };
}

it('claims only the requested immediate campaign and never uses the general queue claim', async () => {
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  const { admin, filters } = client(rpc);
  expect(await dispatchPersonalCampaigns(admin, '123', { owner: 'owner', batch: 'approved-batch' })).toEqual({ processed: 0 });
  expect(filters).toContainEqual(['payload', { wa_batch: 'approved-batch' }]);
  expect(filters).toContainEqual(['workspace_owner_id', 'owner']);
  expect(filters.some(row => Array.isArray(row) && row[0] === 'clock-cutoff')).toBe(false);
  expect(rpc).toHaveBeenCalledExactlyOnceWith('claim_personal_wa_batch_job', { _owner: 'owner', _instance: '123', _batch: 'approved-batch' });
});

it('reports a rejected immediate claim instead of reporting a successful send', async () => {
  const rpc = vi.fn(async () => ({ data: null, error: { message: 'personal_campaign_paused' } }));
  const { admin } = client(rpc);
  await expect(dispatchPersonalCampaigns(admin, '123', { owner: 'owner', batch: 'approved-batch' })).rejects.toThrow('השליחה לא התחילה');
});

it('retains the general claim for scheduled campaigns', async () => {
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  const { admin } = client(rpc);
  await dispatchPersonalCampaigns(admin);
  expect(rpc).toHaveBeenCalledExactlyOnceWith('claim_personal_wa_job', { _instance: '123' });
});