import { expect, it } from 'vitest';
import { campaignReplyPrompt } from './campaignReplyPolicy';

it('writes as the broker or as Rita, with the contact gender', () => {
  const self = campaignReplyPrompt({ identity: 'self', female: true, brokerName: 'שי גלילי' });
  expect(self).toContain('בגוף ראשון בשם בעל החשבון (שי גלילי)');
  expect(self).toContain('בלשון נקבה');
  const rita = campaignReplyPrompt({ identity: 'rita', female: false, brokerName: null });
  expect(rita).toContain('את ריטה');
  expect(rita).toContain('בלשון זכר');
  expect(rita).toContain('closed true');
});
