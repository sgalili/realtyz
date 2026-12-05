import { expect, it, vi } from 'vitest';
import { resolveBrokerTemplateApproval } from '../../supabase/functions/_shared/brokerTemplateApproval';

const base = () => ({ name: 'unchanged-hash', language: 'he', body: 'exact body', refresh: false, knownApproved: false,
  cached: { status: 'APPROVED', body_text: 'exact body' }, readLive: vi.fn(), save: vi.fn() });
it('keeps an unchanged confirmed approved template ready without contacting Meta again', async () => {
  const input = base();
  expect((await resolveBrokerTemplateApproval(input))?.status).toBe('APPROVED');
  expect(input.readLive).not.toHaveBeenCalled();
  expect(input.save).not.toHaveBeenCalled();
});
it('does not reuse approval for changed wording', async () => {
  const input = base(); input.body = 'changed body'; input.readLive.mockResolvedValue(undefined);
  expect(await resolveBrokerTemplateApproval(input)).toBeUndefined();
  expect(input.readLive).toHaveBeenCalledOnce();
});
it('keeps genuine pending feminine copy blocked, never promoting it to approved', async () => {
  const input = base(); input.cached.status = 'PENDING';
  input.readLive.mockResolvedValue({ name: input.name, language: 'he', status: 'PENDING', components: [{ type: 'BODY', text: input.body }] });
  expect((await resolveBrokerTemplateApproval(input))?.status).toBe('PENDING');
  expect(input.readLive).toHaveBeenCalledOnce();
});
it('a stalled explicit refresh cannot discard a previous exact approval', async () => {
  const input = base(); input.refresh = true; input.readLive.mockRejectedValue(new Error('timeout'));
  expect((await resolveBrokerTemplateApproval(input))?.status).toBe('APPROVED');
  expect(input.save).not.toHaveBeenCalled();
});
it('persists real Meta revocation and blocks sending instead of using the static known list', async () => {
  const input = base(); input.refresh = true;
  const revoked = { name: input.name, language: 'he', status: 'PAUSED', components: [{ type: 'BODY', text: input.body }] };
  input.readLive.mockResolvedValue(revoked);
  expect((await resolveBrokerTemplateApproval(input))?.status).toBe('PAUSED');
  expect(input.save).toHaveBeenCalledWith(revoked);
  input.refresh = false; input.knownApproved = true; input.cached.status = 'PAUSED';
  expect((await resolveBrokerTemplateApproval(input))?.status).toBe('PAUSED');
  expect(input.readLive).toHaveBeenCalledTimes(2);
});
it('rejects mismatched live body without caching an approval', async () => {
  const input = base(); input.refresh = true;
  input.readLive.mockResolvedValue({ name: input.name, language: 'he', status: 'APPROVED', components: [{ type: 'BODY', text: 'wrong body' }] });
  await expect(resolveBrokerTemplateApproval(input)).rejects.toThrow();
  expect(input.save).not.toHaveBeenCalled();
});