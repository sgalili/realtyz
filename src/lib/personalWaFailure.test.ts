import { describe, expect, it } from 'vitest';
import { classifyPersonalWaFailure } from './personalWhatsAppLinkPolicy';
describe('classifyPersonalWaFailure', () => {
  it('names each cause', () => {
    expect(classifyPersonalWaFailure('expired').reason).toBe('expired');
    expect(classifyPersonalWaFailure('timeout').reason).toBe('network');
    expect(classifyPersonalWaFailure('המספר שחובר שונה מהמספר שהזנת').reason).toBe('replaced');
    expect(classifyPersonalWaFailure('הניסיון הסתיים או שנדרש מנוי מאושר').reason).toBe('permission');
    expect(classifyPersonalWaFailure('', 'notAuthorized').reason).toBe('unconfirmed');
  });
});
