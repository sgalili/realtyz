import { describe, expect, it } from 'vitest';
import { renderSignatureTemplate, SIGNATURE_TEMPLATE_DEFINITIONS, SIGNATURE_TEMPLATE_NAMES } from '../../supabase/functions/_shared/signatureTemplates';
import { signatureLeadActivityUpdate } from '../../supabase/functions/_shared/signatureLeadStage';

describe('digital signature Meta templates', () => {
  it('prepares every notification as a Hebrew Rita utility template', () => {
    expect(SIGNATURE_TEMPLATE_DEFINITIONS.map(item => item.name)).toEqual(Object.values(SIGNATURE_TEMPLATE_NAMES));
    for (const definition of SIGNATURE_TEMPLATE_DEFINITIONS) {
      expect(definition.language).toBe('he');
      expect(definition.category).toBe('UTILITY');
      expect(definition.components[0]?.text.startsWith('היי, זאת ריטה')).toBe(true);
    }
  });

  it('renders the request preview with the secure signing link', () => {
    const preview = renderSignatureTemplate(SIGNATURE_TEMPLATE_NAMES.request, { '1': 'משרד הצפון', '2': 'דנה', '3': 'הסכם סיור', '4': 'https://toraff.co.il/sign/token' });
    expect(preview).toContain('היי, זאת ריטה מטעם משרד הצפון');
    expect(preview).toContain('https://toraff.co.il/sign/token');
    expect(preview).not.toContain('{{');
  });
});

describe('signature and sales stage separation', () => {
  it('records signature activity without overwriting the sales stage', () => {
    const patch = signatureLeadActivityUpdate('2026-12-03T01:00:00.000Z', '123456789');
    expect(patch).toEqual({ last_interaction_at: '2026-12-03T01:00:00.000Z', identity_number: '123456789' });
    expect(patch).not.toHaveProperty('lead_stage');
  });
});
