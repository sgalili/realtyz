import { expect, it } from 'vitest';
import { confirmedPersonalWaChoice, personalWaEstimatedCredits, personalWaSummaryVisible, personalWaMissing, personalWaContentWarningVisible, personalWaSummarySentence } from './personalWaApproval';

it('does not warn before an incomplete content step is skipped or left', () => {
  expect(personalWaContentWarningVisible(false, false)).toBe(false);
  expect(personalWaContentWarningVisible(true, false)).toBe(true);
  expect(personalWaContentWarningVisible(true, true)).toBe(false);
});

it('shows the sending summary only at the fourth stage', () => {
  expect([0, 1, 2, 3].map(personalWaSummaryVisible)).toEqual([false, false, false, true]);
});

it('changes immediate or queued delivery only after confirmation', () => {
  expect(confirmedPersonalWaChoice(false, true, false)).toBe(false);
  expect(confirmedPersonalWaChoice(false, true, true)).toBe(true);
  expect(confirmedPersonalWaChoice(true, false, true)).toBe(false);
});

it('keeps personal WhatsApp sending at zero credits per message', () => {
  expect(personalWaEstimatedCredits(12)).toBe(0);
});

it('does not block preparation with a historical queue pause before a send attempt', () => {
  expect(personalWaMissing({ connected: true, source: true, story: false, recipientsReady: true, ownSources: true, content: true, uploading: false, callReady: null, paused: true })).toBeNull();
});

it('names only the first missing detail and its slide', () => {
  const ready = { connected: true, source: true, story: false, recipientsReady: true, ownSources: true, content: true, uploading: false, callReady: null, paused: false };
  expect(personalWaMissing(ready)).toBeNull();
  expect(personalWaMissing({ ...ready, recipientsReady: false, content: false })).toEqual({ text: 'יש לבחור לפחות נמען אחד', step: 1 });
  expect(personalWaMissing({ ...ready, content: false })?.step).toBe(2);
  expect(personalWaMissing({ ...ready, story: true, recipientsReady: false })?.step).toBe(1);
  expect(personalWaMissing({ ...ready, source: false })?.step).toBe(0);
});

it('requires selected story viewers before content, while all contacts is ready', () => {
  const state = { connected: true, source: true, story: true, recipientsReady: false, ownSources: true, content: false, uploading: false, callReady: null, paused: false };
  expect(personalWaMissing(state)?.step).toBe(1);
  expect(personalWaMissing({ ...state, recipientsReady: true })?.step).toBe(2);
});

it('summarises the send in one short sentence without budget or pace', () => {
  expect(personalWaSummarySentence({ sendNow: false, audience: 'contacts', count: 3, message: 'לחי\nשורה שנייה', media: null })).toBe('הוספה לתור של "לחי" אל 3 אנשי קשר.');
  expect(personalWaSummarySentence({ sendNow: true, audience: 'groups', count: 1, message: '', media: 'file', repeat: { every: 2, unit: 'hours', times: 3 } })).toBe('שליחה מיידית של קובץ אל קבוצה אחת, 3 פעמים כל 2 שעות.');
});
