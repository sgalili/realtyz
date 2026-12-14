import { describe,it,expect } from 'vitest';
import { mergePersonalWaChatMessages,personalWaChatThreads,personalWaChatTarget,systemPersonalWaMessages,type PersonalWaChatMessage } from './personalWaChats';
const first:PersonalWaChatMessage={id:'accepted',instance:'1',chat:'120001@g.us',name:'קבוצה',body:'שלום לכולם',time:'2026-12-12T01:46:16Z',outgoing:true,initiated:true,status:'accepted'};
describe('personal campaign chat evidence',()=>{
 it('excludes unrelated personal history and keeps replies to a system campaign',()=>{
   const reply={...first,id:'reply',initiated:false,outgoing:false};
   const unrelated={...reply,id:'other',chat:'120002@g.us'};
   expect(systemPersonalWaMessages([first,reply,unrelated]).map(row=>row.id)).toEqual(['accepted','reply']);
 });
 it('never uses campaign evidence from another account to expose history',()=>{
   expect(systemPersonalWaMessages([first,{...first,id:'private',instance:'2',initiated:false}]).map(row=>row.id)).toEqual(['accepted']);
 });
 it('shows an accepted campaign and its matching webhook only once',()=>{const result=mergePersonalWaChatMessages([first,{...first,name:first.chat,initiated:false,status:'sent'}]);expect(result).toHaveLength(1);expect(result[0]?.initiated).toBe(true);expect(result[0]?.name).toBe('קבוצה');expect(result[0]?.status).toBe('sent');});
 it('keeps the same target separate for two personal accounts',()=>{expect(personalWaChatThreads([first,{...first,instance:'2'}])).toHaveLength(2);});
 it('retains initiation evidence when a recipient replies',()=>{const result=personalWaChatThreads([first,{...first,id:'reply',body:'תודה',time:'2026-12-12T02:00:00Z',outgoing:false,initiated:false}]);expect(result[0]?.body).toBe('תודה');expect(result[0]?.initiated).toBe(true);});
 it('allows full direct and group history but rejects story and arbitrary targets',()=>{expect(personalWaChatTarget('120001@g.us')).toBe(true);expect(personalWaChatTarget('972501111111@c.us')).toBe(true);expect(personalWaChatTarget('status@broadcast')).toBe(false);expect(personalWaChatTarget('https://example.com')).toBe(false);});
});

it('shows only secure provider-owned media links and rejects active content URLs', async()=>{
  const {personalWaHistoryMedia}=await import('./personalWaChats');
  expect(personalWaHistoryMedia({typeMessage:'imageMessage',downloadUrlFile:'https://media.example/own-image.jpg'})?.kind).toBe('image');
  expect(personalWaHistoryMedia({typeMessage:'imageMessage',downloadUrlFile:'javascript:alert(1)'})).toBeNull();
});

it('a delivery receipt only moves the ticks forward', () => {
  const base = { instance: 'i', chat: '972537929952@c.us', name: 'יורם', initiated: false, time: '2026-12-14T05:37:00Z' };
  const merged = mergePersonalWaChatMessages([
    { ...base, id: 'm1', body: 'שלום', outgoing: true, status: 'sent' },
    { ...base, id: 'm1', body: '', outgoing: true, status: 'read', statusOnly: true, time: '2026-12-14T05:40:00Z' },
    { ...base, id: 'm1', body: '', outgoing: true, status: 'delivered', statusOnly: true, time: '2026-12-14T05:38:00Z' },
    { ...base, id: 'orphan', body: '', outgoing: true, status: 'read', statusOnly: true },
  ]);
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({ body: 'שלום', outgoing: true, status: 'read', time: '2026-12-14T05:37:00Z' });
});
