import { describe, expect, it } from 'vitest';
import { waCampaignStep, waCampaignRequiredReady, waCampaignSwipe, waCampaignCanOpenStep } from './waCampaignNavigation';
describe('campaign slide navigation', () => {
  it('allows navigation through four steps without leaving their bounds', () => {
    expect(waCampaignStep(0, 1)).toBe(1); expect(waCampaignStep(2, 1)).toBe(3);
    expect(waCampaignStep(3, 1)).toBe(3); expect(waCampaignStep(0, -1)).toBe(0);
  });
  it('blocks sending until all required steps are complete', () => {
    expect(waCampaignRequiredReady('', 1, false, 'שלום', false)).toBe(false);
    expect(waCampaignRequiredReady('group', 0, false, 'שלום', false)).toBe(false);
    expect(waCampaignRequiredReady('group', 1, false, ' ', false)).toBe(false);
    expect(waCampaignRequiredReady('group', 1, false, 'שלום', false)).toBe(true);
    expect(waCampaignRequiredReady('status', 0, true, '', true)).toBe(true);
  });
  it('recognizes both horizontal swipe directions but ignores vertical scroll', () => {
    expect(waCampaignSwipe(100, 100, 180, 110)).toBe(1);
    expect(waCampaignSwipe(180, 100, 100, 110)).toBe(-1);
    expect(waCampaignSwipe(100, 100, 180, 250)).toBe(0);
  });
});

it('allows editing every previous step but blocks forward jumps until their minimum is complete', () => {
  expect([0, 1, 2, 3].map(target => waCampaignCanOpenStep(3, target, [false, false, false, false]))).toEqual([true, true, true, true]);
  expect(waCampaignCanOpenStep(0, 1, [false, false, false, false])).toBe(false);
  expect(waCampaignCanOpenStep(0, 1, [true, false, false, false])).toBe(true);
  expect(waCampaignCanOpenStep(1, 3, [true, true, false, false])).toBe(false);
  expect(waCampaignCanOpenStep(1, 3, [true, true, true, false])).toBe(true);
});
