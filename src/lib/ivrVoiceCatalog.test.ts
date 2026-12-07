import { expect, it } from 'vitest';
import { IVR_DEFAULT_VOICES } from '../../supabase/functions/_shared/ivrVoices';
it('replaces Dahlia with Laura in the curated voices', () => {
  expect(IVR_DEFAULT_VOICES.some(v => String(v.voice_id) === 'JaagUurP1dmW3WscoJ79')).toBe(false);
  expect(IVR_DEFAULT_VOICES.find(v => v.id === 'laura')?.voice_id).toBe('FGY2WhTYpPnrIDTdsKH5');
  expect(IVR_DEFAULT_VOICES.filter(v => v.id !== 'rita' && v.gender === 'female')).toHaveLength(3);
});
