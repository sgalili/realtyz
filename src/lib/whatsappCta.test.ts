import { describe, expect, it } from 'vitest';
import { whatsappCtaFallbackText, whatsappCtaPayload } from '../../supabase/functions/_shared/whatsappCta';

describe('WhatsApp login call to action', () => {
  const cta = { url: 'https://toraff.co.il/i/11111111-1111-4111-8111-111111111111', label: 'כניסה לחשבון בחינם' };

  it('uses a native Meta CTA URL button without a raw URL in the body', () => {
    const payload = whatsappCtaPayload('972546811841', 'החשבון שלך מוכן.', cta);
    expect(payload).toEqual({
      messaging_product: 'whatsapp', to: '972546811841', type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text: 'החשבון שלך מוכן.' },
        action: { name: 'cta_url', parameters: { display_text: 'כניסה לחשבון בחינם', url: cta.url } },
      },
    });
    expect(JSON.stringify(payload)).not.toContain('?broker=');
  });

  it('keeps a clean short link and action line for plain-text providers', () => {
    const text = whatsappCtaFallbackText('החשבון שלך מוכן.', cta);
    expect(text).toBe(`החשבון שלך מוכן.\n\nכניסה לחשבון בחינם:\n${cta.url}`);
    expect(text).not.toContain('?broker=');
    expect(text).not.toContain('&invitation=');
  });

  it('leaves ordinary text messages unchanged', () => {
    expect(whatsappCtaPayload('972546811841', 'שלום')).toEqual({ messaging_product: 'whatsapp', to: '972546811841', type: 'text', text: { body: 'שלום' } });
    expect(whatsappCtaFallbackText('שלום')).toBe('שלום');
  });
});
