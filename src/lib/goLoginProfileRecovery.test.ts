import { expect, it, vi } from 'vitest';
import { findSavedGoLoginProfile } from '../../supabase/functions/_shared/goLoginProfileRecovery';
const name = 'toraff-owner';
it('reuses only the exact saved owner profile without creating any profile', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ profiles: [{ id: '123456789012345678901234', name: 'another-owner' }, { id: 'abcdefabcdefabcdefabcdef', name }] })));
  expect(await findSavedGoLoginProfile('fixture', name, request)).toBe('abcdefabcdefabcdefabcdef');
  expect(request.mock.calls.every(call => !call[1]?.method)).toBe(true);
});
it('never treats a quota or permission failure as absence of a saved profile', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 403 }));
  await expect(findSavedGoLoginProfile('fixture', name, request)).rejects.toThrow('profile_list_403');
  expect(request).toHaveBeenCalledTimes(1);
});
it('does not pick arbitrarily among duplicate owner profiles', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ profiles: [{ id: '123456789012345678901234', name }, { id: 'abcdefabcdefabcdefabcdef', name }] })));
  await expect(findSavedGoLoginProfile('fixture', name, request)).rejects.toThrow('profile_recovery_ambiguous');
});
it('does not create a replacement if the profile list is incomplete', async () => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ profiles: Array.from({ length: 30 }, () => ({ name: 'other' })) })));
  await expect(findSavedGoLoginProfile('fixture', name, request)).rejects.toThrow('profile_list_incomplete');
  expect(request).toHaveBeenCalledTimes(20);
});

it('scans later pages before treating an existing owner profile as missing', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({ allProfilesCount:31,profiles:Array.from({length:30},()=>({name:'other'})) }))).mockResolvedValueOnce(new Response(JSON.stringify({allProfilesCount:31,profiles:[{name,id:'abcdefabcdefabcdefabcdef'}]})));
  expect(await findSavedGoLoginProfile('fixture',name,request)).toBe('abcdefabcdefabcdefabcdef');
  expect(request).toHaveBeenCalledTimes(2);
});
