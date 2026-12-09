import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requirePersonalReplyAccount, readPersonalReplyPermissions, updatePersonalReplyIdentity } from './personalWaReplyPermissions.server';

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
  it('reads separate saved weekday hours without replacing them by common hours', async () => {
    const dailyHours = [{ day: 0, start: '10:00', end: '12:00' }, { day: 1, start: '15:00', end: '18:00' }];
    await expect(readPersonalReplyPermissions(clientFor({ days: [0, 1], daily_hours: dailyHours, start_time: '09:00:00', end_time: '20:00:00', identity: 'rita', mode: 'notify' }), 'owner', '123')).resolves.toEqual({ days: [0, 1], dailyHours, start: '09:00', end: '20:00', identity: 'rita', mode: 'notify' });
  });
  it('changes only reply identity without changing automatic mode, schedule or consent', async () => {
    const writes: Array<Record<string, unknown>> = [];
    const row = { days: [1], start_time: '10:00:00', end_time: '18:00:00', identity: 'rita', mode: 'autopilot' };
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row, error: null }), update: (value: Record<string, unknown>) => { writes.push(value); return chain; } };
    const client = { from: () => chain } as unknown as SupabaseClient<Database>;
    await updatePersonalReplyIdentity(client, 'owner', '123', 'self');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ identity: 'self' });
    expect(writes[0]).not.toHaveProperty('mode');
    expect(writes[0]).not.toHaveProperty('days');
    expect(writes[0]).not.toHaveProperty('confirmed');
  });
  it('creates identity-only permissions with automatic replies disabled when no settings exist', async () => {
    const writes: Array<Record<string, unknown>> = [];
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: null, error: null }), insert: (value: Record<string, unknown>) => { writes.push(value); return chain; } };
    const client = { from: () => chain } as unknown as SupabaseClient<Database>;
    await updatePersonalReplyIdentity(client, 'owner', '123', 'self');
    expect(writes[0]).toMatchObject({ identity: 'self', mode: 'notify' });
  });
  it('does not silently use defaults when permission lookup fails', async () => {
    await expect(readPersonalReplyPermissions(clientFor(null, { message: 'unavailable' }), 'owner', '123')).rejects.toThrow('טעינת הרשאות');
  });
});