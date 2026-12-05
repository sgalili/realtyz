type ReconnectState = { enabled: boolean; paused: boolean; connected?: boolean | null; pause_reason?: string | null; reconnect_after?: string | null };
type ConnectionCheck = { ok: boolean; reason: string | null; phone?: string };

/** Only connection/configuration pauses recover automatically; manual pauses and send safety stops never do. */
export function shouldReconnectScanner(state: ReconnectState | null, now = Date.now()): boolean {
  if (!state || Date.parse(state.reconnect_after ?? '') > now) return false;
  return ['scanner_disconnected', 'scanner_provider_unavailable', 'configuration_changed', 'scanner_reconnect_pending'].includes(state.pause_reason ?? '')
    || (state.enabled && !state.paused && state.connected === false);
}

export async function reconnectScanner(admin: any, check: () => Promise<ConnectionCheck>, manual = false) {
  const { data, error } = await admin.rpc('claim_broker_scanner_reconnect', { _manual: manual });
  if (error) return { ok: false, attempted: false, reason: 'scanner_provider_unavailable' };
  const lease = data?.[0];
  if (!lease?.reconnect_token) return { ok: false, attempted: false, reason: 'scanner_reconnect_pending' };
  let result: ConnectionCheck;
  try { result = await check(); } catch { result = { ok: false, reason: 'scanner_provider_unavailable' }; }
  const { data: finished, error: finishError } = await admin.rpc('finish_broker_scanner_reconnect', {
    _token: lease.reconnect_token, _ok: result.ok, _reason: result.reason,
  });
  if (finishError) return { ok: false, attempted: true, reason: 'scanner_provider_unavailable' };
  if (!finished) return { ok: false, attempted: true, reason: 'scanner_reconnect_superseded' };
  return { ...result, attempted: true };
}

export function scheduleScannerReconnect(admin: any, check: () => Promise<ConnectionCheck>) {
  const work = reconnectScanner(admin, check).catch(() => undefined);
  const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (work: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil(work);
}