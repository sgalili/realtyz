import { describe, expect, it, vi } from 'vitest';
import { reconnectScanner, shouldReconnectScanner } from '../../supabase/functions/_shared/brokerScannerReconnect';

describe('automatic scanner recovery', () => {
  it('recovers a saved-settings pause without waiting for an administrator', () => {
    expect(shouldReconnectScanner({ enabled: true, paused: true, pause_reason: 'configuration_changed' })).toBe(true);
  });
  it('recovers a disconnected line by default', () => {
    expect(shouldReconnectScanner({ enabled: true, paused: true, connected: false, pause_reason: 'scanner_disconnected' })).toBe(true);
  });
  it.each(['user_paused', 'scanner_send_error_429', 'send_outcome_unknown_no_resend', 'scanner_phone_not_dedicated', 'scanner_webhook_not_configured'])('does not bypass the protected stop %s', reason => {
    expect(shouldReconnectScanner({ enabled: true, paused: true, connected: false, pause_reason: reason })).toBe(false);
  });
  it('paces failed attempts instead of retrying on every worker heartbeat', () => {
    expect(shouldReconnectScanner({ enabled: true, paused: true, pause_reason: 'scanner_disconnected', reconnect_after: '2026-12-05T02:11:00Z' }, Date.parse('2026-12-05T02:10:00Z'))).toBe(false);
  });
  it('checks the existing scanner and completes only its own reconnect lease', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ reconnect_token: 'lease-1' }] }).mockResolvedValueOnce({ data: true });
    const check = vi.fn().mockResolvedValue({ ok: true, reason: null, phone: '972501234567' });
    expect(await reconnectScanner({ rpc }, check)).toMatchObject({ ok: true, attempted: true });
    expect(rpc).toHaveBeenCalledWith('finish_broker_scanner_reconnect', { _token: 'lease-1', _ok: true, _reason: null });
    expect(check).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.map(call => call[0])).toEqual(['claim_broker_scanner_reconnect', 'finish_broker_scanner_reconnect']);
  });
  it('does not run duplicate connection checks when another attempt owns the lease', async () => {
    const check = vi.fn();
    expect(await reconnectScanner({ rpc: vi.fn().mockResolvedValue({ data: [] }) }, check)).toMatchObject({ attempted: false });
    expect(check).not.toHaveBeenCalled();
  });
  it('retains a safe unavailable result after a temporary connection failure', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ reconnect_token: 'lease-1' }] }).mockResolvedValueOnce({ data: true });
    expect(await reconnectScanner({ rpc }, vi.fn().mockRejectedValue(new Error('timeout')))).toMatchObject({ ok: false, reason: 'scanner_provider_unavailable' });
    expect(rpc).toHaveBeenCalledWith('finish_broker_scanner_reconnect', { _token: 'lease-1', _ok: false, _reason: 'scanner_provider_unavailable' });
  });
  it('never reports resumed after a concurrent pause invalidates its lease', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ reconnect_token: 'old-lease' }] }).mockResolvedValueOnce({ data: false });
    expect(await reconnectScanner({ rpc }, vi.fn().mockResolvedValue({ ok: true, reason: null }))).toMatchObject({ ok: false, reason: 'scanner_reconnect_superseded' });
  });
  it('defers a database claim outage without calling the provider or opening a send circuit', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: new Error('connection reset') }); const check = vi.fn();
    expect(await reconnectScanner({ rpc }, check)).toEqual({ ok: false, attempted: false, reason: 'scanner_provider_unavailable' });
    expect(check).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('does not report success when the completion write is unavailable', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ reconnect_token: 'lease-1' }] }).mockResolvedValueOnce({ error: new Error('connection reset') });
    expect(await reconnectScanner({ rpc }, vi.fn().mockResolvedValue({ ok: true, reason: null }))).toMatchObject({ ok: false, reason: 'scanner_provider_unavailable' });
  });
});