import { isMakeWebhookUrl } from './growPayment.ts';
import { adminClient } from './authz.ts';

// Saved settings URL wins; env secret is a legacy fallback. The API key is
// optional (Make webhooks may be keyless) and is only sent when configured.
export async function growMakeTarget(environment: string) {
  const prefix = environment === 'live' ? 'GROW_MAKE_LIVE' : 'GROW_MAKE_SANDBOX';
  const { data } = await adminClient().from('grow_payment_settings').select('make_webhook_url_sandbox, make_webhook_url_live').eq('id', true).maybeSingle();
  const saved = environment === 'live' ? data?.make_webhook_url_live : data?.make_webhook_url_sandbox;
  const url = (saved || Deno.env.get(`${prefix}_URL`) || '').trim();
  return { url: isMakeWebhookUrl(url) ? url : '', key: Deno.env.get(`${prefix}_API_KEY`) ?? '' };
}
export async function growMakeReady(environment: string) {
  return Boolean((await growMakeTarget(environment)).url && Deno.env.get('GROW_MAKE_NOTIFY_SECRET'));
}
export async function callGrowMake(environment: string, payload: unknown, timeoutMs = 40000) {
  const { url, key } = await growMakeTarget(environment);
  if (!url) throw new Error('make_not_configured');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers['x-make-apikey'] = key;
  // Each payment link tells Grow to report back to this same Make scenario, so
  // notifications work in sandbox too, without a webhook in Grow's dashboard.
  const body = payload && typeof payload === 'object' && (payload as { action?: string }).action === 'create' ? { ...(payload as object), grow_notify_url: url } : payload;
  let response: Response;
  try { response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), redirect: 'error' }); }
  catch (e) { throw new Error(e instanceof Error && e.name === 'TimeoutError' ? 'make_timeout' : 'make_network'); }
  if (!response.ok) { console.error('[grow-make] response status', response.status); throw new Error(`make_http_${response.status}`); }
  const text = await response.text();
  try { return JSON.parse(text); } catch { throw new Error(text.trim() === 'Accepted' ? 'make_no_webhook_response' : 'make_response_must_be_json'); }
}
