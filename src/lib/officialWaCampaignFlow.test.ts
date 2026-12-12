import { expect, it } from 'vitest';
import { officialWaCampaignSession, officialWaSessionKey, officialWaSendReady } from './officialWaCampaignFlow';

it('keeps official drafts isolated by account and workspace', () => {
  expect(officialWaSessionKey('a', 'office')).not.toBe(officialWaSessionKey('b', 'office'));
  expect(officialWaSessionKey('a', 'office')).not.toBe(officialWaSessionKey('a', 'other'));
});

it('requires official connection and defined content and recipients before sending', () => {
  expect(officialWaSendReady(true, 1, 'שלום', true, false, true)).toBe(true);
  expect(officialWaSendReady(false, 1, 'שלום', true, false, true)).toBe(false);
  expect(officialWaSendReady(true, 0, 'שלום', true, false, true)).toBe(false);
  expect(officialWaSendReady(true, 1, ' ', true, false, true)).toBe(false);
  expect(officialWaSendReady(true, 1, 'שלום', false, false, true)).toBe(false);
  expect(officialWaSendReady(true, 1, 'שלום', false, true, true)).toBe(true);
  expect(officialWaSendReady(true, 1, 'שלום', true, false, false)).toBe(false);
});

it('restores only valid draft data and never stores sending approval', () => {
  const draft = { recipientMode: 'paste', pasteText: '0501234567', pastedNumbers: ['972501234567'], waTemplate: { name: 'approved', language: 'he', body_params: ['שם'] }, messageBody: '', waTemplateBody: 'שלום', waActiveConversation: false, waAudienceTargets: [], recipientSource: 'paste', totalRecipients: 1 };
  expect(officialWaCampaignSession.parse({ ...draft, approved: true })).toEqual(draft);
  expect(officialWaCampaignSession.safeParse({ ...draft, waTemplate: { name: 'bad' } }).success).toBe(false);
});