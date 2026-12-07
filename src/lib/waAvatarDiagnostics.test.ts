import { describe, expect, it } from 'vitest';
import { avatarConnectionDiagnostic, avatarProviderDiagnostic, normalizeWhatsAppDigits } from '@/lib/waAvatarDiagnostics';

describe('WhatsApp avatar diagnostics', () => {
  it('normalizes an Israeli mobile number to international digits', () => {
    expect(normalizeWhatsAppDigits('052-1234567')).toBe('972521234567');
    expect(normalizeWhatsAppDigits('+972 52 123 4567')).toBe('972521234567');
  });

  it('rejects an invalid local number instead of guessing a WhatsApp account', () => {
    expect(normalizeWhatsAppDigits('03-1234567')).toBeNull();
    expect(normalizeWhatsAppDigits('123')).toBeNull();
    expect(normalizeWhatsAppDigits('new-tabu-cf14875f-ea24-45fa-ade8-7d6cfee73d9c')).toBeNull();
  });

  it('distinguishes missing credentials from an unauthorized connection', () => {
    expect(avatarConnectionDiagnostic('credentials_missing').status).toBe('connection_missing');
    expect(avatarConnectionDiagnostic('unauthorized').status).toBe('connection_unauthorized');
  });

  it('reports privacy absence separately from network, permission and rate failures', () => {
    expect(avatarProviderDiagnostic(0, true).status).toBe('network_error');
    expect(avatarProviderDiagnostic(403).status).toBe('permission_denied');
    expect(avatarProviderDiagnostic(429).status).toBe('rate_limited');
    expect(avatarProviderDiagnostic(404).status).toBe('not_whatsapp');
  });
});
