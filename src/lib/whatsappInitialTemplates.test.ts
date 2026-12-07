import { describe, expect, it } from 'vitest';
import { WHATSAPP_INITIAL_TEMPLATES, approvedInitialTemplates, initialTemplateBody } from './whatsappInitialTemplates';
describe('initial WhatsApp template catalog', () => {
  it('offers seven distinct starters: two lead replies and five initial messages', () => {
    expect(WHATSAPP_INITIAL_TEMPLATES).toHaveLength(7);
    expect(new Set(WHATSAPP_INITIAL_TEMPLATES.map(row => row.key)).size).toBe(7);
    expect(WHATSAPP_INITIAL_TEMPLATES.slice(0, 2).map(row => row.key)).toEqual(['new_lead_immediate_response', 'lead_reply_followup']);
    expect(WHATSAPP_INITIAL_TEMPLATES.slice(2)).toHaveLength(5);
  });
  it('builds distinct sender and recipient gender variants without altering the catalog', () => {
    const original = WHATSAPP_INITIAL_TEMPLATES[0];
    if (!original) throw new Error('catalog missing');
    const before = original.body;
    const versions = new Set(['male', 'female'].flatMap(sender => ['male', 'female'].map(recipient => initialTemplateBody(original.key, sender === 'female' ? 'female' : 'male', recipient === 'female' ? 'female' : 'male'))));
    expect(versions.size).toBe(4);
    expect(original.body).toBe(before);
    expect(initialTemplateBody(original.key, null, null)).toBe(initialTemplateBody(original.key, 'male', 'male'));
  });
  it('does not invent a template for an unknown key', () => { expect(initialTemplateBody('missing', 'male', 'female')).toBe(''); });
});

describe('approved-only template list', () => {
  it('hides built-ins Meta has not approved and keeps catalog order', () => {
    const first = WHATSAPP_INITIAL_TEMPLATES[0]; const third = WHATSAPP_INITIAL_TEMPLATES[2];
    if (!first || !third) throw new Error('catalog missing');
    const rows = approvedInitialTemplates([{ name: `${third.key}_female` }, { name: first.key }, { name: 'unrelated' }]);
    expect(rows.map(row => row.item.key)).toEqual([first.key, third.key]);
    expect(approvedInitialTemplates([])).toEqual([]);
  });
});
