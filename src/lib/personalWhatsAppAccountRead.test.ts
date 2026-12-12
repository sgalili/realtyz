import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { expect, it } from 'vitest';
import { authorizePersonalWa } from './personalWhatsAppCampaign.server';

function client(active: string, allowed = true) {
  return { rpc: async (name: string) => ({ data: name === 'current_workspace_owner' ? active : allowed, error: null }) } as unknown as SupabaseClient<Database>;
}

it('reads only the signed-in personal account even while another office is active', async () => {
  await expect(authorizePersonalWa(client('office'), 'owner', 'owner', true)).resolves.toBeUndefined();
  await expect(authorizePersonalWa(client('office'), 'owner', 'office', true)).rejects.toThrow();
  await expect(authorizePersonalWa(client('office', false), 'owner', 'owner', true)).resolves.toBeUndefined();
});

it('preserves active workspace authorization for sending and account changes', async () => {
  await expect(authorizePersonalWa(client('office'), 'owner', 'owner')).rejects.toThrow();
  await expect(authorizePersonalWa(client('owner', false), 'owner', 'owner')).rejects.toThrow();
  await expect(authorizePersonalWa(client('owner'), 'owner', 'owner')).resolves.toBeUndefined();
});