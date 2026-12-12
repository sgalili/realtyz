import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
import { getCloudSessionState } from './cloudSession';
it('distinguishes a temporary read failure from a manual disconnection', async () => {
  mocks.invoke.mockResolvedValueOnce({ error: new Error('temporary') });
  expect((await getCloudSessionState()).readFailed).toBe(true);
  mocks.invoke.mockResolvedValueOnce({ data: { session: { status: 'disconnected' } } });
  const disconnected = await getCloudSessionState();
  expect(disconnected.active).toBe(false); expect(disconnected.readFailed).not.toBe(true);
});
it('keeps a saved unexpired active connection available', async () => {
  mocks.invoke.mockResolvedValue({ data: { session: { status: 'active', expires_at: '2099-01-01T00:00:00Z' }, worker_ready: true } });
  expect((await getCloudSessionState()).active).toBe(true);
});
