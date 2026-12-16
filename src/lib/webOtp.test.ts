import { describe, it, expect } from 'vitest';
import { webOtpSmsLine, readWebOtp } from './webOtp';
describe('webOtp', () => {
  it('formats the WebOTP origin-bound line', () => expect(webOtpSmsLine('123456')).toBe('@toraff.co.il #123456'));
  it('returns null where the browser has no WebOTP', async () => expect(await readWebOtp(new AbortController().signal)).toBeNull());
});
