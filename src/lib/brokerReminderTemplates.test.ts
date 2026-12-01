import { describe, expect, it } from 'vitest';
import { brokerReminderDraft, prepareBrokerReminderSubmission, verifiedBrokerReminderTemplate, type BrokerReminderMetaTemplate } from './brokerReminderTemplates';

function approved(gender: 'male' | 'female'): BrokerReminderMetaTemplate {
  return { name: `toraff_broker_nonresponse_${gender}_v1`, status: 'APPROVED', language: 'he', components: [{ type: 'BODY', text: brokerReminderDraft(gender).body }] };
}

describe('recipient-specific reminder approval', () => {
  it('prepares distinct Hebrew submission requests without claiming external approval', () => {
    const male = prepareBrokerReminderSubmission('male');
    const female = prepareBrokerReminderSubmission('נקבה');
    expect(male.name).toBe('toraff_broker_nonresponse_male_v1');
    expect(female.name).toBe('toraff_broker_nonresponse_female_v1');
    expect(male.components).toHaveLength(1);
    expect(female.components[0]?.example.body_text[0]).toHaveLength(1);
    expect(verifiedBrokerReminderTemplate([male], male.name, 'male')).toBeUndefined();
    expect(verifiedBrokerReminderTemplate([female], female.name, 'female')).toBeUndefined();
  });
  it('selects the female draft for stored Hebrew female gender', () => {
    expect(brokerReminderDraft('נקבה')).toBe(brokerReminderDraft('female'));
    expect(brokerReminderDraft('נקבה')).not.toBe(brokerReminderDraft('male'));
  });
  it('selects male for male aliases and unknown gender', () => {
    for (const gender of ['זכר', 'male', null, undefined, 'unknown']) {
      expect(brokerReminderDraft(gender)).toBe(brokerReminderDraft('male'));
    }
  });
  it.each(['male', 'female'] as const)('accepts only an approved matching %s template', gender => {
    const template = approved(gender);
    expect(verifiedBrokerReminderTemplate([template], template.name ?? '', gender)).toBe(template);
    expect(verifiedBrokerReminderTemplate([template], template.name ?? '', gender === 'male' ? 'female' : 'male')).toBeUndefined();
  });
  it('blocks absent approval, non-Hebrew language and missing configuration', () => {
    const template = approved('male');
    for (const status of ['PENDING', 'REJECTED', 'DISABLED']) {
      expect(verifiedBrokerReminderTemplate([{ ...template, status }], template.name ?? '', 'male')).toBeUndefined();
    }
    expect(verifiedBrokerReminderTemplate([{ ...template, language: 'en' }], template.name ?? '', 'male')).toBeUndefined();
    expect(verifiedBrokerReminderTemplate([template], '', 'male')).toBeUndefined();
    expect(verifiedBrokerReminderTemplate([template], '<APPROVED_TEMPLATE_NAME>', 'male')).toBeUndefined();
  });
  it('blocks extra parameters/components and a body not matching the prepared contract', () => {
    const template = approved('male');
    expect(verifiedBrokerReminderTemplate([{ ...template, components: [{ type: 'BODY', text: 'Unexpected {{2}}' }] }], template.name ?? '', 'male')).toBeUndefined();
    expect(verifiedBrokerReminderTemplate([{ ...template, components: [...(template.components ?? []), { type: 'BUTTONS' }] }], template.name ?? '', 'male')).toBeUndefined();
  });
});