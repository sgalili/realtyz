import { describe,it,expect } from 'vitest';
import { shouldSendMonitorReply,facebookSourceUrl,hasVerifiedRecipient } from './fbMonitorPolicy';
describe('Facebook search reply permissions',()=>{
  it('manual mode requires explicit send approval',()=>{expect(shouldSendMonitorReply('manual',false)).toBe(false);expect(shouldSendMonitorReply('manual',true)).toBe(true);});
  it('copilot never sends without approval',()=>{expect(shouldSendMonitorReply('copilot',false)).toBe(false);expect(shouldSendMonitorReply('copilot',true)).toBe(true);});
  it('only enabled autopilot can send without another click',()=>{expect(shouldSendMonitorReply('autopilot',false)).toBe(true);});
  it('never uses an author name or slug as a Messenger recipient',()=>{expect(hasVerifiedRecipient('udi')).toBe(false);expect(hasVerifiedRecipient(null)).toBe(false);expect(hasVerifiedRecipient('12345')).toBe(true);});
  it('only accepts real HTTPS Facebook source links',()=>{expect(facebookSourceUrl('https://facebook.com.evil.test/a')).toBe(null);expect(facebookSourceUrl('https://www.facebook.com/groups/123')).toBe('https://www.facebook.com/groups/123');});
});