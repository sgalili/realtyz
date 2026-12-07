import test from 'node:test';
import assert from 'node:assert/strict';
import {scanMonitorTargets} from './monitorScan.js';
test('scanner visits every authorized source and never submits content',async()=>{
 const urls=[];const batches=[];const page={goto:async u=>urls.push(u),url:()=>urls.at(-1),evaluate:async()=>[]};
 const result=await scanMonitorTargets({targets:[{url:'https://www.facebook.com/groups/123',kind:'group',name:'A'},{url:'https://www.facebook.com/456',kind:'page',name:'B'}]},page,async b=>batches.push(b),async()=>{});
 assert.equal(result.status,'completed');assert.deepEqual(urls,['https://www.facebook.com/groups/123','https://www.facebook.com/456']);assert.equal(batches.length,2);
});
test('scanner rejects foreign URLs and reports partial failures without sending',async()=>{
 const page={goto:async()=>assert.fail('must not navigate'),evaluate:async()=>[]};
 const result=await scanMonitorTargets({targets:[{url:'https://evil.test/',name:'bad'}]},page,async()=>{},async()=>{});assert.equal(result.status,'failed');assert.match(result.error,/invalid_target/);
});
test('scanner cannot report success after callback persistence fails',async()=>{
 const page={goto:async()=>{},url:()=> 'https://www.facebook.com/groups/123',evaluate:async()=>[]};
 await assert.rejects(scanMonitorTargets({targets:[{url:'https://www.facebook.com/groups/123',name:'A'}]},page,async()=>{throw new Error('monitor_callback_not_persisted');},async()=>{}),/callback_not_persisted/);
});
