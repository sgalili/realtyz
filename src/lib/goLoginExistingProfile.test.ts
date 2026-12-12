import { expect, it, vi } from 'vitest';
import { ensureToraffProfile } from '../../supabase/functions/_shared/gologin';
it('does not classify a forbidden existing profile as missing or create its replacement', async () => {
  const request=vi.fn<typeof fetch>().mockResolvedValue(new Response('{}',{status:403}));
  vi.stubGlobal('fetch',request);
  try { await expect(ensureToraffProfile('fixture','abcdefabcdefabcdefabcdef','owner')).rejects.toThrow('profile_read_403'); expect(request).toHaveBeenCalledTimes(1); }
  finally { vi.unstubAllGlobals(); }
});
it('only a confirmed deleted profile can be classified as missing', async () => {
  const request=vi.fn<typeof fetch>().mockResolvedValue(new Response('{}',{status:404}));
  vi.stubGlobal('fetch',request);
  try { expect(await ensureToraffProfile('fixture','abcdefabcdefabcdefabcdef','owner')).toBe('missing'); }
  finally { vi.unstubAllGlobals(); }
});
