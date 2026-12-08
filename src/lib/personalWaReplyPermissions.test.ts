import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requirePersonalReplyAccount, readPersonalReplyPermissions } from './personalWaReplyPermissions.server';

function clientFor(data: unknown, error: unknown = null) {
  const chain = { select: () => chain, eq: () => chain, single: async () => ({ data, error }), maybeSingle: async () => ({ data, error }) };
  return { from: () => chain } as unknown as SupabaseClient<Database>;
}

describe('personal reply account boundaries', () => {
  it('rejects permissions for another workspace even with a connected account', async () => {
    await expect(requirePersonalReplyAccount(clientFor({ green_api_instance_id: '123', qr_status: 'connected' }), 'owner', 'other', '123')).rejects.toThrow('רק בעל חשבון');
  });
  it('rejects settings after the connected instance changes', async () => {
    await expect(requirePersonalReplyAccount(clientFor({ green_api_instance_id: '456', qr_status: 'connected' }), 'owner', 'owner', '123')).rejects.toThrow('השתנה');
  });
  it('rejects a disconnected instance', async () => {
    await expect(requirePersonalReplyAccount(clientFor({ green_api_instance_id: '123', qr_status: 'disconnected' }), 'owner', 'owner', '123')).rejects.toThrow('אינו מחובר');
  });
  it('accepts only the owners exact connected instance', async () => {
    await expect(requirePersonalReplyAccount(clientFor({ green_api_instance_id: '123', qr_status: 'connected' }), 'owner', 'owner', '123')).resolves.toBeUndefined();
  });
  it('reads the saved days, hours, identity and response mode', async () => {
    await expect(readPersonalReplyPermissions(clientFor({ days: [1, 3], start_time: '10:00:00', end_time: '18:30:00', identity: 'self', mode: 'copilot' }), 'owner', '123')).resolves.toEqual({ days: [1, 3], start: '10:00', end: '18:30', identity: 'self', mode: 'copilot' });
  });
  it('does not silently use defaults when permission lookup fails', async () => {
    await expect(readPersonalReplyPermissions(clientFor(null, { message: 'unavailable' }), 'owner', '123')).rejects.toThrow('טעינת הרשאות');
  });
});