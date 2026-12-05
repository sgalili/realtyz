import { describe, expect, it, vi } from 'vitest';
vi.mock('../../supabase/functions/_shared/safeFetch.ts', () => ({ safeFetch: vi.fn(), readCapped: vi.fn() }));
const runtimePath = '../../supabase/functions/_shared/brokerAvatarRuntime';
const { avatarResponseUrl, importBrokerAvatar } = await import(runtimePath);
const safePath = '../../supabase/functions/_shared/safeFetch.ts';
const { safeFetch, readCapped } = await import(safePath);

const job = { broker_id: 'broker-a', whatsapp_phone: '972501234567', lease_token: 'lease-a' };
function database(phone = job.whatsapp_phone, avatar: string | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const from = vi.fn((table: string) => {
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: table === 'profiles' ? { avatar_url: avatar } : { whatsapp_phone: phone }, error: null }) };
    query.select.mockReturnValue(query); query.eq.mockReturnValue(query); return query;
  });
  return { from, rpc };
}
describe('saved broker WhatsApp photos', () => {
  it('does not replace an existing profile photo', async () => {
    const admin = database(job.whatsapp_phone, 'https://photos.example/existing.jpg'); const provider = vi.fn();
    expect(await importBrokerAvatar(admin, job, provider)).toBe('skipped');
    expect(provider).not.toHaveBeenCalled();
    expect(admin.rpc).toHaveBeenCalledWith('finish_broker_whatsapp_avatar', expect.objectContaining({ _outcome: 'skipped', _phone: '972501234567' }));
  });
  it('does not fetch another person after a phone change', async () => {
    const provider = vi.fn();
    expect(await importBrokerAvatar(database('972509999999'), job, provider)).toBe('skipped');
    expect(provider).not.toHaveBeenCalled();
  });
  it('treats a confirmed missing photo as a graceful empty result', async () => {
    const admin = database();
    expect(await importBrokerAvatar(admin, job, vi.fn().mockResolvedValue({ urlAvatar: '' }))).toBe('none');
    expect(admin.rpc).toHaveBeenCalledWith('finish_broker_whatsapp_avatar', expect.objectContaining({ _outcome: 'none' }));
  });
  it('keeps a temporarily unavailable photo retryable rather than marking it absent', async () => {
    const admin = database();
    expect(await importBrokerAvatar(admin, job, vi.fn().mockRejectedValue(new Error('provider timeout')))).toBe('failed');
    expect(admin.rpc).toHaveBeenCalledWith('finish_broker_whatsapp_avatar', expect.objectContaining({ _outcome: 'failed' }));
  });
  it('rejects invalid/provider-error payloads and non-HTTPS URLs', () => {
    expect(() => avatarResponseUrl({ error: 'unavailable' })).toThrow();
    expect(() => avatarResponseUrl({ urlAvatar: 'http://photos.example/a.jpg' })).toThrow();
    expect(avatarResponseUrl({ urlAvatar: 'https://photos.example/a.jpg' })).toBe('https://photos.example/a.jpg');
  });
  it('copies the provider image to permanent storage and finishes with the exact phone and lease', async () => {
    safeFetch.mockResolvedValue(new Response('image', { headers: { 'content-type': 'image/jpeg' } }));
    readCapped.mockResolvedValue(new Uint8Array([1, 2, 3]));
    const upload = vi.fn().mockResolvedValue({ error: null });
    const store = { upload, getPublicUrl: () => ({ data: { publicUrl: 'https://storage.example/wa-avatars/broker-a.jpg' } }) };
    const admin = { ...database(), storage: { from: () => store } };
    expect(await importBrokerAvatar(admin, job, vi.fn().mockResolvedValue({ urlAvatar: 'https://photos.example/temporary.jpg' }))).toBe('saved');
    expect(upload).toHaveBeenCalledWith('wa-avatars/broker-a-lease-a.jpg', expect.any(Uint8Array), { contentType: 'image/jpeg', upsert: false });
    expect(admin.rpc).toHaveBeenCalledWith('finish_broker_whatsapp_avatar', { _broker: 'broker-a', _token: 'lease-a', _phone: '972501234567', _outcome: 'saved', _url: 'https://storage.example/wa-avatars/broker-a.jpg' });
  });
});