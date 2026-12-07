import test from 'node:test';
import assert from 'node:assert/strict';
import { reportJob, reportJobWithRetry } from './callback.js';
import { collectGroupsInBatches } from './groupScan.js';
const job = { job_type: 'group_fetch', job_id: 'scan-1', report_url: 'https://callback.example/functions/v1/fb-session-vault' };
test('incremental and final membership callbacks use fetch_result and retain identity', async () => {
  const saved = [];
  const request = async (_, init) => { saved.push(JSON.parse(init.body)); return new Response(JSON.stringify({ success: true })); };
  let reads = 0;
  const groups = await collectGroupsInBatches({ readGroups: async () => ++reads === 1 ? [{ group_id: '111', page_id: '10' }] : [], scroll: async () => {}, pause: async () => {}, onBatch: async batch => { await reportJob(job, { status: 'processing', groups: batch }, { secret: 'test-secret', origin: 'https://callback.example', request }); } });
  await reportJob(job, { status: 'completed', groups }, { secret: 'test-secret', origin: 'https://callback.example', request });
  assert.deepEqual(saved.map(body => [body.action, body.status, body.groups[0].page_id]), [['fetch_result', 'processing', '10'], ['fetch_result', 'completed', '10']]);
});
test('post completion uses report and only the worker secret, not service/cron auth', async () => {
  let received;
  await reportJob({ ...job, job_type: 'fb_group_post', report_url: 'https://callback.example/functions/v1/cloud-group-poster' }, { status: 'completed', post_url: 'https://www.facebook.com/groups/111/posts/222' }, { secret: 'test-secret', origin: 'https://callback.example', request: async (_, init) => { received = init; return new Response('{"success":true}'); } });
  assert.equal(JSON.parse(received.body).action, 'report');
  assert.equal(received.headers['x-worker-secret'], 'test-secret');
  assert.equal(received.headers.Authorization, undefined);
});
test('a save failure is not acknowledged and callback origins remain restricted', async () => {
  await assert.rejects(reportJob(job, { status: 'processing' }, { secret: 'test-secret', origin: 'https://callback.example', request: async () => new Response('{"error":"save_failed"}', { status: 500 }) }), /callback_http_500/);
  await assert.rejects(reportJob(job, {}, { secret: 'test-secret', origin: 'https://foreign.example' }), /invalid_callback/);
});
test('transient post callback failures retry the same completion payload without replaying a post', async () => {
  const payloads = [];
  const delays = [];
  await reportJobWithRetry({ ...job, job_type: 'fb_group_post', report_url: 'https://callback.example/functions/v1/cloud-group-poster' }, { status: 'completed', post_url: 'https://www.facebook.com/groups/111/posts/222' }, { secret: 'test-secret', origin: 'https://callback.example', request: async (_, init) => { payloads.push(init.body); return payloads.length < 3 ? new Response('{}', { status: 503 }) : new Response('{"success":true}'); } }, async ms => { delays.push(ms); });
  assert.equal(payloads.length, 3);
  assert.equal(new Set(payloads).size, 1);
  assert.deepEqual(delays, [1000, 2000]);
});
test('HTTP 400 logs the full status and body alongside its error code', async () => {
  const logs = [];
  const body = JSON.stringify({ error: 'invalid_status', expected_statuses: ['processing', 'completed', 'failed'] });
  await assert.rejects(reportJob(job, { status: 'processing', groups: [] }, { secret: 'test-secret', origin: 'https://callback.example', logger: (...args) => logs.push(args), request: async () => new Response(body, { status: 400, statusText: 'Bad Request' }) }), /callback_http_400: 400 Bad Request.*invalid_status/);
  assert.deepEqual(logs, [['callback_http_400', { status: 400, statusText: 'Bad Request', responseBody: body }]]);
});
test('diagnostics never echo the worker secret and a 400 is not retried', async () => {
  const logs = [];
  let requests = 0;
  await assert.rejects(reportJobWithRetry(job, { status: 'processing', groups: [] }, { secret: 'test-secret', origin: 'https://callback.example', logger: (...args) => logs.push(args), request: async () => { requests++; return new Response('bad test-secret', { status: 400 }); } }, async () => assert.fail('400 must not retry')), /bad \[redacted\]/);
  assert.equal(requests, 1);
  assert.equal(JSON.stringify(logs).includes('test-secret'), false);
});
test('inbox callbacks carry the dispatched workspace so the inbox handler does not return missing_workspace', async () => {
  let body;
  const inbox = { job_type: 'inbox_sync', job_id: 'inbox-1', workspace_owner_id: 'ws-1', report_url: 'https://callback.example/functions/v1/cloud-social-inbox' };
  await reportJob(inbox, { status: 'completed', threads: [] }, { secret: 'test-secret', origin: 'https://callback.example', request: async (_, init) => { body = JSON.parse(init.body); return new Response('{"ok":true}'); } });
  assert.deepEqual([body.action, body.workspace_owner_id], ['inbox_result', 'ws-1']);
  await assert.rejects(reportJob({ ...inbox, workspace_owner_id: undefined }, { status: 'completed' }, { secret: 'test-secret', origin: 'https://callback.example', request: async () => new Response('{}') }), /missing_workspace/);
});

test('join callbacks stay within the group-join handler limits', async () => {
  let body;
  await reportJob({ job_type: 'group_join', job_id: 'join-1', dispatch_token: 'token-1', report_url: 'https://callback.example/functions/v1/fb-group-manager' }, { outcome: 'needs_answers', requirements: Array.from({ length: 25 }, () => 'q'.repeat(2500)) }, { secret: 'test-secret', origin: 'https://callback.example', request: async (_, init) => { body = JSON.parse(init.body); return new Response('{"success":true}'); } });
  assert.deepEqual([body.action, body.requirements.length, body.requirements[0].length], ['join_result', 20, 2000]);
});
test('monitor callbacks require the app origin, workspace and dispatch token',async()=>{
 const monitor={job_type:'monitor_scan',job_id:'run-1',workspace_owner_id:'ws-1',dispatch_token:'token-1',report_url:'https://app.example/api/public/facebook-monitor/callback'};
 let body;const request=async(_,init)=>{body=JSON.parse(init.body);return new Response('{"ok":true}');};
 await reportJob(monitor,{status:'processing',items:[]},{secret:'test-secret',origin:'https://callback.example',monitorOrigin:'https://app.example',request});
 assert.deepEqual([body.action,body.workspace_owner_id,body.dispatch_token],['monitor_result','ws-1','token-1']);
 await assert.rejects(reportJob({...monitor,dispatch_token:undefined},{status:'completed'},{secret:'test-secret',origin:'https://callback.example',monitorOrigin:'https://app.example',request}),/invalid_callback/);
 await assert.rejects(reportJob(monitor,{status:'completed'},{secret:'test-secret',origin:'https://callback.example',monitorOrigin:'https://foreign.example',request}),/invalid_callback/);
});
