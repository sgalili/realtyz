import { describe, expect, it } from 'vitest';
import { canCreatePersonalVoiceClone, PERSONAL_VOICE_CLONE_SECONDS } from './voiceClonePolicy';

describe('personal voice clone policy', () => {
  it('limits the recording clone to 30 seconds', () => {
    expect(PERSONAL_VOICE_CLONE_SECONDS).toBe(30);
  });
  it('requires deleting the existing clone before creating another', () => {
    expect(canCreatePersonalVoiceClone(null)).toBe(true);
    expect(canCreatePersonalVoiceClone({ id: 'existing-clone' })).toBe(false);
  });
});
