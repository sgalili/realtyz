import { describe, expect, it } from 'vitest';
import { BROKER_CALL_DELAY_MS, BROKER_DEMO_MAX_SECONDS, canOverrideDemoCall, outreachReply, brokerVoiceIntro, brokerPostInviteContext, brokerPostInviteText, brokerFollowupText, stripHebrewNiqqud, invitedBrokerDemoCall, shortBrokerDemoCall, brokerLoginLinkPendingAck, brokerDemoCallQuestion, brokerDeclineFarewell, brokerRemovalConfirmation } from './brokerOutreachPolicy';
import { isRemovalRequestText } from '../../supabase/functions/_shared/waOptOut';
import { brokerVoiceChoice } from './brokerVoiceChoice';
import { brokerReplyContext, shouldRecoverBrokerInvitationHandoff } from '../../supabase/functions/_shared/brokerOutreachReply';
import { canRestoreAcceptedBrokerInvitation, canAttachAcceptedInvitationToJourney } from '../../supabase/functions/_shared/brokerInvitationJourney';
describe('broker outreach rules', () => {
  it('defaults an unset broker gender strictly to masculine without inferring from the name',()=>{
    expect(brokerPostInviteContext(null,null,2).gender).toBe('male');
    expect(brokerPostInviteContext('unknown',null,2).gender).toBe('male');
  });
  it('resolves explicit Hebrew feminine and masculine gender for every invite template',()=>{
    expect(brokerPostInviteContext('נקבה',null,2).gender).toBe('female');
    expect(brokerPostInviteContext('זכר',null,2).gender).toBe('male');
  });
  it('branches only from saved first-login evidence',()=>{
    expect(brokerPostInviteContext('female',null,2).hasLoggedIn).toBe(false);
    expect(brokerPostInviteContext('female','2026-11-29T01:13:00Z',2).hasLoggedIn).toBe(true);
  });
  it('claims uploaded inventory only for a positive saved count',()=>{
    expect(brokerPostInviteContext('male',null,0).hasSavedProperties).toBe(false);
    expect(brokerPostInviteContext('male',null,2).hasSavedProperties).toBe(true);
  });
  it('waits exactly 60 seconds after OTP', () => expect(BROKER_CALL_DELAY_MS).toBe(60_000));
  it('bounds the short demo to 240 seconds', () => expect(BROKER_DEMO_MAX_SECONDS).toBe(240));
  it('accepts explicit interest, not an ambiguous reply', () => {
    expect(outreachReply('מעוניינת')).toBe('positive');
    expect(outreachReply('כן אבל לא רוצה')).toBe('unknown');
  });
  it('opt-out prevents progression', () => expect(outreachReply('לא מעוניין')).toBe('opt_out'));
  it('honors opt-out even when the broker quotes the access link', () => {
    expect(brokerReplyContext('הסרה','access-link-id')).toBeNull();
    expect(brokerReplyContext('כן','access-link-id')).toBe('access-link-id');
  });
  it('cannot override a claimed call or one at the deadline', () => {
    expect(canOverrideDemoCall('pending','2026-11-24T12:01:00Z',Date.parse('2026-11-24T12:00:59Z'))).toBe(true);
    expect(canOverrideDemoCall('pending','2026-11-24T12:01:00Z',Date.parse('2026-11-24T12:01:00Z'))).toBe(false);
    expect(canOverrideDemoCall('dispatching','2026-11-24T12:01:00Z',Date.parse('2026-11-24T12:00:00Z'))).toBe(false);
  });
  it('removes all niqqud and never teases a forthcoming voice note',()=>{
    const text=brokerPostInviteText('דנה כהן','female',2);
    expect(text).not.toMatch(/[\u0591-\u05C7]/);expect(text).not.toContain('מיד מצרפת');expect(text).not.toContain('הודעה קולית קצרה');
    for(const script of [brokerVoiceIntro('דנה','female',2,'',true,true),invitedBrokerDemoCall('דנה','female',2).prompt,shortBrokerDemoCall('דנה','female').prompt])expect(stripHebrewNiqqud(script)).toBe(script);
    const invited=invitedBrokerDemoCall('דנה','female',2);
    for(const outbound of [brokerVoiceIntro('דנה','female',2,'',true,true),invited.firstMessage,shortBrokerDemoCall('דנה','female').firstMessage])expect(outbound).not.toMatch(/נכס\s+ראשון|הוספת\s+נכס|ייבוא\s+נכס|לייבא\s+נכס/);
    expect(brokerVoiceIntro('דנה','female',0,'',true,true)).toContain('כבר ייבאתי נכסים שמחכים לך בתוכו');
  });
  it('uses a gendered one-time follow-up with the login link',()=>{
    expect(brokerFollowupText('דנה','female','https://toraff.co.il/i/token')).toContain('כדאי שתיכנסי');
    expect(brokerFollowupText('דני',null,'https://toraff.co.il/i/token')).toContain('כדאי שתיכנס');
    expect(brokerFollowupText('דני',null,'https://toraff.co.il/i/token')).toContain('לא תישלח שוב');
  });
  it('keeps the post-consent opening link-free and ends with the gendered link question',()=>{
    const female=brokerPostInviteText('דנה','female',2);
    const male=brokerPostInviteText('דני',null,2);
    expect(female).not.toContain('https://');
    expect(female.endsWith('האם תרצי שאשלח לך קישור להתחברות?')).toBe(true);
    expect(male.endsWith('האם תרצה שאשלח לך קישור להתחברות?')).toBe(true);
    expect(female).not.toContain('הודעה מוקלטת');
    const link='https://toraff.co.il/i/11111111-1111-4111-8111-111111111111';
    expect(brokerFollowupText('דנה','female',link,false)).not.toContain('https://');
  });
  it('prepares the personal link without mentioning a recording',()=>{
    expect(brokerLoginLinkPendingAck('female')).toBe('מעולה, קיבלתי את האישור שלך. אני מכינה את הקישור לאזור האישי שלך.');
    expect(brokerLoginLinkPendingAck(null)).toBe('מעולה, קיבלתי את האישור שלך. אני מכינה את הקישור לאזור האישי שלך.');
    expect(brokerLoginLinkPendingAck('female')).not.toMatch(/מוקלט|הקלטה|קולית/);
  });
  it('puts the gendered demo-call question at the end of the approved voice script',()=>{
    expect(brokerVoiceIntro('דנה','female',2,'',true,false,true).endsWith('האם תרצי שאתקשר אלייך לשיחת טלפון להדגמה?')).toBe(true);
    expect(brokerVoiceIntro('דני',null,2,'',true,false,true).endsWith('האם תרצה שאתקשר אליך לשיחת טלפון להדגמה?')).toBe(true);
    expect(brokerDemoCallQuestion('female')).toContain('אתקשר אלייך');
  });
  it('recognizes affirmative and negative login-link replies without treating a question as consent',()=>{
    expect(brokerVoiceChoice('כן אשמח')).toBe('accept');
    expect(brokerVoiceChoice('אשמח לקבל קישור להתחברות')).toBe('accept');
    expect(brokerVoiceChoice('לא מעוניינת בקישור')).toBe('decline');
    expect(brokerVoiceChoice('מה הקישור עושה?')).toBe('question');
  });
});
import { brokerSignedInAck } from './brokerOutreachPolicy';
describe('accepted invitation journey recovery',()=>{
  const accepted={broker_id:'broker',message_id:'accepted-meta-id'};
  it('recovers only a missing journey backed by the exact accepted Meta invitation',()=>{
    expect(canRestoreAcceptedBrokerInvitation(null,accepted)).toBe(true);
    expect(canRestoreAcceptedBrokerInvitation(null,{...accepted,message_id:null})).toBe(false);
    expect(canRestoreAcceptedBrokerInvitation({broker_id:'broker',enabled:true,opted_out_at:null,outreach_message_id:'existing'},accepted)).toBe(false);
    expect(shouldRecoverBrokerInvitationHandoff(null,accepted)).toBe(true);
    expect(shouldRecoverBrokerInvitationHandoff(null,{...accepted,message_id:null})).toBe(false);
    expect(shouldRecoverBrokerInvitationHandoff({broker_id:'broker'},accepted)).toBe(false);
  });
  it('never revives a disabled or opted-out journey when attaching an invitation',()=>{
    expect(canAttachAcceptedInvitationToJourney({broker_id:'broker',enabled:true,opted_out_at:null,outreach_message_id:null})).toBe(true);
    expect(canAttachAcceptedInvitationToJourney({broker_id:'broker',enabled:false,opted_out_at:null,outreach_message_id:null})).toBe(false);
    expect(canAttachAcceptedInvitationToJourney({broker_id:'broker',enabled:true,opted_out_at:'2026-12-04T19:00:00Z',outreach_message_id:null})).toBe(false);
  });
});
describe('signed-in broker fallback reply',()=>{
  it('matches gender and points to the right-hand menu',()=>{
    expect(brokerSignedInAck('female')).toContain('פתחי את התפריט הימני');
    expect(brokerSignedInAck('male')).toContain('פתח את התפריט הימני');
    expect(brokerSignedInAck(null)).toContain('אתה צריך');
  });
});

import { ritaPostCallMessage } from './brokerOutreachPolicy';
describe('ritaPostCallMessage', () => {
  it('includes summary, warm word and sidebar reminder by gender', () => {
    const f = ritaPostCallMessage('female', 'דיברנו על דירה ברמת גן');
    expect(f).toContain('• דיברנו על דירה ברמת גן');
    expect(f).toContain('את עושה עבודה נהדרת');
    expect(f).toContain('זכרי');
    expect(ritaPostCallMessage(null, '')).toContain('זכור, אני תמיד כאן בשבילך בתפריט הצד');
  });
});
describe('first reply to the opening',()=>{
  it('greets by name, explains briefly and ends with the link question',()=>{
    const text=brokerPostInviteText('יואב כהן',null,8,true,true);
    expect(text.startsWith('היי יואב, כאן ריטה מTORAFF')).toBe(true);
    expect(text).toContain('8 הנכסים');
    expect(text.endsWith('לשלוח לך עכשיו קישור כניסה?')).toBe(true);
    expect(text).not.toMatch(/[–—־]/);
  });
});
describe('first reply with a link button',()=>{
  it('drops the written question when a button carries it, and the button fits Meta limits',async()=>{
    const {BROKER_LINK_BUTTON_TITLE}=await import('./brokerOutreachPolicy');
    const {brokerVoiceChoice}=await import('./brokerVoiceChoice');
    expect(brokerPostInviteText('יואב',null,8,true,true,true)).not.toContain('קישור להתחברות?');
    expect(brokerPostInviteText('דנה','female',8,true,true,true)).toContain('8 הנכסים שלך');
    expect(brokerPostInviteText('יואב',null,8,true,true,true)).toContain('בלי מנוי');
    expect(BROKER_LINK_BUTTON_TITLE.length).toBeLessThanOrEqual(20);
    expect(brokerVoiceChoice(BROKER_LINK_BUTTON_TITLE)).toBe('accept');
  });
});

describe('reply to a broker who declined', () => {
  it('thanks, promises no more reminders and offers removal, without dashes', () => {
    const text = brokerDeclineFarewell('דנה כהן', 'female');
    expect(text).toContain('תודה רבה על התשובה דנה');
    expect(text).toContain('לא נשלח לך יותר תזכורות');
    expect(text).toContain('תרצי');
    expect(text).toContain('"הסר"');
    expect(text).not.toMatch(/[\u2010-\u2015\u05BE-]/);
  });
  it('confirms removal in one short line', () => expect(brokerRemovalConfirmation('male')).toBe('החשבון והנכסים שלך הוסרו לחלוטין מהמערכת ולא ניצור איתך קשר יותר. תודה על הזמן שלך.'));
  it('a removal word is told apart from a plain no', () => {
    expect(isRemovalRequestText('הסר')).toBe(true);
    expect(isRemovalRequestText('לא תודה')).toBe(false);
  });
});
