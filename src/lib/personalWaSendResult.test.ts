import { expect, it } from 'vitest';
import { personalWaResultState, personalWaResultTime, type PersonalWaSendResultJob } from './personalWaSendResult';
const job: PersonalWaSendResultJob = { id: 'job', batch: 'batch', target: 'קבוצה', status: 'pending', error: null, scheduled: '2026-12-12T01:40:00Z', body: 'היי לכולם', acceptedAt: null, providerId: null, deliveryStatus: null };
it('queue acceptance does not claim the message was sent', () => { expect(personalWaResultState(job)).toBe('בתור'); expect(personalWaResultTime(job)).toBe('2026-12-12T01:40:00Z'); });
it('uses the actual acceptance time only with a saved provider message ID', () => {
  const accepted = { ...job, status: 'completed', providerId: 'wa-id', acceptedAt: '2026-12-12T01:41:02Z' };
  expect(personalWaResultState(accepted)).toBe('התקבלה בוואטסאפ'); expect(personalWaResultTime(accepted)).toBe('2026-12-12T01:41:02Z');
});
it('distinguishes explicit throttling from terminal failure', () => { expect(personalWaResultState({ ...job, error: 'provider_rate_limit' })).toBe('ממתינה לאחר עומס'); expect(personalWaResultState({ ...job, status: 'failed', error: 'provider_rate_limit' })).toBe('נכשלה'); });
it('delivery confirmation is distinct from provider acceptance', () => { expect(personalWaResultState({ ...job, deliveryStatus: 'delivered' })).toBe('נמסרה'); });
it('a saved sent callback confirms sending without inventing recipient delivery', () => { expect(personalWaResultState({ ...job, providerId: 'wa-id', deliveryStatus: 'sent' })).toBe('נשלחה'); });