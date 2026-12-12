import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processJob, createCloudApi } from './index.js';
import { sourceAllowed, sourceAccessDenied, retryAfterSeconds, configuration } from './policy.js';
test('only reads exact Yad2 listing URLs', () => {
  assert.equal(sourceAllowed('https://www.yad2.co.il/realestate/item/abc123'), true);
  assert.equal(sourceAllowed('https://www.yad2.co.il.evil.test/realestate/item/abc123'), false);
  assert.equal(sourceAllowed('https://www.yad2.co.il/realestate/agencies'), false);
});
test('rate-limit waits are bounded', () => {
  assert.equal(retryAfterSeconds('600'), 180);
  assert.equal(retryAfterSeconds('invalid'), 0);
});
test('machine calls use the dedicated shared-secret header and exact worker id', async () => {
  let request;
  const api=createCloudApi({api:'https://example.test/worker',secret:'test-only',id:'wa-test'},async(url,options)=>{request={url,...options};return {ok:true,json:async()=>({job:null})};});
  await api({action:'claim'});
  assert.equal(request.headers['x-broker-wa-worker-secret'],'test-only');
  assert.equal(request.headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(request.body),{action:'claim',worker_id:'wa-test'});
});
test('oversized escaped source reports a terminal failure without sending an oversized result', async () => {
  const requests=[];
  const api=createCloudApi({api:'https://example.test/worker',secret:'test-only',id:'wa-test'},async(_url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true})};});
  await processJob({id:'job',lease_token:'lease',status:'running',source_url:'https://www.yad2.co.il/realestate/item/abc123'}, {api,source:async()=> '"'.repeat(2200000)});
  assert.deepEqual(requests,[{action:'failure',job_id:'job',lease_token:'lease',status:413,error:'discovery_payload_too_large',retry_after:0,worker_id:'wa-test'}]);
});
test('accepts the existing Cloud Bright Data token name without weakening required credentials', () => {
  const env={TORAFF_BROKER_WA_API_URL:'https://example.test/worker',BROKER_WA_WORKER_SHARED_SECRET:'test-only',BRIGHTDATA_API_TOKEN:'provider-test',BRIGHTDATA_UNLOCKER_ZONE:'test'};
  assert.equal(configuration(env).token,'provider-test');
  assert.throws(()=>configuration({...env,BROKER_WA_WORKER_SHARED_SECRET:undefined}),/Missing BROKER_WA_WORKER_SHARED_SECRET/);
});
test('separate worker defaults to one channel and five-second pacing', () => {
  const config = configuration({ TORAFF_BROKER_WA_API_URL: 'https://example.test/worker', BROKER_WA_WORKER_SHARED_SECRET: 'test-only', BRIGHT_DATA_API_KEY: 'test-only', BRIGHTDATA_UNLOCKER_ZONE: 'test' });
  assert.equal(config.concurrency, 1); assert.equal(config.interval, 5000);
});
test('discovery never sends or touches import actions', async () => {
  const calls = [];
  await processJob({ id: 'job', lease_token: 'lease', status: 'running', source_url: 'https://www.yad2.co.il/realestate/item/abc123' }, { api: async body => calls.push(body), source: async () => '<main />' });
  assert.deepEqual(calls, [{ action: 'result', job_id: 'job', lease_token: 'lease', html: '<main />' }]);
});
test('worker refuses messaging states without sending anything', async () => {
  const calls = [];
  await assert.rejects(processJob({ id: 'job', lease_token: 'lease', status: 'discovered' }, { api: async body => calls.push(body), source: async () => { throw new Error('must not scan'); } }), /invalid_discovery_state/);
  assert.deepEqual(calls, []);
});
test('source failure is persisted once, without a local retry loop', async () => {
  const calls = [];
  await processJob({ id: 'job', lease_token: 'lease', status: 'running', source_url: 'https://www.yad2.co.il/realestate/item/abc123' }, { api: async body => calls.push(body), source: async () => { throw Object.assign(new Error('rate limited'), { status: 429, retryAfter: 180 }); } });
  assert.deepEqual(calls, [{ action: 'failure', job_id: 'job', lease_token: 'lease', status: 429, error: 'rate limited', retry_after: 180 }]);
});
for (const status of [401, 403, 407]) {
  test(`source access denial ${status} stops source work before persisting the failure`, async () => {
    const calls = [];
    await processJob({ id: 'job', lease_token: 'lease', status: 'running', source_url: 'https://www.yad2.co.il/realestate/item/abc123' }, {
      source: async () => { throw Object.assign(new Error('source denied'), { status }); },
      onSourceBlocked: code => calls.push({ blocked: code }),
      api: async body => calls.push(body),
    });
    assert.deepEqual(calls, [{ blocked: status }, { action: 'failure', job_id: 'job', lease_token: 'lease', status, error: 'source denied', retry_after: 0 }]);
  });
}
test('ordinary throttling does not get classified as invalid account credentials', () => {
  assert.equal(sourceAccessDenied(429), false);
  assert.equal(sourceAccessDenied(504), false);
});
test('source denial still stops the worker when failure persistence is unavailable', async () => {
  const blocked = [];
  await assert.rejects(processJob({ id: 'job', lease_token: 'lease', status: 'running', source_url: 'https://www.yad2.co.il/realestate/item/abc123' }, {
    source: async () => { throw Object.assign(new Error('source denied'), { status: 401 }); },
    onSourceBlocked: status => blocked.push(status),
    api: async () => { throw new Error('cloud unavailable'); },
  }), /cloud unavailable/);
  assert.deepEqual(blocked, [401]);
});
test('running source work renews its exact lease every 25 seconds', async context => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const calls=[];
  let finish;
  const source=new Promise(resolve=>{finish=resolve;});
  const work=processJob({id:'job',lease_token:'lease',status:'running',source_url:'https://www.yad2.co.il/realestate/item/abc123'}, {api:async body=>calls.push(body),source:async()=>source});
  context.mock.timers.tick(25000);
  await Promise.resolve();
  assert.deepEqual(calls[0],{action:'heartbeat',job_id:'job',lease_token:'lease'});
  finish('<main/>');
  await work;
  const count=calls.length;
  context.mock.timers.tick(25000);
  assert.equal(calls.length,count);
});