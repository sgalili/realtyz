import { scheduleBrokerAvatars } from './brokerAvatarRuntime.ts';
import { adminClient, safeEqual } from './authz.ts';
import { normalizeBrokerWhatsApp } from './brokerWhatsApp.ts';
import { replyContact, scannerReply } from './brokerScannerPolicy.ts';
import { brokerFailure, withBrokerConnectionRetry } from './brokerRecovery.ts';
import { matchScannerReply, type ScannerMatchCandidate } from './brokerScannerMatch.ts';

// Values pasted into Secrets often carry spaces, line breaks or quotes; those never belong to an ID or a token.
const secretValue = (name: string) => (Deno.env.get(name) ?? '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');

/** Which scanner secret is missing or malformed (names only, never values). */
export function scannerCredentialProblems(): string[] {
  const problems: string[] = [];
  if (!/^\d{6,20}$/.test(secretValue('GREEN_SCANNER_INSTANCE_ID'))) problems.push('GREEN_SCANNER_INSTANCE_ID');
  if (secretValue('GREEN_SCANNER_API_TOKEN').length < 10) problems.push('GREEN_SCANNER_API_TOKEN');
  if (secretValue('GREEN_SCANNER_WEBHOOK_TOKEN').length < 32) problems.push('GREEN_SCANNER_WEBHOOK_TOKEN');
  return problems;
}

export function scannerCredentials() {
  if (scannerCredentialProblems().length) return null;
  return { instance: secretValue('GREEN_SCANNER_INSTANCE_ID'), token: secretValue('GREEN_SCANNER_API_TOKEN'), webhook: secretValue('GREEN_SCANNER_WEBHOOK_TOKEN') };
}

/** Green authenticates by URL path; the connector's header/query schemes cannot represent it. */
export async function scannerGreen(method: string, body?: Record<string, unknown>, timeoutMs = 10000) {
  const credentials = scannerCredentials();
  if (!credentials) throw Object.assign(new Error('scanner_credentials_missing'), { status: 503 });
  const base = secretValue('GREEN_SCANNER_API_BASE').replace(/\/+$/, '/') || 'https://api.green-api.com';
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || !/^(?:\d{4}\.)?api\d*\.(?:green-api|greenapi)\.com$/.test(url.hostname) || url.pathname !== '/') throw new Error('invalid_scanner_api_base');
  const request = async () => { try {
    const response = await fetch(`${url.origin}/waInstance${credentials.instance}/${method}/${credentials.token}`, {
      method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
    });
    const raw = await response.text();
    if (!response.ok) throw Object.assign(new Error(`green_http_${response.status}`), { status: response.status });
    if (raw.length > 200000) throw Object.assign(new Error('green_response_too_large'), { status: 502 });
    return JSON.parse(raw) as Record<string, any>;
  } catch (error) {
    // No provider text/URL in logs: the path contains the private API token.
    const status = typeof (error as {status?:unknown}).status === 'number' ? (error as {status:number}).status : 504;
    throw Object.assign(new Error(`green_request_failed_${status}`), { status });
  }
  };
  // Only these two provider methods are reads. sendMessage must never be replayed after an uncertain response.
  return ['getStateInstance','getSettings'].includes(method) && !body ? withBrokerConnectionRetry(request) : request();
}

export async function officialPhones(admin = adminClient()): Promise<string[]> {
  const { data, error } = await admin.from('wa_providers').select('config').eq('is_official', true);
  if (error) throw brokerFailure('official_identity_unavailable', error);
  const result = new Set(['972537983832']); // Mirrors officialWa.ts fallback, never a sender fallback.
  for (const row of data ?? []) {
    const config = row.config as Record<string, unknown> | null;
    for (const field of ['display_phone_number','phone_number']) {
      const phone = normalizeBrokerWhatsApp(String(config?.[field] ?? ''));
      if (phone) result.add(phone);
    }
  }
  return [...result];
}

export async function scannerError(kind: 'send' | 'webhook', reason: string, immediate = false, admin = adminClient()) {
  const { error } = await admin.rpc('record_broker_wa_scanner_error', { _kind: kind, _reason: reason, _immediate: immediate });
  if (error) throw brokerFailure('scanner_error_record_failed', error);
}

/** Browser-facing check with one overall budget, so slow provider or database reads report "unavailable" instead of hitting the request deadline. */
export async function checkScannerConnection(admin = adminClient(), budgetMs = 15000): Promise<{ ok: boolean; reason: string | null; phone?: string; missing?: string[] }> {
  let timer: number | undefined;
  const timeout = new Promise<{ ok: false; reason: string }>(resolve => { timer = setTimeout(() => resolve({ ok: false, reason: 'scanner_provider_unavailable' }), budgetMs); });
  try { return await Promise.race([checkScannerConnectionOnce(admin), timeout]); } finally { clearTimeout(timer); }
}

async function checkScannerConnectionOnce(admin = adminClient()): Promise<{ ok: boolean; reason: string | null; phone?: string; missing?: string[] }> {
  const credentials = scannerCredentials();
  if (!credentials) { console.error('[broker-wa-scanner] credentials_invalid', { secrets: scannerCredentialProblems() }); return { ok: false, reason: 'scanner_credentials_missing', missing: scannerCredentialProblems() }; }
  const { data: reused, error } = await admin.from('workspace_whatsapp_settings').select('workspace_owner_id').eq('green_api_instance_id',credentials.instance).limit(1).maybeSingle();
  if (error) throw brokerFailure('scanner_isolation_check_failed', error);
  if (reused) return { ok: false, reason: 'scanner_instance_in_use_by_workspace' };
  // Browser-facing check: two provider reads with retries must fit inside the 25s request deadline (3s x 3 attempts each).
  let state: Record<string, any>, settings: Record<string, any>;
  try {
    state = await scannerGreen('getStateInstance', undefined, 3000);
    if (state.stateInstance !== 'authorized') return { ok: false, reason: 'scanner_disconnected' };
    settings = await scannerGreen('getSettings', undefined, 3000);
  } catch (error) {
    if (!/^green_request_failed_/.test((error as Error).message)) throw error;
    return { ok: false, reason: 'scanner_provider_unavailable' };
  }
  const phone = normalizeBrokerWhatsApp(String(settings.wid ?? '').replace(/@c\.us$/, ''));
  if (!phone || (await officialPhones(admin)).includes(phone) || phone === '972559895695') return { ok: false, reason: 'scanner_phone_not_dedicated' };
  const { data: usedPhone, error: pe } = await admin.from('broker_whatsapp_contacts').select('broker_id').eq('whatsapp_phone',phone).like('source_url','https://%').limit(1).maybeSingle(); // A demo account may share our number by hand or from its profile; only a Yad2 reply blocks the line.
  if (pe) throw brokerFailure('scanner_phone_check_failed', pe);
  if (usedPhone) return { ok: false, reason: 'scanner_phone_is_broker_contact' };
  const expected = `${Deno.env.get('SUPABASE_URL')}/functions/v1/broker-whatsapp-scanner-webhook`;
  const headerToken = String(settings.webhookUrlToken ?? '').replace(/^Bearer\s+/i,'');
  let webhookReady = settings.webhookUrl === expected && safeEqual(headerToken,credentials.webhook) && settings.incomingWebhook === 'yes' && settings.stateWebhook === 'yes';
  // A new scanner instance is set up here once: our webhook address, its secret and the two events the scanner listens to.
  if (!webhookReady) {
    try {
      const saved = await scannerGreen('setSettings', { webhookUrl: expected, webhookUrlToken: credentials.webhook, incomingWebhook: 'yes', stateWebhook: 'yes' }, 5000);
      webhookReady = saved?.saveSettings === true;
    } catch { /* reported below as not configured */ }
  }
  const { error: updateError } = await admin.from('broker_wa_scanner_settings').update({
    instance_id: credentials.instance, scanner_phone: phone, connected: true, webhook_ready: webhookReady,
    config_checked_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('id',true);
  if (updateError) throw brokerFailure('scanner_connection_save_failed', updateError);
  return { ok: webhookReady, reason: webhookReady ? null : 'scanner_webhook_not_configured', phone };
}

/** Both immediate webhook and bounded worker replay use this same authenticated-event path. */
export async function processScannerEvent(eventId: string, admin = adminClient()) {
  return withBrokerConnectionRetry(() => processScannerEventOnce(eventId, admin));
}

async function processScannerEventOnce(eventId: string, admin: ReturnType<typeof adminClient>) {
  const { data: event, error } = await admin.from('broker_wa_scanner_events').select('*').eq('id',eventId).single();
  if (error) throw brokerFailure('scanner_event_read_failed', error);
  if (event.status !== 'received') return;
  // Every request on this line in the last hours, with the database's broker-name check and each broker's saved number.
  const { data: candidates, error: je } = await admin.rpc('scanner_reply_candidates', { _event: event.id });
  if (je) throw brokerFailure('scanner_correlation_read_failed', je);
  const jobs = (candidates ?? []) as (ScannerMatchCandidate & { scanner_phone: string | null })[];
  const contact = replyContact(event.reply_text ?? '', [...await officialPhones(admin), ...jobs.map(j => j.scanner_phone ?? ''), String(event.sender ?? '').replace(/@c\.us$/,'')].filter(Boolean));
  const match = matchScannerReply({ quoted_id: event.quoted_id || null, text: event.reply_text ?? '', event_at: Date.parse(event.event_at ?? event.created_at), created_at: Date.parse(event.created_at), phone: contact.phone }, jobs);
  // The webhook may arrive before sendMessage's ID is committed. Keep it for bounded replay.
  if (!match.job_id && match.reason === 'wait_for_send') return;
  if (!match.job_id) {
    // Unmatched, ambiguous or late: logged for review and never saved to any broker.
    console.warn('[broker-wa-scanner] reply_unmatched', { event_id: event.id, reason: match.reason });
    const { error: ue } = await admin.from('broker_wa_scanner_events').update({ status: 'needs_manual', reason: match.reason }).eq('id',event.id).eq('status','received');
    if (ue) throw brokerFailure('scanner_event_update_failed', ue);
    // Yad2 answers each inquiry once. A reply with no evidence right after the only open request frees the serial line
    // (nothing is saved, the request is left for review) instead of blocking it until the deadline.
    const open = jobs.filter(j => j.status === 'awaiting_reply');
    const at = Date.parse(event.event_at ?? event.created_at);
    if (match.reason === 'unmatched_reply' && open.length === 1 && at - Date.parse(open[0].send_reserved_at ?? '') <= 120000) {
      const { error: re } = await admin.from('broker_wa_scanner_jobs').update({ status: 'needs_manual', last_error: 'reply_unmatched', updated_at: new Date().toISOString() }).eq('id', open[0].id).eq('status', 'awaiting_reply');
      if (re) throw brokerFailure('scanner_job_release_failed', re);
    }
    return;
  }
  const job = jobs.find(j => j.id === match.job_id)!;
  const { error: saveError } = await admin.rpc('complete_broker_wa_scanner_reply', { _event:event.id,_job:job.id,_phone:contact.phone,_reason:contact.reason });
  if (saveError) throw brokerFailure('scanner_reply_save_failed', saveError);
  if (contact.phone) await scheduleBrokerAvatars(admin, scannerGreen, job.broker_id);
}

export function replySourceUrls(text: string) {
  return (text.match(/https:\/\/www\.yad2\.co\.il\/realestate\/item\/[a-zA-Z0-9]+(?:\?[^\s<>"']*)?/g) ?? []).map(value=>value.replace(/[),.;]+$/,''));
}

export { scannerReply };