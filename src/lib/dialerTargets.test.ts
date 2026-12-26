import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ supabase: {} }));
import { dialerPhoneKey } from '@/lib/dialerTargets';

describe('uploaded or pasted dialer numbers', () => {
  it('reads every common form of an Israeli mobile as one stored number', () => {
    expect(dialerPhoneKey('050-1234567')).toBe('972501234567');
    expect(dialerPhoneKey('+972 50 123 4567')).toBe('972501234567');
    expect(dialerPhoneKey('972501234567')).toBe('972501234567');
    expect(dialerPhoneKey('501234567')).toBe('972501234567');
  });
  it('refuses landlines, foreign and broken numbers', () => {
    expect(dialerPhoneKey('03-1234567')).toBeNull();
    expect(dialerPhoneKey('+1 212 555 1234')).toBeNull();
    expect(dialerPhoneKey('05012345')).toBeNull();
    expect(dialerPhoneKey('')).toBeNull();
  });
});
