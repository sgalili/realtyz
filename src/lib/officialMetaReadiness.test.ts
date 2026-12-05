import { expect, it, vi } from 'vitest';
import { checkOfficialMetaReadiness } from '../../supabase/functions/_shared/officialMetaReadiness';
it('checks Meta without requiring any personal Green API session', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
  expect(await checkOfficialMetaReadiness({ phone_number_id: '123', access_token: 'test-token' }, request)).toEqual({ ready: true, reason: null });
  expect(String(request.mock.calls[0]?.[0])).toContain('graph.facebook.com/v26.0/123');
});
it('never treats a missing Meta configuration as ready', async () => {
  const request = vi.fn<typeof fetch>();
  expect((await checkOfficialMetaReadiness(null, request)).ready).toBe(false);
  expect(request).not.toHaveBeenCalled();
});
it('fails cleanly on a revoked Meta token or timeout', async () => {
  expect((await checkOfficialMetaReadiness({ phone_number_id: '123', access_token: 'test-token' }, vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 401 })))).ready).toBe(false);
  expect((await checkOfficialMetaReadiness({ phone_number_id: '123', access_token: 'test-token' }, vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout')))).reason).toBe('official_meta_unavailable');
});