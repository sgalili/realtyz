import { expect, it } from 'vitest';
import { IVR_DEFAULT_VOICES } from '../../supabase/functions/_shared/ivrVoices';
it('replaces Dahlia with Laura in the curated voices', () => {
  expect(IVR_DEFAULT_VOICES.some(v => String(v.voice_id) === 'JaagUurP1dmW3WscoJ79')).toBe(false);
  expect(IVR_DEFAULT_VOICES.find(v => v.id === 'danit')?.voice_id).toBe('s0T0DT6EAPeX57MQpn3I');
  expect(IVR_DEFAULT_VOICES.filter(v => v.id !== 'rita' && v.gender === 'female')).toHaveLength(3);
});
