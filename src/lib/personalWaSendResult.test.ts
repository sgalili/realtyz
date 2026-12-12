import { expect, it } from 'vitest';
import { personalWaResultState, personalWaResultTime, personalWaResultError, type PersonalWaSendResultJob } from './personalWaSendResult';
const job: PersonalWaSendResultJob = { id: 'job', batch: 'batch', target: 'קבוצה', status: 'pending', error: null, scheduled: '2026-12-12T01:40:00Z', body: 'היי לכולם', acceptedAt: null, providerId: null, deliveryStatus: null };
it('queue acceptance does not claim the message was sent', () => { expect(personalWaResultState(job)).toBe('בתור'); expect(personalWaResultTime(job)).toBe('2026-12-12T01:40:00Z'); });
it('uses the actual acceptance time only with a saved provider message ID', () => {
  const accepted = { ...job, status: 'completed', providerId: 'wa-id', acceptedAt: '2026-12-12T01:41:02Z' };
  expect(personalWaResultState(accepted)).toBe('התקבלה בוואטסאפ'); expect(personalWaResultTime(accepted)).toBe('2026-12-12T01:41:02Z');
});
it('distinguishes explicit throttling from terminal failure', () => { expect(personalWaResultState({ ...job, error: 'provider_rate_limit' })).toBe('ממתינה לאחר עומס'); expect(personalWaResultState({ ...job, status: 'failed', error: 'provider_rate_limit' })).toBe('נכשלה'); });
it('delivery confirmation is distinct from provider acceptance', () => { expect(personalWaResultState({ ...job, deliveryStatus: 'delivered' })).toBe('נמסרה'); });
it('a saved sent callback confirms sending without inventing recipient delivery', () => { expect(personalWaResultState({ ...job, providerId: 'wa-id', deliveryStatus: 'sent' })).toBe('נשלחה'); });
it('reports an uncertain outcome as unverified rather than a definite delivery failure', () => {
  expect(personalWaResultState({...job,status:'failed',error:'uncertain_provider_response'})).toBe('השליחה לא אומתה');
  expect(personalWaResultState({...job,status:'failed',error:'uncertain_delivery_review'})).toBe('השליחה לא אומתה');
});

it('explains uncertain outcomes without exposing internal provider codes', () => {
  expect(personalWaResultError('uncertain_provider_response')).toBe('לא התקבל אישור ודאי לשליחה. לא תתבצע שליחה חוזרת אוטומטית כדי למנוע הודעה כפולה.');
});
