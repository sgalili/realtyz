import {describe,it,expect,afterEach} from 'vitest';
import {extractMonitorItems,verifyOutgoingText} from '../../cloud-runner/monitorScan.js';
afterEach(()=>{document.body.innerHTML='';});
describe('Facebook source extraction',()=>{
 it('keeps original source identities and deduplicates repeated comments',()=>{
  const comment='<div role="article" aria-label="תגובה"><a href="https://www.facebook.com/profile.php?id=123"><span>דנה כהן</span></a><div dir="auto">מחפשת לשכור דירה</div><a href="https://www.facebook.com/groups/456/posts/789?comment_id=999">מקור</a></div>';
  document.body.innerHTML=comment+comment;
  const items=extractMonitorItems({kind:'group',name:'דירות'});expect(items).toHaveLength(1);expect(items[0]?.external_id).toBe('999');expect(items[0]?.author_id).toBe('123');expect(items[0]?.content).toBe('מחפשת לשכור דירה');expect(items[0]?.post_url).toBe('https://www.facebook.com/groups/456/posts/789');
 });
 it('captures a post and its comment as separate real sources',()=>{
  document.body.innerHTML='<div role="article"><a href="https://www.facebook.com/profile.php?id=123"><span>דן</span></a><div dir="auto">מחפש לקנות דירה</div><a href="https://www.facebook.com/456/posts/789">מקור</a></div>';
  const items=extractMonitorItems({kind:'page',name:'הדף'});expect(items[0]?.source_kind).toBe('post');expect(items[0]?.post_title).toBe('הדף');
 });
 it('never treats an input or matching inbound message as a verified send',()=>{
  document.body.innerHTML='<main role="main"><div role="row"><h4>Received</h4><div dir="auto">שלום</div></div><div role="textbox" dir="auto">שלום</div></main>';expect(verifyOutgoingText('שלום')).toBe(0);
  document.body.innerHTML='<main role="main"><div role="row"><h4>You sent</h4><div dir="auto">שלום</div></div></main>';expect(verifyOutgoingText('שלום')).toBe(1);
 });
});
