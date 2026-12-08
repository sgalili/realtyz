import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireWaActivityRunning, runWaRules, sendWaReply } from './waGroupMonitor.server';
function client(paused: boolean, error: object | null = null) {
  const eq = vi.fn().mockResolvedValue({ data: [{ paused }], error });
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
  return { db: { from, rpc } as unknown as SupabaseClient<Database>, from, eq };
}
describe('persisted personal WhatsApp activity pause', () => {
  it('blocks a scan before reading the connection or incoming messages', async () => {
    const mock = client(true);
    await expect(runWaRules(mock.db, 'owner', 'workspace', ['rule'])).rejects.toThrow('הפעילות מושהית');
    expect(mock.from.mock.calls).toEqual([['personal_whatsapp_campaign_limits']]);
    expect(mock.eq).toHaveBeenCalledWith('workspace_owner_id', 'workspace');
  });
  it('blocks a reply before claiming or sending it', async () => {
    const mock = client(true);
    const finding = { workspace_owner_id: 'workspace' } as Database['public']['Tables']['wa_group_monitor_findings']['Row'];
    await expect(sendWaReply(mock.db, finding, 'reply', 'owner')).rejects.toThrow('הפעילות מושהית');
    expect(mock.from.mock.calls).toEqual([['personal_whatsapp_campaign_limits']]);
  });
  it('allows activity after the stored pause is cleared', async () => {
    await expect(requireWaActivityRunning(client(false).db, 'workspace')).resolves.toBeUndefined();
  });
  it('fails closed when the stored pause cannot be checked', async () => {
    await expect(requireWaActivityRunning(client(false, { message: 'unavailable' }).db, 'workspace')).rejects.toThrow('לא ניתן לבדוק');
  });
});
