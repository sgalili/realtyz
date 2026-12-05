import { expect, it } from 'vitest';
import { invitedBrokerFallbackText } from '../../supabase/functions/_shared/invitedBrokerFallback';
it('a delivery failure never bypasses permission by exposing an unrequested login link',()=>{
  for(const gender of ['female','male',null])expect(invitedBrokerFallbackText(gender)).not.toMatch(/https?:|\/auth|בעוד רגע/);
});