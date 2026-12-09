import { expect, it } from 'vitest';
import { personalWaOutcomes } from './personalWaOutcome';
const jobs = [
  { id: '1', batch: 'b', target: 'קבוצה א', status: 'pending', error: null },
  { id: '2', batch: 'b', target: 'קבוצה ב', status: 'completed', error: null },
  { id: '3', batch: 'b', target: 'קבוצה ג', status: 'failed', error: 'הקבוצה כבר לא נמצאת' },
  { id: '4', batch: 'other', target: 'x', status: 'completed', error: null },
];
it('reports success only for confirmed sends and gives the failure reason', () => {
  expect(personalWaOutcomes(jobs, ['b'], new Set())).toEqual([
    { id: '2', outcome: 'sent', target: 'קבוצה ב', reason: '' },
    { id: '3', outcome: 'failed', target: 'קבוצה ג', reason: 'הקבוצה כבר לא נמצאת' },
  ]);
  expect(personalWaOutcomes(jobs, ['b'], new Set(['2', '3']))).toEqual([]);
});
import { PERSONAL_WA_LIMITS } from './personalWhatsAppCampaignPolicy';
it('allows bursts of at least 25 messages per launch', () => { expect(PERSONAL_WA_LIMITS.batch).toBeGreaterThanOrEqual(25); });
