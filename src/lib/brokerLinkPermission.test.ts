import { describe, expect, it } from 'vitest';
import { validBrokerLinkPermission } from './brokerLinkPermission.server';

const question={kind:'permission_question_sent',detail:{message_id:'permission',inbound_message_id:'invitation-yes',permission_version:2}};
const confirmation={kind:'login_link_requested',detail:{inbound_message_id:'separate-yes',question_message_id:'permission',text:'כן',explicit_confirmation:true}};
describe('separate broker link consent',()=>{
  it('authorizes link and recording only from a separately confirmed question',()=>expect(validBrokerLinkPermission(question,confirmation)).toBe(true));
  it('rejects reuse of the initial invitation yes',()=>expect(validBrokerLinkPermission(question,{...confirmation,detail:{...confirmation.detail,inbound_message_id:'invitation-yes'}})).toBe(false));
  it('rejects admin resume or legacy automatically manufactured consent',()=>expect(validBrokerLinkPermission(question,{kind:'login_link_requested',detail:{inbound_message_id:'resume:invitation',resumed:true}})).toBe(false));
  it('rejects ambiguous interest rather than explicit agreement',()=>expect(validBrokerLinkPermission(question,{...confirmation,detail:{...confirmation.detail,text:'מה הקישור עושה?'}})).toBe(false));
  it('rejects confirmation associated with an older permission question',()=>expect(validBrokerLinkPermission(question,{...confirmation,detail:{...confirmation.detail,question_message_id:'older-question'}})).toBe(false));
  it('a refusal stops link and recording',()=>expect(validBrokerLinkPermission(question,{...confirmation,kind:'login_link_declined'})).toBe(false));
});