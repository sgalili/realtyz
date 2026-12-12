import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { configuration, retryAfterSeconds, sourceAllowed, sourceAccessDenied } from './policy.js';
import { runScanner, scannerConfiguration } from './scanner.js';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createCloudApi(config, fetcher = fetch) {
  return async body => {
    const payload = JSON.stringify({ ...body, worker_id: config.id });
    // The Cloud limit covers escaped JSON, not only the source's raw bytes.
    if (payload.length > 4200000) throw Object.assign(new Error('discovery_payload_too_large'), { status: 413, code: 'discovery_payload_too_large' });
    const response = await fetcher(config.api, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-broker-wa-worker-secret': config.secret }, body: payload, signal: AbortSignal.timeout(60000) });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error ?? `cloud_http_${response.status}`), { status: response.status });
    return result;
  };
}

export async function processJob(job, { api, source, onSourceBlocked }) {
  const scope = { job_id: job.id, lease_token: job.lease_token };
  if (job.status !== 'running') throw new Error('invalid_discovery_state');
  let html;
  let heartbeatPending=false;
  const heartbeat=setInterval(async()=>{
    if(heartbeatPending)return;
    heartbeatPending=true;
    try {await api({action:'heartbeat',...scope});}
    catch(error){console.error(JSON.stringify({event:'broker_wa_heartbeat_failed',status:error.status??null}));}
    finally {heartbeatPending=false;}
  },25000);
  heartbeat.unref?.();
  try {
  try {
    if (!sourceAllowed(job.source_url)) throw Object.assign(new Error('invalid_source_url'), { status: 400 });
    html = await source(job.source_url);
  } catch (error) {
    // Stop claiming other cards even when recording this failure itself fails.
    if (sourceAccessDenied(error.status)) onSourceBlocked?.(error.status);
    await api({ action: 'failure', ...scope, status: error.status ?? 504, error: String(error.message).slice(0, 2000), retry_after: error.retryAfter ?? 0 });
    return;
  }
  // A failed commit is not a source error: leave its lease to expire instead of overwriting a successful save.
  try { await api({ action: 'result', ...scope, html }); }
  catch (error) {
    // Only a locally rejected payload is known not to have committed. Never retry an ambiguous save.
    if (error.code !== 'discovery_payload_too_large') throw error;
    await api({ action: 'failure', ...scope, status: 413, error: error.message, retry_after: 0 });
  }
  } finally {clearInterval(heartbeat);}
}

export async function startBrokerWhatsAppWorker() {
  if (process.env.BROKER_WA_WORKER_ENABLED !== 'true') return;
  const config = configuration(process.env);
  let stopping = false, suspended = false, nextRequest = 0;
  let gate = Promise.resolve();
  const stop = () => { stopping = true; };
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
  const api = createCloudApi(config);
  const pace = () => {
    const turn = gate.then(async () => { await delay(Math.max(0, nextRequest - Date.now())); nextRequest = Date.now() + config.interval; });
    gate = turn.catch(() => {});
    return turn;
  };
  const source = async url => {
    await pace();
    if (stopping || suspended) throw Object.assign(new Error('worker_stopping'), { status: 503 });
    const response = await fetch('https://api.brightdata.com/request', { method: 'POST', headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ zone: config.zone, url, format: 'raw' }), signal: AbortSignal.timeout(config.timeout) });
    const reader = response.body?.getReader();
    if (!reader) throw Object.assign(new Error('empty_source'), { status: 502 });
    const chunks = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4000000) { await reader.cancel(); throw Object.assign(new Error('source_too_large'), { status: 413 }); }
      chunks.push(value);
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const providerError = `${response.headers.get('x-brd-err-code') ?? ''} ${response.headers.get('x-brd-error') ?? ''}`;
    const retryAfter = retryAfterSeconds(response.headers.get('retry-after'));
    if (response.status === 429) nextRequest = Math.max(nextRequest, Date.now() + Math.max(15000, retryAfter * 1000));
    console.log(JSON.stringify({ event: 'broker_wa_source', status: response.status, bytes: size, zone: config.zone }));
    if (/client_10020|account.*suspend/i.test(providerError + html.slice(0,500)) || sourceAccessDenied(response.status)) suspended = true;
    if (!response.ok || providerError.trim()) throw Object.assign(new Error(`source_http_${response.status}; ${providerError.replaceAll(config.token,'[redacted]').slice(0,300)}`), { status: sourceAccessDenied(response.status) ? response.status : suspended ? 407 : response.ok ? 502 : response.status, retryAfter });
    return html;
  };
  const lane = async () => {
    let idle = 0; // Idle backoff: empty claims double the wait up to 60s; any job resets it.
    while (!stopping && !suspended) {
      try {
        const { job } = await api({ action: 'claim' });
        if (job) { idle = 0; await processJob(job, { api, source, onSourceBlocked: () => { suspended = true; } }); } else { await delay(Math.min(config.poll * 2 ** idle, Math.max(config.poll, 60000))); idle = Math.min(idle + 1, 6); }
      } catch (error) {
        console.error(JSON.stringify({ event: 'broker_wa_error', status: error.status ?? null, error: String(error.message).replaceAll(config.secret,'[redacted]').replaceAll(config.token,'[redacted]').slice(0,500) }));
        if ([401,403].includes(error.status)) { stopping = true; break; }
        await delay(config.poll);
      }
    }
  };
  const scanner = scannerConfiguration(process.env);
  try { await Promise.all([...Array.from({ length: config.concurrency }, lane), ...(scanner ? [runScanner(scanner, { source, isStopping: () => stopping || suspended })] : [])]); }
  finally { process.removeListener('SIGTERM', stop); process.removeListener('SIGINT', stop); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startBrokerWhatsAppWorker().catch(() => { console.error('Broker WhatsApp worker configuration failed'); process.exitCode = 1; });