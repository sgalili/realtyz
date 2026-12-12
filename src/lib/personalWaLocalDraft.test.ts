import { describe, expect, it } from 'vitest';
import { personalWaDraftKey, personalWaDraftSent, readPersonalWaLocalDraft } from './personalWaLocalDraft';

describe('personal campaign draft lifetime', () => {
  const submitted = { batches: ['first', 'repeat'], expected: 2, fingerprint: 'draft' };
  it('does not reset when queued or delivery is uncertain', () => {
    expect(personalWaDraftSent(submitted, [{ batch: 'first', status: 'pending' }, { batch: 'repeat', status: 'processing' }])).toBe(false);
    expect(personalWaDraftSent(submitted, [{ batch: 'first', status: 'completed' }, { batch: 'repeat', status: 'failed' }])).toBe(false);
  });
  it('resets only after every intended message was actually sent', () => {
    expect(personalWaDraftSent(submitted, [{ batch: 'first', status: 'completed' }])).toBe(false);
    expect(personalWaDraftSent(submitted, [{ batch: 'first', status: 'completed' }, { batch: 'repeat', status: 'completed' }])).toBe(true);
  });
  it('does not use an unrelated completed campaign', () => expect(personalWaDraftSent(submitted, [{ batch: 'other', status: 'completed' }, { batch: 'repeat', status: 'completed' }])).toBe(false));
  it('isolates local drafts by account, workspace and instance', () => {
    expect(personalWaDraftKey('u', 'w', 'i')).not.toBe(personalWaDraftKey('v', 'w', 'i'));
    expect(personalWaDraftKey('u', 'w', 'i')).not.toBe(personalWaDraftKey('u', 'other', 'i'));
    expect(personalWaDraftKey('u', 'w', 'i')).not.toBe(personalWaDraftKey('u', 'w', 'new'));
  });
  it('rejects invalid local data instead of restoring it', () => expect(readPersonalWaLocalDraft({ getItem: () => '{"selected":true}' }, 'draft')).toBeNull());
  it('restores group and story settings independently after refreshing', () => {
    const repeatEngines = { group: { enabled: true, every: 2, unit: 'days', times: 5 }, status: { enabled: false, every: 6, unit: 'hours', times: 3 } };
    const draft = { source: 'group', kind: 'group', message: 'תוכן שמור', selected: ['123@g.us'], contactSource: 'whatsapp', excelContacts: [], systemContacts: [], filter: '', paste: '', repeatOn: true, repeatEvery: 2, repeatUnit: 'days', repeatTimes: 5, repeatEngines, template: null, property: null, actions: { call: false, chat: false, ivr: false, topic: '' }, activeConversation: false, batch: null, submitted: null };
    const restored = readPersonalWaLocalDraft({ getItem: () => JSON.stringify(draft) }, 'draft');
    expect(restored?.repeatEngines).toEqual(repeatEngines);
  });
  it('restores recipient choices, text and repeat settings without a sending approval', () => {
    const draft = { source: 'group', kind: 'group', message: 'תוכן שמור', selected: ['123@g.us'], contactSource: 'whatsapp', excelContacts: [], systemContacts: [], filter: 'קבוצה', paste: '', repeatOn: true, repeatEvery: 2, repeatUnit: 'days', repeatTimes: 3, template: null, property: null, actions: { call: false, chat: false, ivr: false, topic: '' }, activeConversation: true, batch: null, submitted: null };
    const restored = readPersonalWaLocalDraft({ getItem: () => JSON.stringify({ ...draft, acknowledged: true }) }, 'draft');
    expect(restored).toEqual(draft);
    expect(restored).not.toHaveProperty('acknowledged');
  });
  it('restores the exact stage, selected audience and typed content with session choices', () => {
    const session = { step: 3, reachedStep: 3, contentChoice: 'free', contentValidationAttempted: false, storyAll: false, storyPicked: ['972501111111@c.us'], storySearch: 'דני', sendNow: true, recipientsOpen: true };
    const draft = { source: 'group', kind: 'group', message: 'התוכן האחרון שהוקלד', selected: ['123@g.us'], contactSource: 'whatsapp', excelContacts: [], systemContacts: [], filter: '', paste: '', repeatOn: false, repeatEvery: 1, repeatUnit: 'days', repeatTimes: 2, template: null, property: null, actions: { call: false, chat: false, ivr: false, topic: '' }, activeConversation: true, batch: null, submitted: null, session };
    const restored = readPersonalWaLocalDraft({ getItem: () => JSON.stringify(draft) }, 'draft');
    expect(restored?.session).toEqual(session); expect(restored?.message).toBe('התוכן האחרון שהוקלד'); expect(restored?.selected).toEqual(['123@g.us']); expect(restored?.source).toBe('group');
  });
});
it('a new channel entry resets a submitted campaign but preserves an unfinished draft and report reload', async()=>{
  const {personalWaDraftForEntry}=await import('./personalWaLocalDraft');
  const draft=readPersonalWaLocalDraft({getItem:()=>JSON.stringify({source:'group',kind:'group',message:'שלום לכולם',selected:['120001@g.us'],contactSource:'whatsapp',excelContacts:[],systemContacts:[],filter:'',paste:'',repeatOn:false,repeatEvery:1,repeatUnit:'days',repeatTimes:2,template:null,property:null,actions:{call:false,chat:false,ivr:false,topic:''},activeConversation:false,batch:'first',submitted:{batches:['first'],expected:1,fingerprint:'draft'}})},'draft');
  if(!draft)throw new Error('expected valid draft');
  expect(personalWaDraftForEntry(draft,true)).toBeNull();
  expect(personalWaDraftForEntry(draft,false)?.submitted?.batches).toEqual(['first']);
  expect(personalWaDraftForEntry({...draft,submitted:null},true)?.message).toBe('שלום לכולם');
});
