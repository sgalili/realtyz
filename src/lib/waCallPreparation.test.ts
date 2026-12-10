import { expect, it } from 'vitest';
import { canShowCampaignCallTechnicalDetails, waCallPreparationReady } from './waCallPreparation';

it('keeps recipients hidden until Rita has a topic and an approved consent message', () => {
  expect(waCallPreparationReady('', true)).toBe(false);
  expect(waCallPreparationReady('  ', true)).toBe(false);
  expect(waCallPreparationReady('תיאום ביקור בדירה', false)).toBe(false);
  expect(waCallPreparationReady('תיאום ביקור בדירה', true)).toBe(true);
});
it('allows a personal Rita invitation with only its topic and content', () => {
  expect(waCallPreparationReady('תיאום ביקור בדירה', false, 'personal')).toBe(true);
  expect(waCallPreparationReady(' ', false, 'personal')).toBe(false);
});
it('hides technical call settings from a regular broker', () => {
  expect(canShowCampaignCallTechnicalDetails(true, false, true, false)).toBe(false);
});
it('allows a verified Super Admin regardless of the viewed workspace', () => {
  expect(canShowCampaignCallTechnicalDetails(true, false, true, true)).toBe(true);
});
it('never exposes technical tools before verified sign-in and role resolution', () => {
  expect(canShowCampaignCallTechnicalDetails(false, false, true, true)).toBe(false);
  expect(canShowCampaignCallTechnicalDetails(true, true, true, true)).toBe(false);
  expect(canShowCampaignCallTechnicalDetails(true, false, false, true)).toBe(false);
});