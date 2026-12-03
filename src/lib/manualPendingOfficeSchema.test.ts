import { expect, it } from 'vitest';
import { manualPendingOfficeSchema } from './manualPendingOfficeSchema';
import { brokerInvitationPhone } from '../../supabase/functions/_shared/brokerInvitationTemplate';
const draft = { requestId: '11111111-1111-4111-8111-111111111111', office: 'משרד בדיקה', name: 'אילנה בדיקה', city: 'חיפה', license: '', phone: '050-1234567', whatsapp: '052-9876543', email: 'Contact@example.com' };
it('defaults manual office gender to male', () => expect(manualPendingOfficeSchema.parse(draft).gender).toBe('male'));
it('retains an explicitly selected female gender', () => expect(manualPendingOfficeSchema.parse({ ...draft, gender: 'female' }).gender).toBe('female'));
it('saves phone and WhatsApp separately in canonical form', () => {
  const parsed = manualPendingOfficeSchema.parse(draft);
  expect(parsed.phone).toBe('972501234567');
  expect(parsed.whatsapp).toBe('972529876543');
  expect(parsed.email).toBe('contact@example.com');
});
it('does not copy the login phone into an empty WhatsApp field', () => expect(manualPendingOfficeSchema.parse({ ...draft, whatsapp: '' }).whatsapp).toBe(''));
it('allows an invitation using a saved mobile without rewriting the empty separate WhatsApp field', () => {
  const parsed = manualPendingOfficeSchema.parse({ ...draft, phone: '052-7312731', whatsapp: '' });
  expect(brokerInvitationPhone(parsed.whatsapp, parsed.phone)).toBe('972527312731');
  expect(parsed.whatsapp).toBe('');
});
it('accepts an office landline but rejects a landline as personal WhatsApp', () => {
  expect(manualPendingOfficeSchema.parse({ ...draft, phone: '03-1234567' }).phone).toBe('97231234567');
  expect(manualPendingOfficeSchema.safeParse({ ...draft, whatsapp: '03-1234567' }).success).toBe(false);
});
it('allows omitted license values and rejects malformed supplied licenses', () => {
  expect(manualPendingOfficeSchema.safeParse(draft).success).toBe(true);
  expect(manualPendingOfficeSchema.safeParse({ ...draft, license: 'abc' }).success).toBe(false);
});